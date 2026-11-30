"use client";

import { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { RequireAccount } from "@/components/auth/require-account";
import { ConversationScreen } from "@/components/assistant/conversation-screen";
import { useJournal } from "@/lib/hooks/use-journal";
import type { ApiSchema } from "@/lib/api/client";
import "../scan/scan-chat.css";
import "../(main)/records/records.css";

function AskContent() {
  const params = useSearchParams();
  const router = useRouter();
  const t = useTranslations("Journal");
  const [farm, setFarm] = useState("");
  const [unit, setUnit] = useState("");
  const farms = useJournal<ApiSchema["FarmPage"]>("/farms");
  const units = useJournal<ApiSchema["UnitPage"]>(farm ? `/farms/${farm}/units` : null);
  const threadId = params.get("threadId");
  const isNew = params.get("new") === "true";
  if (threadId) return <main className="scan-chat-page bg-app text-app-text"><ConversationScreen key={threadId} threadId={threadId} newThread={isNew ? { client_id: threadId, farm_id: params.get("farm") || null, unit_id: params.get("unit") || null } : undefined} /></main>;
  return <main className="min-h-dvh bg-app px-5 py-8 text-app-text sm:px-10"><section className="mx-auto max-w-xl">
    <Link href="/" className="inline-flex min-h-12 items-center font-semibold text-link">{t("backHome")}</Link>
    <h1 className="mt-6 font-display text-4xl">{t("ask")}</h1><p className="mt-4 text-subtle">{t("welcomeBody")}</p>
    <label className="mt-6 block font-medium">{t("farm")}<select className="journal-field" value={farm} onChange={event => { setFarm(event.target.value); setUnit(""); }}><option value="">{t("noFarm")}</option>{farms.data?.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    {farm ? <label className="mt-4 block font-medium">{t("unit")}<select className="journal-field" value={unit} onChange={event => setUnit(event.target.value)}><option value="">{t("noUnit")}</option>{units.data?.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label> : null}
    <button type="button" className="journal-action mt-6 bg-accent text-on-accent" onClick={() => router.push(`/ask?threadId=${crypto.randomUUID()}&new=true${farm ? `&farm=${farm}` : ""}${unit ? `&unit=${unit}` : ""}`)}>{t("newConversation")}</button>
    <Link href="/records" className="mt-4 flex min-h-12 items-center font-semibold text-link">{t("viewConversations")}</Link>
  </section></main>;
}
export default function AskPage() { return <RequireAccount><Suspense><AskContent /></Suspense></RequireAccount>; }
