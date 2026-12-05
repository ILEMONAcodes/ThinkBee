"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowLeft, Hexagon } from "@phosphor-icons/react/dist/ssr";
import { useTranslations } from "next-intl";
import type { ApiSchema } from "@/lib/api/client";
import { useJournal } from "@/lib/hooks/use-journal";
import { useConversation, type ConversationTarget } from "@/lib/hooks/use-conversation";
import { JournalFeedback } from "@/components/records/journal-feedback";
import { ConversationComposer } from "./conversation-composer";
import { ConversationContext } from "./conversation-context";
import { ConversationMessages } from "./conversation-messages";
import { ConversationWelcome, type AssistantSubject } from "./conversation-welcome";

export function ConversationScreen(target: ConversationTarget & { subject?: AssistantSubject }) {
  const t = useTranslations("Journal");
  const assistant = useTranslations("Assistant");
  const scan = useTranslations("Scan");
  const chat = useConversation(target);
  const metadata = useJournal<ApiSchema["ThreadResponse"]>(chat.thread.data && !target.newThread ? `/assistant/threads/${chat.thread.data}` : null);
  const farmId = metadata.data?.farm_id || target.newThread?.farm_id;
  const unitId = metadata.data?.unit_id || target.newThread?.unit_id;
  const farms = useJournal<ApiSchema["FarmPage"]>(farmId ? "/farms" : null);
  const units = useJournal<ApiSchema["UnitPage"]>(farmId && unitId ? `/farms/${farmId}/units` : null);
  const contextLabel = units.data?.items.find(unit => unit.id === unitId)?.name || farms.data?.items.find(farm => farm.id === farmId)?.name;
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const messages = chat.messages.data ?? [];
  const empty = !messages.length && !chat.jobs.length;
  const welcome = !!target.newThread && !chat.before && empty;
  const loading = !chat.draftReady || !welcome && (chat.thread.isPending || (!!chat.thread.data && chat.messages.isPending));
  const draftingDisabled = !chat.draftReady || chat.queuing;
  const error = !welcome && (chat.thread.isError || chat.messages.isError);

  useEffect(() => {
    if (chat.before || empty) return;
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [messages.length, chat.jobs.length, chat.before, empty]);

  function changeContext(thread: ApiSchema["ThreadCreate"]) {
    const url = new URL(window.location.href);
    for (const [key, value] of [["farm", thread.farm_id], ["unit", thread.unit_id]] as const) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, "", url);
    if (chat.text.trim() || chat.files.length) chat.updateDraft(chat.text, chat.files, thread);
  }

  return (
    <div className="scan-chat assistant-chat bg-app">
      <header className="assistant-header">
        <Link href={target.scanId ? `/scan?scanId=${encodeURIComponent(target.scanId)}` : target.newThread ? "/" : "/records"}
          aria-label={t("back")} className="assistant-tool border border-line">
          <ArrowLeft aria-hidden size={21} />
        </Link>
        <span className="grid size-11 shrink-0 place-items-center rounded-md bg-accent text-on-accent"><Hexagon size={25} aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold leading-tight sm:text-xl">{t("ask")}</h1>
          {target.scanId || contextLabel ? <p className="mt-1 text-sm text-subtle">{contextLabel || t("scanConversation")}</p> : null}
        </div>
        {!target.scanId ? <Link href="/records" className="inline-flex min-h-12 items-center rounded-pill px-2 text-sm font-semibold text-link hover:underline">{t("title")}</Link> : null}
      </header>
      <div ref={log} className={`scan-chat-messages ${welcome ? "assistant-intro" : ""}`}>
        <JournalFeedback loading={loading && !chat.storageError} error={error} retry={() => { void chat.thread.refetch(); void chat.messages.refetch(); }} />
        {chat.before ? <button type="button" className="min-h-12 font-semibold text-link" onClick={() => chat.setBefore(undefined)}>{t("latest")}</button> : null}
        {messages.length === 50 ? <button type="button" className="min-h-12 font-semibold text-link" onClick={() => chat.setBefore(messages[0].id)}>{t("earlier")}</button> : null}
        {welcome ? <ConversationWelcome subject={target.subject} disabled={draftingDisabled} onStarter={subject => {
          const starter = chat.text === assistant("hive.prompt") || chat.text === assistant("crop.prompt");
          if (!chat.text.trim() || starter) chat.updateDraft(assistant(`${subject}.prompt`), chat.files);
          input.current?.focus();
        }} /> : empty ? (
          chat.before ? <p className="text-subtle">{t("noEarlier")}</p> : target.scanId && !loading && !error ? (
            <div className="scan-chat-welcome text-center">
              <h2 className="font-display text-2xl">{t("followUpTitle")}</h2>
              <p className="mt-2 max-w-xs text-subtle">{t("followUpBody")}</p>
              <div className="scan-chat-suggestions">{[1, 2, 3].map(index => (
                <button type="button" key={index} disabled={draftingDisabled} onClick={() => {
                  chat.updateDraft(scan(`chatSuggestion${index}`), chat.files);
                  input.current?.focus();
                }} className="min-h-12 rounded-pill border border-line bg-raised px-4 py-3 text-sm">{scan(`chatSuggestion${index}`)}</button>
              ))}</div>
            </div>
          ) : !loading && !error ? <p className="text-subtle">{assistant("emptyConversation")}</p> : null
        ) : <div role="log" aria-label={scan("messages")} className="space-y-4"><ConversationMessages messages={messages} jobs={chat.jobs} owner={chat.owner} retrySaved={chat.retrySaved} /></div>}
      </div>
      <div className="assistant-footer">
        {chat.storageError ? <p role="alert" className="pb-2 text-sm">{t("storageError")}</p> : null}
        <ConversationComposer
          input={input}
          placeholder={target.scanId ? scan("messagePlaceholder") : assistant("placeholder")}
          message={chat.text}
          files={chat.files}
          disabled={draftingDisabled}
          online={chat.online}
          dictation={!target.scanId}
          onMessage={text => chat.updateDraft(text, chat.files)}
          onFiles={files => chat.updateDraft(chat.text, files)}
          onSend={event => void chat.send(event, target.subject ? assistant(`${target.subject}.photo`) : undefined)}
        />
        {welcome && target.newThread && !draftingDisabled ? <ConversationContext thread={target.newThread} onChange={changeContext} /> : null}
      </div>
    </div>
  );
}
