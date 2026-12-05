"use client";

import { useTranslations } from "next-intl";
import type { ApiSchema } from "@/lib/api/client";
import type { JournalJob } from "@/lib/journal/storage";
import { retryJournal } from "@/lib/journal/sync";
import { useOnline } from "@/lib/hooks/use-online";
import { BrandMark } from "@/components/ui/brand-mark";

export function ConversationMessages({ messages, jobs, owner, retrySaved }: { messages: ApiSchema["MessageResponse"][]; jobs: JournalJob[]; owner: string | null; retrySaved: (message: ApiSchema["MessageResponse"]) => Promise<void> }) {
  const t = useTranslations("Journal");
  const online = useOnline();
  const pending = jobs.filter(job => !messages.some(message => message.client_id === job.id && message.role === "assistant"));
  const visible = messages.filter(message => !pending.some(job => job.id === message.client_id && message.role === "user"));
  return <>
    {visible.map(message => <article key={message.id} className={`flex min-w-0 gap-3 ${message.role === "user" ? "justify-end" : ""}`}>
      {message.role === "assistant" ? <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand"><BrandMark kind="short" surface="dark" width={22} /></span> : null}
      <div className={`min-w-0 max-w-[85%] rounded-lg border border-line p-4 ${message.role === "user" ? "bg-brand text-on-brand" : "bg-raised"}`}>
        <p className="whitespace-pre-wrap break-words">{message.body}</p>
        {message.attachments?.length ? <p className="mt-2 text-sm">{t("photos", { count: message.attachments.length })}</p> : null}
        {message.result ? <>
          <p className="mt-3 text-sm font-semibold">{t("confidenceLabel", { value: t(`confidence.${message.result.confidence}`) })}</p>
          {message.result.next_steps.length ? <ol className="mt-3 list-decimal space-y-2 pl-5">{message.result.next_steps.map((step, index) => <li key={index}>{step}</li>)}</ol> : null}
          {message.result.warnings.map((warning, index) => <p key={index} className="mt-3 rounded-md border border-line p-3 text-sm">{warning}</p>)}
        </> : message.safety?.warnings && Array.isArray(message.safety.warnings) ? message.safety.warnings.filter((warning): warning is string => typeof warning === "string").map((warning, index) => <p key={index} className="mt-3 text-sm">{warning}</p>) : null}
        <time className="mt-3 block text-xs" dateTime={message.created_at}>{new Date(message.created_at).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}</time>
        {message.state === "failed" && message.role === "user" ? <div><p className="mt-2 text-sm">{t("unanswered")}</p><button className="min-h-12 font-semibold underline" onClick={() => void retrySaved(message)}>{t("retry")}</button></div> : null}
      </div>
    </article>)}
    {pending.map(job => {
      const body = job.body as ApiSchema["MessageCreate"];
      const photoCount = job.files?.length || body.image_keys?.length || 0;
      return (
        <article key={job.id} className="ml-auto max-w-[85%] rounded-lg border border-dashed border-line bg-raised p-4">
          <p className="whitespace-pre-wrap wrap-break-word">{body.text}</p>
          {photoCount > 0 ? <p className="mt-2 text-sm">{t("photos", { count: photoCount })}</p> : null}
          <p role="status" className="mt-2 text-sm text-subtle">{t(job.state === "failed" ? "sendFailed" : online ? "waitingAnswer" : "queued")}</p>
          {job.state === "failed" ? <button type="button" className="min-h-12 font-semibold text-link" onClick={() => owner && void retryJournal(job.id, owner)}>{t("retry")}</button> : null}
        </article>
      );
    })}
  </>;
}
