"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Camera, ChatCircleDots, NotePencil } from "@phosphor-icons/react/dist/ssr";
import { RecordsTimeline } from "./records-timeline";
import { ConversationHistory } from "./conversation-history";

export function RecordsScreen() {
  const t = useTranslations("Journal");
  const [tab, setTab] = useState<"timeline" | "conversations">("timeline");
  return <section className="mx-auto max-w-4xl pb-8">
    <header className="max-w-2xl"><h1 className="font-display text-4xl">{t("title")}</h1><p className="mt-3 text-subtle">{t("intro")}</p></header>
    <div className="my-6 flex flex-wrap gap-3">
      <Link href="/scan" className="journal-action bg-accent text-on-accent"><Camera size={22} aria-hidden />{t("startScan")}</Link>
      <Link href="/ask" className="journal-action border border-line bg-raised text-link"><ChatCircleDots size={22} aria-hidden />{t("ask")}</Link>
      <Link href="/records/log" className="journal-action border border-line bg-raised text-link"><NotePencil size={22} aria-hidden />{t("newLog")}</Link>
    </div>
    <div role="tablist" aria-label={t("title")} className="mb-6 flex gap-2 border-b border-line">
      {(["timeline", "conversations"] as const).map(value => <button key={value} id={`tab-${value}`} aria-controls="journal-panel" role="tab" aria-selected={value === tab} tabIndex={value === tab ? 0 : -1} onKeyDown={event => { if (["ArrowLeft", "ArrowRight"].includes(event.key)) { event.preventDefault(); const next = value === "timeline" ? "conversations" : "timeline"; setTab(next); document.getElementById(`tab-${next}`)?.focus(); } }} onClick={() => setTab(value)} className={`min-h-12 border-b-2 px-3 font-semibold ${tab === value ? "border-link text-link" : "border-transparent text-subtle"}`}>{t(value)}</button>)}
    </div>
    <div id="journal-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>{tab === "timeline" ? <RecordsTimeline /> : <ConversationHistory />}</div>
  </section>;
}
