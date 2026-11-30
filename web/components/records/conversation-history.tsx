"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { ApiSchema } from "@/lib/api/client";
import { useJournal } from "@/lib/hooks/use-journal";
import { LocalConversations } from "./local-conversations";
import { JournalFeedback } from "./journal-feedback";

export function ConversationHistory() {
  const t = useTranslations("Journal");
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const cursor = cursors.at(-1);
  const query = useJournal<ApiSchema["ThreadResponse"][]>(`/assistant/threads?limit=26${cursor ? `&cursor=${cursor}` : ""}`);
  const rows = query.data?.slice(0, 25) || [];
  return <>
    <LocalConversations />
    <JournalFeedback loading={query.isPending} error={query.isError} retry={() => void query.refetch()} />
    {!query.isPending && !query.isError && !query.data?.length ? <div className="rounded-lg border border-line p-6"><h2 className="font-display text-2xl">{t("noConversations")}</h2><p className="mt-2 text-subtle">{t("conversationHint")}</p><Link href="/ask" className="mt-3 inline-flex min-h-12 items-center font-semibold text-link">{t("ask")}</Link></div> : null}
    <ul className="space-y-3">{rows.map(thread => <li key={thread.id}><Link href={thread.scan_id ? `/scan?scanId=${thread.scan_id}&chat=true` : `/ask?threadId=${thread.id}`} className="block rounded-lg border border-line bg-raised p-5 hover:bg-sunken"><p className="text-sm text-subtle">{t(thread.scan_id ? "scanConversation" : "generalConversation")}</p><h2 className="mt-2 font-display text-xl">{thread.title || t("newConversation")}</h2><p className="mt-2 text-sm text-subtle">{new Date(thread.updated_at).toLocaleDateString("en-NG")} · {t("continue")}</p></Link></li>)}</ul>
    <div className="mt-4 flex gap-3">{cursors.length > 1 ? <button className="journal-action border border-line" onClick={() => setCursors(p => p.slice(0, -1))}>{t("newer")}</button> : null}{(query.data?.length || 0) > 25 ? <button className="journal-action border border-line" onClick={() => setCursors(p => [...p, rows.at(-1)?.id])}>{t("older")}</button> : null}</div>
  </>;
}
