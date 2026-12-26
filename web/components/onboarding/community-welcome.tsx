"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useIdentity } from "@/components/auth/account-provider";
import { BrandLoader } from "@/components/ui/brand-loader";
import { apiRequest, type ApiSchema } from "@/lib/api/client";

type Space = ApiSchema["ChatSpaceResponse"];

export function CommunityWelcome() {
  const t = useTranslations("CommunityWelcome");
  const router = useRouter();
  const { owner } = useIdentity();
  const [space, setSpace] = useState<Space>();
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!owner) return;
    let active = true;
    void apiRequest<ApiSchema["ChatSpaceListResponse"]>("/chat/spaces/public", owner)
      .then((result) => {
        if (active) setSpace(result.spaces.find((item) => item.is_system && item.kind === "community" && item.name === "Beekeepers"));
      })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [owner]);

  const finish = async (destination: string, join = false) => {
    if (!owner || working) return;
    setWorking(true);
    setError(false);
    try {
      if (join && space) await apiRequest(`/chat/spaces/${space.id}/join`, owner, "POST");
      await apiRequest<ApiSchema["ProfileResponse"]>("/me/chat-profile", owner, "PATCH", { community_welcome_seen: true });
      router.replace(destination);
    } catch {
      setError(true);
      setWorking(false);
    }
  };

  return (
    <section className="mx-auto max-w-3xl py-5 sm:py-12" aria-labelledby="community-welcome-title">
      <div className="overflow-hidden rounded-2xl border border-line bg-raised shadow-card">
        <div className="relative h-52 sm:h-72">
          <Image src="/onboarding/welcome-apiary.webp" alt={t("photoAlt")} fill priority sizes="(min-width: 768px) 768px, 100vw" className="object-cover" />
          <div className="absolute inset-0 bg-linear-to-t from-forest-950/80 via-transparent to-forest-950/10" />
          <p className="absolute left-5 top-5 rounded-pill bg-forest-900/85 px-4 py-2 text-sm font-semibold text-forest-50">{t("welcome")}</p>
        </div>
        <div className="p-5 sm:p-8">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-link">{t("eyebrow")}</p>
          <h1 id="community-welcome-title" className="mt-2 font-display text-3xl leading-tight sm:text-5xl">{t("title")}</h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-subtle sm:text-lg">{t("body")}</p>

          <div className="mt-6 rounded-xl border border-line bg-sunken p-4 sm:p-5">
            {loading ? <BrandLoader size={36} label={t("loadingSpaces")} /> : space ? (
              <div className="flex items-center gap-4">
                <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-forest-900">
                  <Image src={space.avatar_key || "/photos/brood-comb.webp"} alt="" fill sizes="64px" className="object-cover" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-2xl">{space.name}</h2>
                  <p className="text-sm text-subtle">{space.description}</p>
                  <p className="mt-1 text-xs text-muted">{t("memberCount", { count: space.member_count })}</p>
                </div>
              </div>
            ) : <p className="text-subtle" role="status">{t("noSpaces")}</p>}
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={() => space && void finish(`/chats/${space.id}`, true)} disabled={!space || loading || working} className="min-h-14 rounded-pill bg-accent px-6 py-3 font-semibold text-on-accent shadow-float hover:bg-accent-press disabled:opacity-60">
              {working ? t("joining") : t("join")}
            </button>
            <button type="button" onClick={() => void finish("/ask")} disabled={working} className="min-h-14 rounded-pill border border-line bg-transparent px-6 py-3 font-semibold text-text hover:bg-sunken disabled:opacity-60">
              {t("exploreAi")}
            </button>
          </div>
          {error ? <p className="mt-4 text-sm text-danger" role="alert">{t("error")}</p> : null}
        </div>
      </div>
    </section>
  );
}
