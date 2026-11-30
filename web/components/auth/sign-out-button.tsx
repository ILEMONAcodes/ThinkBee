"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { useIdentity } from "@/components/auth/account-provider";
import { journalDb } from "@/lib/journal/storage";
import { signOutOnDevice } from "@/lib/app-lock/session";

export function SignOutButton({ pending, onError }: Readonly<{ pending: boolean; onError: (error: unknown) => void }>) {
  const t = useTranslations("Setup");
  const { owner } = useIdentity();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    try {
      await signOutOnDevice();
    } catch (error) { onError(error); }
    finally { setBusy(false); }
  };
  const checkDrafts = async () => {
    setBusy(true);
    try {
      const [jobs, drafts] = owner ? await Promise.all([
        journalDb.jobs.where("owner").equals(owner).count(),
        journalDb.drafts.where("owner").equals(owner).filter(draft => !!(draft.text.trim() || draft.files?.length)).count(),
      ]) : [0, 0];
      if (pending || jobs || drafts) setConfirm(true);
      else await signOut();
    } catch (error) { onError(error); }
    finally { setBusy(false); }
  };
  return <div className="mt-6">
    <button className="setup-secondary" type="button" disabled={busy} onClick={() => void checkDrafts()}>{t("signOut")}</button>
    {confirm ? <div className="setup-feedback" role="alert"><p>{t("signOutWarning")}</p><div className="mt-4 flex flex-wrap gap-3"><button className="setup-secondary" type="button" disabled={busy} onClick={() => setConfirm(false)}>{t("keepDrafts")}</button><button className="setup-primary" type="button" disabled={busy} onClick={() => void signOut()}>{t("discardSignOut")}</button></div></div> : null}
  </div>;
}
