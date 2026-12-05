export type NavigationKey = "ask" | "chats" | "home" | "me" | "records";

export type NavigationItem = {
  href: string;
  key: NavigationKey;
};

export const navigationItems: NavigationItem[] = [
  { href: "/", key: "home" },
  { href: "/chats", key: "chats" },
  { href: "/ask", key: "ask" },
  { href: "/records", key: "records" },
  { href: "/me", key: "me" },
];

export function isNavigationItemActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === href;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function isImmersiveRoute(pathname: string): boolean {
  return pathname === "/ask" || pathname === "/scan" || pathname.startsWith("/scan/") || pathname.startsWith("/chats/");
}
