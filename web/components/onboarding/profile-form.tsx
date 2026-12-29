"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";

import { SetupError } from "@/components/onboarding/feedback";
import { errorKey } from "@/lib/api/errors";
import { getSupabase } from "@/lib/auth/client";
import { changeDraft } from "@/lib/db/onboarding";
import { useAccount } from "@/lib/hooks/use-account";
import { profileSchema, type ProfileFormValues } from "@/lib/onboarding/forms";
import { queueProfile } from "@/lib/onboarding/queue";
import { syncSetup } from "@/lib/onboarding/sync";
import { countries, countryFlag } from "@/lib/countries";
import { emptyProfile } from "@/lib/onboarding/forms";

export function ProfileForm() {
  const t = useTranslations("Setup");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { owner, account } = useAccount();
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState(false);
  const initial = {
    ...emptyProfile,
    ...account.data?.profile,
    ...account.data?.profileDraft,
    full_name: account.data?.profileDraft?.full_name ?? account.data?.profile?.full_name ?? "",
    bio: account.data?.profileDraft?.bio ?? account.data?.profile?.bio ?? "",
    area_state: account.data?.profileDraft?.area_state ?? account.data?.profile?.area_state ?? "",
    organization: account.data?.profileDraft?.organization ?? account.data?.profile?.organization ?? "",
  };
  const { register, handleSubmit, subscribe, control, getFieldState, setValue, formState: { errors, isSubmitting } } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema), defaultValues: initial,
  });
  const values = useWatch({ control });
  useEffect(() => {
    if (initial.full_name) return;
    let active = true;
    void getSupabase().auth.getSession().then(({ data }) => {
      const name: unknown = data.session?.user.user_metadata.full_name;
      if (active && typeof name === "string" && name.trim().length <= 80 && !getFieldState("full_name").isDirty) {
        setValue("full_name", name.trim());
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, [getFieldState, initial.full_name, setValue]);
  useEffect(() => {
    const unsubscribe = subscribe({ formState: { values: true }, callback: ({ values: value }) => {
      if (!owner) return;
      setSaved(false);
      void changeDraft(owner, (draft) => { draft.profileDraft = { ...emptyProfile, ...value }; })
        .then(() => { setSaved(true); setError(undefined); }).catch(setError);
    } });
    return unsubscribe;
  }, [owner, subscribe]);
  const submit = async (value: ProfileFormValues) => {
    if (!owner) return;
    try {
      await queueProfile(owner, value);
      try {
        await syncSetup(owner);
        void queryClient.invalidateQueries({ queryKey: ["account", owner] });
      }
      catch (failure) {
        // Rejected details need a correction; connection failures stay queued for retry.
        if (["nicknameTaken", "invalid"].includes(errorKey(failure))) {
          setError(failure);
          return;
        }
      }
      router.push("/setup/farm");
    }
    catch (failure) { setError(failure); }
  };
  return <div className="setup-columns">
    <section>
      <p className="setup-kicker">{t("profileStep")}</p><h1 className="setup-title">{t("profileTitle")}</h1>
      <p className="mt-5 text-lg text-subtle">{t("profileBody")}</p>
      <form className="mt-8 space-y-5" onSubmit={handleSubmit(submit)} noValidate>
        <div><label className="setup-label" htmlFor="full_name">{t("profileFullName")}</label><input {...register("full_name")} id="full_name" className="setup-input" autoComplete="name" maxLength={80} aria-invalid={!!errors.full_name} />
          {errors.full_name ? <p className="setup-field-error">{t("fullNameRequired")}</p> : null}<p className="mt-1 text-sm text-subtle">{t("fullNamePrivate")}</p></div>
        <div><label className="setup-label" htmlFor="display_name">{t("nickname")}</label><input {...register("display_name")} id="display_name" className="setup-input" autoComplete="nickname" maxLength={30} aria-invalid={!!errors.display_name} aria-describedby="nickname-hint" />
          {errors.display_name ? <p className="setup-field-error" id="nickname-hint">{t("nicknameInvalid")}</p> : <p className="mt-1 text-sm text-subtle" id="nickname-hint">{t("nicknameHint")}</p>}</div>
        <div><label className="setup-label" htmlFor="country_code">{t("country")}</label><select {...register("country_code")} id="country_code" className="setup-input" autoComplete="country-name">{countries.map((country) => <option key={country.code} value={country.code}>{countryFlag(country.code)} {country.name}</option>)}</select></div>
        <div><label className="setup-label" htmlFor="area_state">{t("regionOptional")}</label><input {...register("area_state")} id="area_state" className="setup-input" autoComplete="address-level1" maxLength={80} /></div>
        <div><label className="setup-label" htmlFor="experience_level">{t("experience")}</label><select {...register("experience_level")} id="experience_level" className="setup-input">{(["starter", "beginner", "intermediate", "experienced", "commercial", "other"] as const).map((level) => <option key={level} value={level}>{t(`experienceLevels.${level}`)}</option>)}</select></div>
        <div><label className="setup-label" htmlFor="hive_count">{t("managedHives")}</label><input {...register("hive_count", { valueAsNumber: true })} id="hive_count" className="setup-input" type="number" min={0} max={1_000_000} step={1} inputMode="numeric" />{errors.hive_count ? <p className="setup-field-error">{t("hiveCountProfileInvalid")}</p> : null}</div>
        <div><label className="setup-label" htmlFor="organization">{t("organizationOptional")}</label><input {...register("organization")} id="organization" className="setup-input" maxLength={160} /></div>
        <div><label className="setup-label" htmlFor="bio">{t("bio")}</label><textarea {...register("bio")} id="bio" className="setup-input" rows={4} maxLength={280} aria-describedby="bio-hint" /><p className="mt-2 text-sm text-subtle" id="bio-hint">{t("bioHint", { count: values.bio?.length ?? 0 })}</p></div>
        <fieldset className="space-y-2"><legend className="setup-label">{t("optionalProfileVisibility")}</legend>{(["show_experience", "show_hive_count", "show_organization"] as const).map((field) => <label className="setup-checkbox" key={field}><input {...register(field)} type="checkbox" /><span>{t(`show.${field}`)}</span></label>)}</fieldset>
        <p className="text-sm text-subtle">{t("photoLater")}</p>
        {saved ? <p role="status" className="text-sm text-link">{t("draftSaved")}</p> : null}
        {error ? <SetupError error={error} /> : null}
        <button className="setup-primary w-full" type="submit" disabled={isSubmitting}>{isSubmitting ? t("saving") : t("continue")}</button>
      </form>
    </section>
    <aside className="setup-preview">
      <p className="setup-kicker">{t("preview")}</p>
      <div className="mt-8 flex size-20 items-center justify-center rounded-full bg-accent font-display text-3xl text-on-accent" aria-hidden>{values.display_name?.trim().slice(0, 1).toUpperCase() || "—"}</div>
      <h2 className="mt-6 wrap-break-word font-display text-3xl">{values.display_name?.trim() || t("yourName")}</h2>
      <p className="mt-2 text-subtle">{countryFlag(values.country_code || "NG")} {countries.find((country) => country.code === values.country_code)?.name}</p>
      <p className="mt-3 whitespace-pre-wrap wrap-break-word text-subtle">{values.bio?.trim() || t("yourBio")}</p>
      <p className="mt-8 text-sm text-subtle">{t("profilePrivacy")}</p>
      <div className="mt-8 border-t border-line pt-6"><p className="text-sm text-subtle">{t("farmerId")}</p><p className="mt-2 font-semibold">{account.data?.user?.farmer_id}</p><p className="mt-2 text-sm text-subtle">{t("internalId")}</p></div>
    </aside>
  </div>;
}
