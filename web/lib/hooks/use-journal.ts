"use client";

import { useQuery } from "@tanstack/react-query";
import { useLiveQuery } from "dexie-react-hooks";
import { useIdentity } from "@/components/auth/account-provider";
import { cachedPrivate, journalDb, readPrivate } from "@/lib/journal/storage";

export function useJournal<T>(path: string | null) {
  const { owner } = useIdentity();
  const cached = useLiveQuery(() => owner && path ? cachedPrivate<T>(owner, path) : undefined, [owner, path]);
  const query = useQuery({
    queryKey: ["journal", owner, path], enabled: !!owner && !!path,
    queryFn: () => readPrivate<T>(owner!, path!), networkMode: "always", refetchOnReconnect: "always",
  });
  return { ...query, data: query.isError ? query.data : cached ?? query.data, isPending: query.isPending && cached === undefined };
}
export function useJournalJobs() {
  const { owner } = useIdentity();
  return useLiveQuery(async () => owner ? (await journalDb.jobs.where("owner").equals(owner).toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : [], [owner], []);
}
