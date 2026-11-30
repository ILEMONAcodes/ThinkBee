import Dexie, { type EntityTable } from "dexie";
import { apiRequest, type ApiSchema } from "@/lib/api/client";
import { AppError } from "@/lib/api/errors";

type Snapshot = { key: string; owner: string; value: unknown };
export type JournalJob = {
  id: string; owner: string; kind: "record" | "question";
  path: string; method: "POST" | "PUT"; body: ApiSchema["RecordCreate"] | ApiSchema["MessageCreate"];
  recordId?: string; scanId?: string; threadId?: string; newThread?: ApiSchema["ThreadCreate"];
  files?: File[]; state: "queued" | "failed"; createdAt: string;
};
export type JournalDraft = { kind?: "log" | "question"; recordId?: string; scanId?: string; threadId?: string; newThread?: ApiSchema["ThreadCreate"]; updatedAt?: string; key: string; owner: string; text: string; files?: File[]; value?: ApiSchema["RecordCreate"] };
class JournalDatabase extends Dexie {
  snapshots!: EntityTable<Snapshot, "key">;
  jobs!: EntityTable<JournalJob, "id">;
  drafts!: EntityTable<JournalDraft, "key">;
  constructor() {
    super("thinkbee-journal");
    this.version(1).stores({ snapshots: "key, owner", jobs: "id, owner", drafts: "key, owner" });
  }
}
export const journalDb = new JournalDatabase();
let generation = 0;
export const journalGeneration = () => generation;
export const journalKey = (owner: string, path: string) => `${owner}:${path}`;
export function notifyJournal() { if (typeof window !== "undefined") window.dispatchEvent(new Event("journal-change")); }
export async function clearJournal() {
  generation++;
  await journalDb.transaction("rw", journalDb.snapshots, journalDb.jobs, journalDb.drafts, async () => {
    await journalDb.snapshots.clear(); await journalDb.jobs.clear(); await journalDb.drafts.clear();
  });
}
export async function cachePrivate<T>(owner: string, path: string, value: T, started = generation) {
  await journalDb.transaction("rw", journalDb.snapshots, async () => {
    if (started === generation) await journalDb.snapshots.put({ key: journalKey(owner, path), owner, value });
  });
}
export async function cachedPrivate<T>(owner: string, path: string): Promise<T | undefined> {
  return (await journalDb.snapshots.get(journalKey(owner, path)))?.value as T | undefined;
}
export async function readPrivate<T>(owner: string, path: string): Promise<T> {
  const started = generation;
  try {
    if (!navigator.onLine) throw new Error("Offline");
    const result = await apiRequest<T>(path, owner);
    await cachePrivate(owner, path, result, started);
    if (path.startsWith("/records/timeline?")) {
      const page = result as ApiSchema["TimelinePage"];
      await Promise.all(page.items.map(item => cachePrivate(owner, item.scan ? `/scans/${item.id}` : `/records/${item.id}`, item.scan || item.record, started)));
    }
    // List responses carry complete detail, so loaded history can reopen offline.
    const resource = path.startsWith("/scans?") ? "/scans" : path.startsWith("/records?") ? "/records" : path.startsWith("/assistant/threads?") ? "/assistant/threads" : null;
    if (resource && Array.isArray(result)) {
      const rows = result as (ApiSchema["ScanDetail"] | ApiSchema["RecordResponse"] | ApiSchema["ThreadResponse"])[];
      await Promise.all(rows.map(row => cachePrivate(owner, `${resource}/${row.id}`, row, started)));
    }
    return result;
  } catch (error) {
    if (error instanceof AppError && error.status && error.status < 500) throw error;
    const saved = await cachedPrivate<T>(owner, path);
    if (saved !== undefined) return saved;
    throw error;
  }
}

export async function saveJournalDraft(draft: JournalDraft, expectedGeneration: number) {
  await journalDb.transaction("rw", journalDb.drafts, async () => {
    if (expectedGeneration !== generation) return;
    await journalDb.drafts.put({ ...draft, updatedAt: new Date().toISOString() });
  });
}
export async function queueJournalJob(job: JournalJob, expectedGeneration: number, draftKey?: string) {
  await journalDb.transaction("rw", journalDb.jobs, journalDb.drafts, async () => {
    if (expectedGeneration !== generation) throw new AppError("account_changed");
    await journalDb.jobs.put(job);
    if (draftKey) await journalDb.drafts.delete(draftKey);
  });
}
