"use client";

import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { AppError } from "@/lib/api/errors";
import { apiRequest, type ApiSchema } from "@/lib/api/client";
import { useIdentity } from "@/components/auth/account-provider";
import { cachePrivate, cachedPrivate, journalDb, journalKey, journalGeneration, saveJournalDraft, queueJournalJob, notifyJournal, readPrivate } from "@/lib/journal/storage";
import { syncJournal } from "@/lib/journal/sync";
import { useJournalJobs } from "./use-journal";
import { useOnline } from "./use-online";

export type ConversationTarget = { scanId?: string; threadId?: string; newThread?: ApiSchema["ThreadCreate"] };
export function useConversation(target: ConversationTarget) {
  const { owner } = useIdentity();
  const t = useTranslations("Journal");
  const online = useOnline();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [storageError, setStorageError] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [queuing, setQueuing] = useState(false);
  const [before, setBefore] = useState<string>();
  const writes = useRef(Promise.resolve());
  const submitting = useRef(false);
  const draftKey = owner ? journalKey(owner, `question/${target.scanId || target.threadId}`) : "";
  const thread = useQuery({
    queryKey: ["conversation", owner, target.scanId, target.threadId], enabled: !!owner,
    networkMode: "always", refetchOnReconnect: "always",
    queryFn: async () => {
      if (!target.scanId) return target.threadId!;
      const path = `/scan-thread/${target.scanId}`;
      const generation = journalGeneration();
      try {
        if (!navigator.onLine) throw new Error("Offline");
        const result = await apiRequest<ApiSchema["ThreadResponse"]>(`/scans/${target.scanId}/conversation`, owner!, "POST");
        await cachePrivate(owner!, path, result, generation);
        return result.id;
      } catch (error) {
        if (error instanceof AppError && error.status && error.status < 500) throw error;
        const saved = await cachedPrivate<ApiSchema["ThreadResponse"]>(owner!, path);
        if (saved) return saved.id;
        throw error;
      }
    },
  });
  const messages = useQuery({
    queryKey: ["journal", owner, "messages", thread.data, before], enabled: !!owner && !!thread.data,
    networkMode: "always", refetchOnReconnect: "always",
    queryFn: async () => {
      try { return await readPrivate<ApiSchema["MessageResponse"][]>(owner!, `/assistant/threads/${thread.data}/messages${before ? `?before=${before}` : ""}`); }
      catch (error) { if (target.newThread && !before && (!navigator.onLine || error instanceof AppError && error.status === 404)) return []; throw error; }
    },
  });
  const savedMessages = useLiveQuery(() => owner && thread.data ? cachedPrivate<ApiSchema["MessageResponse"][]>(owner, `/assistant/threads/${thread.data}/messages${before ? `?before=${before}` : ""}`) : undefined, [owner, thread.data, before]);
  const jobs = useJournalJobs().filter(job => job.kind === "question" && (target.scanId ? job.scanId === target.scanId : job.threadId === target.threadId));
  useEffect(() => {
    let active = true;
    if (!owner) return;
    void journalDb.drafts.get(draftKey).then(saved => {
      if (!active) return;
      setText(saved?.text || ""); setFiles(saved?.files || []); setDraftReady(true);
    }).catch(() => { if (active) setStorageError(true); });
    return () => { active = false; };
  }, [owner, draftKey]);
  function updateDraft(nextText: string, nextFiles: File[], newThread = target.newThread) {
    setText(nextText); setFiles(nextFiles);
    if (!owner || !draftReady) return;
    const generation = journalGeneration();
    writes.current = writes.current.then(async () => { await saveJournalDraft({ key: draftKey, owner, text: nextText, files: nextFiles, kind: "question", scanId: target.scanId, threadId: target.threadId, newThread }, generation); }).catch(() => { setStorageError(true); });
  }
  async function send(event: React.FormEvent, photoQuestion = t("photoQuestion")) {
    event.preventDefault();
    if (!owner || !draftReady || submitting.current || (!text.trim() && !files.length)) return;
    submitting.current = true;
    setQueuing(true);
    setStorageError(false);
    const generation = journalGeneration();
    try {
      await writes.current;
      if (generation !== journalGeneration()) return;
      const id = crypto.randomUUID();
      await queueJournalJob({ id, owner, kind: "question", path: `/assistant/threads/${target.threadId}/messages`, method: "POST", body: { text: text.trim() || photoQuestion, client_id: id }, scanId: target.scanId, threadId: target.threadId, newThread: target.newThread, files, state: "queued", createdAt: new Date().toISOString() }, generation, draftKey);
      setText(""); setFiles([]); setBefore(undefined); notifyJournal(); void syncJournal(owner);
    } catch { setStorageError(true); } finally { submitting.current = false; setQueuing(false); }
  }
  async function retrySaved(message: ApiSchema["MessageResponse"]) {
    if (!owner) return;
    const id = message.client_id || crypto.randomUUID();
    await queueJournalJob({ id, owner, kind: "question", path: `/assistant/threads/${thread.data}/messages`, method: "POST", body: { client_id: id, text: message.body, image_keys: message.attachments }, scanId: target.scanId, threadId: target.threadId, newThread: target.newThread, state: "queued", createdAt: message.created_at }, journalGeneration());
    notifyJournal(); void syncJournal(owner);
  }
  return { retrySaved, owner, online, text, files, updateDraft, send, queuing, jobs, thread, messages: { ...messages, data: messages.isError ? messages.data : savedMessages ?? messages.data, isPending: messages.isPending && savedMessages === undefined }, before, setBefore, storageError, draftReady };
}
