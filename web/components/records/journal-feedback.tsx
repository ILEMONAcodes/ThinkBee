"use client";

import { useTranslations } from "next-intl";
import { useOnline } from "@/lib/hooks/use-online";

export function JournalFeedback({ loading, error, retry }: { loading?: boolean; error?: boolean; retry?: () => void }) {
  const t = useTranslations("Journal");
  const online = useOnline();
  return <>
    {!online ? <p role="status" className="mb-4 rounded-md border border-line bg-sunken p-3 text-sm text-subtle">{t("offline")}</p> : null}
    {loading ? <p role="status" className="py-6 text-subtle">{t("loading")}</p> : null}
    {error ? <div role="alert" className="my-4 rounded-md border border-line p-4"><p>{t("loadError")}</p><button type="button" className="min-h-12 font-semibold text-link" onClick={retry}>{t("retry")}</button></div> : null}
  </>;
}
