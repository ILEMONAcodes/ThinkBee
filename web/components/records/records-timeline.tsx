"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ApiSchema } from "@/lib/api/client";
import { useJournal, useJournalJobs } from "@/lib/hooks/use-journal";
import { useIdentity } from "@/components/auth/account-provider";
import { retryJournal } from "@/lib/journal/sync";
import { LocalLogDrafts } from "./local-log-drafts";
import { JournalFeedback } from "./journal-feedback";

export function RecordsTimeline() {
  const t = useTranslations("Journal");
  const { owner } = useIdentity();
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const current = cursors.at(-1);
  const query = useJournal<ApiSchema["TimelinePage"]>(`/records/timeline?limit=25${current ? `&cursor=${current}` : ""}`);
  const jobs = useJournalJobs().filter(job => job.kind === "record" && !query.data?.items.some(item => item.record?.client_id === (job.body as ApiSchema["RecordCreate"]).client_id));
  const rows = (query.data?.items || []).map(item => {
    if (item.scan) { const scan = item.scan; return { id: scan.id, href: `/scan?scanId=${scan.id}`, date: scan.created_at, label: t(scan.subject), title: scan.result?.likely_causes[0]?.name || scan.subject_type || t(scan.subject), summary: scan.result?.observations[0] || t(`scanState.${scan.status}`), status: t(`scanState.${scan.status}`), confidence: scan.result ? t(`confidence.${scan.result.overall_confidence}`) : null }; }
    const record = item.record!;
    return { id: record.id, href: `/records/log?recordId=${record.id}`, date: record.occurred_at, label: t("fieldLog"), title: record.title, summary: record.note, status: t("confirmed"), confidence: null };
  });
  const error = query.isError;
  const loading = query.isPending;
  return <>
    <LocalLogDrafts />
    <JournalFeedback loading={loading} error={error} retry={() => { void query.refetch(); }} />
    {jobs.length ? <div className="mb-5 space-y-3">{jobs.map(job => <article key={job.id} className="rounded-md border border-dashed border-line p-4"><h2 className="font-semibold">{(job.body as ApiSchema["RecordCreate"]).title}</h2><p className="text-sm text-subtle">{t(job.state === "failed" ? "syncFailed" : "queued")}</p><button className="min-h-12 font-semibold text-link" onClick={() => owner && void retryJournal(job.id, owner)}>{t("retry")}</button></article>)}</div> : null}
    {!loading && !error && !rows.length ? <div className="rounded-lg border border-line bg-raised p-6"><h2 className="font-display text-2xl">{t("emptyTitle")}</h2><p className="mt-2 text-subtle">{t("emptyBody")}</p><Link href="/scan" className="mt-3 inline-flex min-h-12 items-center font-semibold text-link">{t("startScan")}</Link></div> : null}
    <ol className="space-y-3">{rows.map(row => <li key={row.id}><Link href={row.href} className="block rounded-lg border border-line bg-raised p-5 hover:bg-sunken"><div className="flex flex-wrap items-center justify-between gap-2 text-sm text-subtle"><span>{row.label} · {row.status}</span><time dateTime={row.date}>{new Date(row.date).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}</time></div><h2 className="mt-2 font-display text-xl">{row.title}</h2><p className="mt-2 line-clamp-2 text-subtle">{row.summary}</p>{row.confidence ? <p className="mt-3 text-sm font-medium text-link">{t("confidenceLabel", { value: row.confidence })}</p> : null}</Link></li>)}</ol>
    <div className="mt-4 flex flex-wrap gap-3">
      {cursors.length > 1 ? <button className="journal-action border border-line" onClick={() => setCursors(p => p.slice(0, -1))}>{t("newer")}</button> : null}
      {query.data?.next_cursor ? <button className="journal-action border border-line" onClick={() => setCursors(p => [...p, query.data!.next_cursor!])}>{t("older")}</button> : null}
    </div>
  </>;
}
