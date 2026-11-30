"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useLiveQuery } from "dexie-react-hooks";
import { useIdentity } from "@/components/auth/account-provider";
import { journalDb } from "@/lib/journal/storage";

export function LocalLogDrafts() {
  const { owner } = useIdentity();
  const t = useTranslations("Journal");
  const [page, setPage] = useState(0);
  const drafts = useLiveQuery(async () => {
    if (!owner) return [];
    const saved = await journalDb.drafts.where("owner").equals(owner).toArray();
    return saved.filter(draft => draft.kind === "log").flatMap(draft => {
      try {
        const value: unknown = JSON.parse(draft.text);
        if (!value || typeof value !== "object") return [];
        const title = "title" in value && typeof value.title === "string" ? value.title.trim() : "";
        const note = "note" in value && typeof value.note === "string" ? value.note.trim() : "";
        if (!title && !note) return [];
        const params = draft.recordId ? new URLSearchParams({ recordId: draft.recordId }) : draft.scanId ? new URLSearchParams({ scanId: draft.scanId }) : null;
        return [{ key: draft.key, title, date: draft.updatedAt || "", href: `/records/log${params ? `?${params}` : ""}` }];
      } catch { return []; }
    }).sort((a, b) => b.date.localeCompare(a.date));
  }, [owner], []);
  if (!drafts.length) return null;
  return <section className="mb-6 rounded-lg border border-dashed border-line p-4">
    <h2 className="font-display text-xl">{t("logDrafts")}</h2>
    <ul className="mt-3 space-y-2">{drafts.slice(page * 25, page * 25 + 25).map(draft => <li key={draft.key}><Link href={draft.href} className="block rounded-md bg-raised p-4"><p className="font-medium">{draft.title || t("newLog")}</p><p className="mt-2 text-sm text-subtle">{t("draftLog")}</p></Link></li>)}</ul>
    <div className="mt-2 flex gap-4">{page > 0 ? <button className="min-h-12 text-link" onClick={() => setPage(value => value - 1)}>{t("newer")}</button> : null}{drafts.length > (page + 1) * 25 ? <button className="min-h-12 text-link" onClick={() => setPage(value => value + 1)}>{t("older")}</button> : null}</div>
  </section>;
}
