"use client";

import { useTranslations } from "next-intl";
import type { ApiSchema } from "@/lib/api/client";
import { useJournal } from "@/lib/hooks/use-journal";

export function ConversationContext({ thread, onChange }: {
  thread: ApiSchema["ThreadCreate"];
  onChange: (thread: ApiSchema["ThreadCreate"]) => void;
}) {
  const t = useTranslations("Journal");
  const assistant = useTranslations("Assistant");
  const farms = useJournal<ApiSchema["FarmPage"]>("/farms");
  const units = useJournal<ApiSchema["UnitPage"]>(thread.farm_id ? `/farms/${thread.farm_id}/units` : null);
  return (
    <details className="min-w-0 text-sm">
      <summary className="min-h-12 cursor-pointer content-center font-semibold text-link">{assistant("farmContext")}</summary>
      <div className="grid gap-3 pb-3 sm:grid-cols-2">
        <label className="grid gap-1">
          {t("farm")}
          <select className="min-h-12 rounded-md border border-line bg-raised px-2" value={thread.farm_id ?? ""} onChange={event => onChange({ ...thread, farm_id: event.target.value || null, unit_id: null })}>
            <option value="">{t("noFarm")}</option>
            {farms.data?.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        {thread.farm_id ? <label className="grid gap-1">
          {t("unit")}
          <select className="min-h-12 rounded-md border border-line bg-raised px-2" value={thread.unit_id ?? ""} onChange={event => onChange({ ...thread, unit_id: event.target.value || null })}>
            <option value="">{t("noUnit")}</option>
            {units.data?.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label> : null}
      </div>
      {farms.isPending || (thread.farm_id && units.isPending) ? <p role="status">{t("loading")}</p> : null}
      {farms.isError || (thread.farm_id && units.isError) ? <p role="status">{assistant("contextUnavailable")}</p> : null}
    </details>
  );
}
