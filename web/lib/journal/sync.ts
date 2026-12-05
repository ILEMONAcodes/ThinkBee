import { apiRequest, type ApiSchema } from "@/lib/api/client";
import { markPwaMeaningfulUse } from "@/lib/pwa/meaningful-use";
import { uploadScanPhoto } from "@/lib/scans/upload";
import { cachePrivate, journalDb, journalGeneration, queueJournalJob, notifyJournal, type JournalJob } from "./storage";

const running = new Map<string, Promise<void>>();
const resync = new Set<string>();
export function syncJournal(owner: string): Promise<void> {
  const existing = running.get(owner);
  if (existing) { resync.add(owner); return existing; }
  const task = run(owner).catch(() => undefined).finally(() => { running.delete(owner); if (resync.delete(owner)) void syncJournal(owner); });
  running.set(owner, task);
  return task;
}
async function run(owner: string) {
  if (!navigator.onLine) return;
  const generation = journalGeneration();
  const jobs = (await journalDb.jobs.where("owner").equals(owner).toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const blocked = new Set<string>();
  for (const job of jobs) {
    if (generation !== journalGeneration()) return;
    const target = job.scanId || job.threadId || job.id;
    if (job.state === "failed" || blocked.has(target)) { blocked.add(target); continue; }
    try {
      await processJob(job, generation);
      if (generation !== journalGeneration()) return;
      await journalDb.jobs.delete(job.id);
    } catch {
      if (generation !== journalGeneration() || !navigator.onLine) return;
      await journalDb.jobs.update(job.id, { state: "failed" });
      blocked.add(target);
    }
  }
  if (jobs.length && generation === journalGeneration()) notifyJournal();
}
async function processJob(job: JournalJob, generation: number) {
  let path = job.path;
  if (job.kind === "question") {
    if (job.scanId) {
      const thread = await apiRequest<ApiSchema["ThreadResponse"]>(`/scans/${job.scanId}/conversation`, job.owner, "POST");
      await cachePrivate(job.owner, `/scan-thread/${job.scanId}`, thread, generation);
      path = `/assistant/threads/${thread.id}/messages`;
    } else if (job.newThread) {
      const thread = await apiRequest<ApiSchema["ThreadResponse"]>("/assistant/threads", job.owner, "POST", job.newThread);
      path = `/assistant/threads/${thread.id}/messages`;
    }
    const body = job.body as ApiSchema["MessageCreate"];
    if (job.files?.length) {
      const keys = await Promise.all(job.files.map(file => uploadScanPhoto(file, job.owner)));
      if (generation !== journalGeneration()) throw new Error("Account changed");
      job.body = { ...body, image_keys: keys };
      job.files = [];
      await queueJournalJob(job, generation);
    }
    await apiRequest<ApiSchema["AnswerResult"]>(path, job.owner, "POST", job.body, { timeoutMs: 60_000 });
    const messages = await apiRequest<ApiSchema["MessageResponse"][]>(path, job.owner);
    await cachePrivate(job.owner, path, messages, generation);
    if (generation === journalGeneration()) markPwaMeaningfulUse("sent_message");
  } else {
    const saved = await apiRequest<ApiSchema["RecordResponse"]>(path, job.owner, job.method, job.body);
    await cachePrivate(job.owner, `/records/${saved.id}`, saved, generation);
    const timelinePath = "/records/timeline?limit=25";
    const timeline = await apiRequest<ApiSchema["TimelinePage"]>(timelinePath, job.owner);
    await cachePrivate(job.owner, timelinePath, timeline, generation);
  }
}
export async function retryJournal(id: string, owner: string) {
  const job = await journalDb.jobs.get(id);
  if (job?.owner !== owner) return;
  await journalDb.jobs.update(id, { state: "queued" });
  notifyJournal();
  await syncJournal(owner);
}
