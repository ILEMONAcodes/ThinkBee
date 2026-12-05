"use client";

import { Hexagon } from "@phosphor-icons/react/dist/csr/Hexagon";
import { ChatCircleDots } from "@phosphor-icons/react/dist/csr/ChatCircleDots";
import { House } from "@phosphor-icons/react/dist/csr/House";
import { Notebook } from "@phosphor-icons/react/dist/csr/Notebook";
import { UserCircle } from "@phosphor-icons/react/dist/csr/UserCircle";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { isNavigationItemActive, navigationItems } from "@/lib/navigation";

const icons = { home: House, chats: ChatCircleDots, ask: Hexagon, records: Notebook, me: UserCircle };

export function NavigationLinks({ variant }: Readonly<{ variant: "mobile" | "desktop" }>) {
  const pathname = usePathname();
  const t = useTranslations("Navigation");
  const activeIndex = navigationItems.findIndex((item) => isNavigationItemActive(pathname, item.href));
  const offset = variant === "mobile"
    ? `translateX(${activeIndex * 100}%)`
    : `translateY(${activeIndex * 64}px)`;
  return (
    <>
      <span
        aria-hidden
        className={`navigation-indicator ${variant}-indicator`}
        style={{ transform: offset, opacity: activeIndex < 0 ? 0 : 1 }}
      />
      {navigationItems.map((item) => {
        const active = isNavigationItemActive(pathname, item.href);
        const Icon = icons[item.key];
        const assistant = item.key === "ask";
        return (
          <Link
            aria-label={assistant ? t("ask") : undefined}
            aria-current={active ? "page" : undefined}
            className={`navigation-link ${variant === "desktop" ? "rail-link" : "mobile-link"} ${assistant ? "assistant-link" : ""}`}
            href={item.href}
            key={item.key}
            title={t(assistant && variant === "mobile" ? "askShort" : item.key)}
          >
            <span className={assistant ? "navigation-icon assistant-icon" : "navigation-icon"}>
              <Icon aria-hidden size={24} weight={active ? "fill" : "regular"} />
            </span>
            <span className={variant === "desktop" ? "rail-label" : "navigation-label"}>
              {t(assistant && variant === "mobile" ? "askShort" : item.key)}
            </span>
          </Link>
        );
      })}
    </>
  );
}
