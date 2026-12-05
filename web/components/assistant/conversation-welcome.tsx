"use client";

import { Hexagon, Plant } from "@phosphor-icons/react/dist/ssr";
import { useTranslations } from "next-intl";

export type AssistantSubject = "hive" | "crop";
const starters = [{ subject: "hive", Icon: Hexagon }, { subject: "crop", Icon: Plant }] as const;

export function ConversationWelcome({ subject, disabled, onStarter }: {
  subject?: AssistantSubject;
  disabled: boolean;
  onStarter: (subject: AssistantSubject) => void;
}) {
  const t = useTranslations("Assistant");
  return (
    <div className="assistant-welcome mx-auto flex w-full max-w-2xl flex-col gap-5 sm:gap-8">
      <div>
        <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl">{t("greeting")}</h2>
        <p className="mt-3 max-w-lg text-base leading-relaxed text-subtle sm:text-xl">{t("welcome")}</p>
      </div>
      <div className="rounded-xl border border-line bg-raised p-3 sm:p-5">
        <h3 className="mb-3 px-1 font-medium sm:text-lg">{t("starters")}</h3>
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          {starters.map(({ subject: value, Icon }) => (
            <button
              key={value}
              type="button"
              disabled={disabled}
              onClick={() => onStarter(value)}
              className={`flex min-h-12 flex-col items-start gap-2 rounded-lg border bg-sunken p-3 text-start hover:border-link focus-visible:outline-offset-2 sm:p-4 ${value === subject ? "border-link" : "border-line"}`}
            >
              <Icon className="text-link" size={23} aria-hidden />
              <span className="font-semibold leading-tight">{t(`${value}.title`)}</span>
              <span className="text-sm leading-snug text-subtle">{t(`${value}.hint`)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
