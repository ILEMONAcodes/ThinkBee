"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useIdentity } from "@/components/auth/account-provider";
import type { ApiSchema } from "@/lib/api/client";
import { useJournal } from "@/lib/hooks/use-journal";
import { journalDb, journalKey, journalGeneration, saveJournalDraft, queueJournalJob, notifyJournal } from "@/lib/journal/storage";
import { syncJournal } from "@/lib/journal/sync";

const schema = z.object({
  title: z.string().trim().min(1).max(120), note: z.string().max(8000),
  type: z.enum(["observation", "inspection", "treatment", "planting", "harvest", "note"]),
  occurred: z.string().min(1).refine(value => Number.isFinite(new Date(value).getTime())),
  farm: z.string(), unit: z.string(), confirmed: z.boolean().refine(value => value),
});
type Values = z.infer<typeof schema>;
function localDate(value: string) { const date = new Date(value); return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); }
export function RecordForm({ record, scan }: { record?: ApiSchema["RecordResponse"]; scan?: ApiSchema["ScanDetail"] }) {
  const t = useTranslations("Journal");
  const router = useRouter();
  const { owner } = useIdentity();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [clientId] = useState(() => record?.client_id || crypto.randomUUID());
  const key = owner ? journalKey(owner, `log-draft/${record?.id || scan?.id || "new"}`) : "";
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: {
    title: record?.title || scan?.result?.suggested_record?.title || "", note: record?.note || scan?.result?.observations.join("\n") || "",
    type: record?.type || "observation", occurred: localDate(record?.occurred_at || new Date().toISOString()),
    farm: record?.farm_id || scan?.farm_id || "", unit: record?.unit_id || scan?.unit_id || "", confirmed: false,
  } });
  const writes = useRef(Promise.resolve());
  const { reset, subscribe } = form;
  const farms = useJournal<ApiSchema["FarmPage"]>("/farms");
  const farm = useWatch({ control: form.control, name: "farm" });
  const units = useJournal<ApiSchema["UnitPage"]>(farm ? `/farms/${farm}/units` : null);
  useEffect(() => {
    let active = true;
    if (!owner) return;
    void journalDb.drafts.get(key).then(draft => {
      if (!active) return;
      if (draft?.text) { const parsed = schema.omit({ confirmed: true }).safeParse(JSON.parse(draft.text)); if (parsed.success) reset({ ...parsed.data, confirmed: false }); }
      setReady(true);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [key, owner, reset]);
  useEffect(() => {
    if (!ready || !owner) return;
    const unsubscribe = subscribe({ formState: { values: true }, callback: ({ values }) => {
      const generation = journalGeneration();
      writes.current = writes.current.then(async () => { await saveJournalDraft({ key, owner, text: JSON.stringify(values), kind: "log", recordId: record?.id, scanId: scan?.id }, generation); }).catch(() => { setError(true); });
    } });
    return unsubscribe;
  }, [ready, owner, key, subscribe, record?.id, scan?.id]);
  const save = (event: FormEvent) => form.handleSubmit(async value => {
    if (!owner) return;
    setSaving(true); setError(false);
    const generation = journalGeneration();
    const body: ApiSchema["RecordCreate"] = { client_id: clientId, title: value.title, note: value.note, type: value.type, occurred_at: new Date(value.occurred).toISOString(), farm_id: value.farm || null, unit_id: value.unit || null, scan_id: record?.scan_id || scan?.id || null, confirmed: true };
    try {
      await writes.current;
      if (generation !== journalGeneration()) return;
      await queueJournalJob({ id: record?.id || clientId, owner, kind: "record", path: record ? `/records/${record.id}` : "/records", method: record ? "PUT" : "POST", body, state: "queued", createdAt: new Date().toISOString() }, generation, key);
      notifyJournal(); void syncJournal(owner); router.push("/records");
    } catch { setError(true); setSaving(false); }
  })(event);
  return <form onSubmit={save}><fieldset disabled={!ready || saving} className="space-y-5">
    <label className="block font-medium">{t("logTitle")}<input className="journal-field" maxLength={120} {...form.register("title")} /></label>
    <label className="block font-medium">{t("logType")}<select className="journal-field" {...form.register("type")}>{["observation", "inspection", "treatment", "planting", "harvest", "note"].map(type => <option key={type} value={type}>{t(`types.${type}`)}</option>)}</select></label>
    <label className="block font-medium">{t("occurred")}<input type="datetime-local" className="journal-field" {...form.register("occurred")} /></label>
    <label className="block font-medium">{t("farm")}<select className="journal-field" {...form.register("farm", { onChange: () => form.setValue("unit", "") })}><option value="">{t("noFarm")}</option>{farms.data?.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    {farm ? <label className="block font-medium">{t("unit")}<select className="journal-field" {...form.register("unit")}><option value="">{t("noUnit")}</option>{units.data?.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label> : null}
    <label className="block font-medium">{t("notes")}<textarea rows={6} maxLength={8000} className="journal-field" {...form.register("note")} /></label>
    {record?.scan_id || scan?.id ? <Link className="inline-flex min-h-12 items-center text-link" href={`/scan?scanId=${record?.scan_id || scan?.id}`}>{t("originalScan")}</Link> : null}
    <label className="flex min-h-12 items-start gap-3 rounded-md border border-line p-4"><input type="checkbox" className="mt-1 size-5 shrink-0" {...form.register("confirmed")} /><span>{t("confirmLog")}</span></label>
    {Object.keys(form.formState.errors).length ? <p role="alert">{t("checkForm")}</p> : null}
    {error ? <p role="alert">{t("storageError")}</p> : null}
    <div className="flex flex-wrap gap-3"><button disabled={!ready || saving} className="journal-action bg-accent text-on-accent disabled:opacity-50">{t(saving ? "saving" : "saveLog")}</button><Link className="journal-action border border-line text-link" href="/records">{t("back")}</Link></div>
  </fieldset></form>;
}
