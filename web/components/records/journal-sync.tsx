"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useIdentity } from "@/components/auth/account-provider";
import { syncJournal } from "@/lib/journal/sync";

export function JournalSync() {
  const { owner } = useIdentity();
  const query = useQueryClient();
  useEffect(() => {
    if (!owner) return;
    const sync = () => { if (document.visibilityState === "visible") void syncJournal(owner); };
    const changed = () => { void query.invalidateQueries({ predicate: q => ["journal", "conversation", "scan"].includes(String(q.queryKey[0])) }); };
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("journal-change", changed);
    const timer = setInterval(sync, 60_000);
    sync();
    return () => {
      clearInterval(timer); window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", sync); window.removeEventListener("journal-change", changed);
    };
  }, [owner, query]);
  return null;
}
