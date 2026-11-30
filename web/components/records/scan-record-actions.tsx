"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

export function ScanRecordActions({ scanId }: { scanId: string }) {
  const t = useTranslations("Journal");
  return <div className="my-5 flex flex-wrap gap-3">
    <Link href={`/scan?scanId=${scanId}&chat=true`} className="inline-flex min-h-12 items-center justify-center rounded-pill bg-accent px-5 py-3 font-semibold text-on-accent">{t("askScan")}</Link>
    <Link href={`/records/log?scanId=${scanId}`} className="inline-flex min-h-12 items-center justify-center rounded-pill border border-line px-5 py-3 font-semibold text-link">{t("saveScan")}</Link>
    <Link href="/records" className="inline-flex min-h-12 items-center px-3 font-semibold text-link">{t("title")}</Link>
  </div>;
}
