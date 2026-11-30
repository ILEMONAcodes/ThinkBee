"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ApiSchema } from "@/lib/api/client";
import { useJournal } from "@/lib/hooks/use-journal";
import { RecordForm } from "./record-form";
import { JournalFeedback } from "./journal-feedback";

export function RecordEditor() {
  const params = useSearchParams();
  const recordId = params.get("recordId");
  const scanId = params.get("scanId");
  const record = useJournal<ApiSchema["RecordResponse"]>(recordId ? `/records/${recordId}` : null);
  const scan = useJournal<ApiSchema["ScanDetail"]>(scanId ? `/scans/${scanId}` : null);
  const t = useTranslations("Journal");
  if ((recordId && record.isPending) || (scanId && scan.isPending)) return <JournalFeedback loading />;
  if (record.isError || scan.isError) return <JournalFeedback error retry={() => { void record.refetch(); void scan.refetch(); }} />;
  return <section className="mx-auto max-w-2xl"><h1 className="font-display text-3xl">{t(recordId ? "editLog" : "newLog")}</h1><p className="my-4 text-subtle">{t("logHint")}</p><RecordForm key={recordId || scanId || "new"} record={record.data} scan={scan.data} /></section>;
}
