"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import { useTranslations } from "next-intl";
import type { ApiSchema } from "@/lib/api/client";
import { useJournal } from "@/lib/hooks/use-journal";
import { useConversation, type ConversationTarget } from "@/lib/hooks/use-conversation";
import { BrandMark } from "@/components/ui/brand-mark";
import { JournalFeedback } from "@/components/records/journal-feedback";
import { ScanChatComposer } from "@/app/scan/components/ScanChatComposer";
import { ConversationMessages } from "./conversation-messages";

export function ConversationScreen(target: ConversationTarget) {
  const t = useTranslations("Journal");
  const scanText = useTranslations("Scan");
  const chat = useConversation(target);
  const metadata = useJournal<ApiSchema["ThreadResponse"]>(chat.thread.data ? `/assistant/threads/${chat.thread.data}` : null);
  const farmId = metadata.data?.farm_id || target.newThread?.farm_id;
  const unitId = metadata.data?.unit_id || target.newThread?.unit_id;
  const farms = useJournal<ApiSchema["FarmPage"]>(farmId ? "/farms" : null);
  const units = useJournal<ApiSchema["UnitPage"]>(farmId && unitId ? `/farms/${farmId}/units` : null);
  const contextLabel = units.data?.items.find(unit => unit.id === unitId)?.name || farms.data?.items.find(farm => farm.id === farmId)?.name;
  const log = useRef<HTMLDivElement>(null);
  const messages = chat.messages.data || [];
  const empty = !messages.length && !chat.jobs.length;
  useEffect(() => {
    if (chat.before) return;
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [messages.length, chat.jobs.length, chat.before]);
  return <div className="scan-chat">
    <header className="scan-chat-header border-b border-line bg-raised">
      <Link href={target.scanId ? `/scan?scanId=${target.scanId}` : "/records"} aria-label={t("back")} className="grid size-12 shrink-0 place-items-center rounded-full border border-line text-link"><ArrowLeft size={24} /></Link>
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand"><BrandMark kind="short" surface="dark" width={26} /></span>
      <div className="min-w-0 flex-1"><h1 className="font-semibold">{t("ask")}</h1><p className="text-sm text-subtle">{t(target.scanId ? "scanConversation" : "generalConversation")}</p>{contextLabel ? <Link href="/ask" className="mt-1 inline-flex min-h-12 items-center rounded-pill border border-line px-3 text-sm text-link">{contextLabel}</Link> : null}</div>
    </header>
    <div ref={log} role="log" aria-label={scanText("messages")} aria-live="polite" className="scan-chat-messages space-y-4">
      <JournalFeedback loading={chat.thread.isPending || (!!chat.thread.data && chat.messages.isPending)} error={chat.thread.isError || chat.messages.isError} retry={() => { void chat.thread.refetch(); void chat.messages.refetch(); }} />
      {chat.before ? <button type="button" className="min-h-12 font-semibold text-link" onClick={() => chat.setBefore(undefined)}>{t("latest")}</button> : null}
      {messages.length === 50 ? <button type="button" className="min-h-12 font-semibold text-link" onClick={() => chat.setBefore(messages[0].id)}>{t("earlier")}</button> : null}
      {chat.before && empty ? <p className="text-subtle">{t("noEarlier")}</p> : empty ? <div className="scan-chat-welcome text-center">
        <BrandMark kind="short" width={48} />
        <h2 className="mt-4 font-display text-2xl">{t(target.scanId ? "followUpTitle" : "welcomeTitle")}</h2>
        <p className="mt-2 max-w-xs text-subtle">{t(target.scanId ? "followUpBody" : "welcomeBody")}</p>
        <div className="scan-chat-suggestions">{[1, 2, 3].map(index => <button type="button" key={index} disabled={!chat.draftReady} onClick={() => chat.updateDraft(target.scanId ? scanText(`chatSuggestion${index}`) : t(`starter${index}`), chat.files)} className="min-h-12 max-w-full rounded-pill border border-line bg-raised px-4 py-3 text-sm">{target.scanId ? scanText(`chatSuggestion${index}`) : t(`starter${index}`)}</button>)}</div>
      </div> : <ConversationMessages messages={messages} jobs={chat.jobs} owner={chat.owner} retrySaved={chat.retrySaved} />}
    </div>
    {chat.storageError ? <p role="alert" className="px-5 py-2 text-sm">{t("storageError")}</p> : null}
    <ScanChatComposer placeholder={target.scanId ? scanText("messagePlaceholder") : t("questionPlaceholder")} newMessage={chat.text} attachedImages={chat.files} isSending={!chat.draftReady} onMessageChange={text => chat.updateDraft(text, chat.files)} onImagesChange={files => chat.updateDraft(chat.text, files)} onSend={chat.send} />
  </div>;
}
