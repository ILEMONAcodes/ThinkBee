"use client";

import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { useIdentity } from "@/components/auth/account-provider";
import { BrandLoader } from "@/components/ui/brand-loader";
import { apiRequest, type ApiSchema } from "@/lib/api/client";
import { countryFlag, countryName } from "@/lib/countries";

export function MemberProfile({ memberId }: Readonly<{ memberId: string }>) {
  const t = useTranslations("Chat");
  const { owner } = useIdentity();
  const profile = useQuery({
    queryKey: ["community-profile", owner, memberId],
    enabled: !!owner,
    queryFn: () => apiRequest<ApiSchema["CommunityProfileResponse"]>(`/community-profiles/${memberId}`, owner as string),
  });

  return (
    <section className="mx-auto max-w-xl py-6 sm:py-12">
      <Link href="/chats" className="inline-flex min-h-12 items-center gap-2 text-link"><ArrowLeft size={20} aria-hidden="true" />{t("backToCommunities")}</Link>
      {profile.isPending ? <BrandLoader size={40} className="mt-8" label={t("loadingProfile")} /> : profile.isError || !profile.data ? (
        <div className="mt-8 rounded-xl border border-line bg-raised p-6"><p role="alert">{t("profileLoadError")}</p><button type="button" className="mt-3 min-h-12 text-link" onClick={() => void profile.refetch()}>{t("retry")}</button></div>
      ) : (
        <article className="mt-6 rounded-2xl border border-line bg-raised p-6 shadow-card sm:p-8">
          <div className="flex size-20 items-center justify-center rounded-full bg-accent font-display text-3xl text-on-accent">{profile.data.display_name.slice(0, 1).toUpperCase()}</div>
          <h1 className="mt-5 break-words font-display text-3xl">{profile.data.display_name}</h1>
          <p className="mt-2 text-subtle">{countryFlag(profile.data.country_code)} {countryName(profile.data.country_code)}</p>
          <dl className="mt-7 divide-y divide-line">
            {profile.data.experience_level ? <div className="py-4"><dt className="text-sm text-muted">{t("memberExperience")}</dt><dd className="mt-1 font-medium">{t(`experienceLevels.${profile.data.experience_level}`)}</dd></div> : null}
            {profile.data.hive_count !== null ? <div className="py-4"><dt className="text-sm text-muted">{t("memberHives")}</dt><dd className="mt-1 font-medium">{profile.data.hive_count.toLocaleString()}</dd></div> : null}
            {profile.data.organization ? <div className="py-4"><dt className="text-sm text-muted">{t("memberOrganization")}</dt><dd className="mt-1 font-medium">{profile.data.organization}</dd></div> : null}
          </dl>
        </article>
      )}
    </section>
  );
}
