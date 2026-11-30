"use client";

import { useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { useTranslations } from "next-intl";
import { useIdentity } from "@/components/auth/account-provider";
import type { ApiSchema } from "@/lib/api/client";
import { journalDb } from "@/lib/journal/storage";

type LocalEntry = { id: string; text: string; href: string; state: "draft" | "queued" | "failed"; date: string };
function destination(scanId?: string, threadId?: string, create?: ApiSchema["ThreadCreate"]): string {
  if (scanId) return `/scan?${new URLSearchParams({ scanId, chat: "true" })}`;
  const params = new URLSearchParams({ threadId: threadId! });
  if (create) { params.set("new", "true"); if (create.farm_id) params.set("farm", create.farm_id); if (create.unit_id) params.set("unit", create.unit_id); }
  return `/ask?${params}`;
}
export function LocalConversations() {
  const { owner } = useIdentity();
  const t = useTranslations("Journal");
  const [page, setPage] = useState(0);
  const entries = useLiveQuery(async () => {
    if (!owner) return [];
    const [drafts, jobs] = await Promise.all([journalDb.drafts.where("owner").equals(owner).toArray(), journalDb.jobs.where("owner").equals(owner).toArray()]);
    const rows = new Map<string, LocalEntry>();
    for (const job of jobs.filter(job => job.kind === "question")) {
      const id = job.scanId || job.threadId;
      if (id) rows.set(id, { id, text: (job.body as ApiSchema["MessageCreate"]).text, href: destination(job.scanId, job.threadId, job.newThread), state: job.state, date: job.createdAt });
    }
    for (const draft of drafts) {
      const id = draft.scanId || draft.threadId;
      if (draft.kind === "question" && id && (draft.text.trim() || draft.files?.length)) rows.set(id, { id, text: draft.text, href: destination(draft.scanId, draft.threadId, draft.newThread), state: "draft", date: draft.updatedAt || "" });
    }
    return [...rows.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [owner], []);
  if (!entries.length) return null;
  return <section className="mb-6 rounded-lg border border-dashed border-line p-4">
    <h2 className="font-display text-xl">{t("deviceConversations")}</h2>
    <ul className="mt-3 space-y-2">{entries.slice(page * 25, page * 25 + 25).map(entry => <li key={entry.id}><Link href={entry.href} className="block rounded-md bg-raised p-4"><p className="line-clamp-2 font-medium">{entry.text || t("photoQuestion")}</p><p className="mt-2 text-sm text-subtle">{t(entry.state === "draft" ? "draftQuestion" : entry.state === "failed" ? "sendFailed" : "queued")}</p></Link></li>)}</ul>
    <div className="mt-2 flex gap-4">{page > 0 ? <button className="min-h-12 text-link" onClick={() => setPage(value => value - 1)}>{t("newer")}</button> : null}{entries.length > (page + 1) * 25 ? <button className="min-h-12 text-link" onClick={() => setPage(value => value + 1)}>{t("older")}</button> : null}</div>
  </section>;
}
