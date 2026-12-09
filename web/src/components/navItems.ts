import type { MessageKey } from "../i18n/messages";

export const NAV_ITEMS = [
  { id: "dashboard", href: "#dashboard", labelKey: "nav.dashboard" },
  { id: "portfolio", href: "#portfolio", labelKey: "nav.portfolio" },
  { id: "transactions", href: "#transactions", labelKey: "nav.transactions" },
  { id: "cash", href: "#cash", labelKey: "nav.cash" },
  { id: "performance", href: "#performance", labelKey: "nav.performance" },
  { id: "market-data", href: "#market-data", labelKey: "nav.marketData" },
  { id: "settings", href: "#settings", labelKey: "nav.settings" },
] as const satisfies ReadonlyArray<{ id: string; href: string; labelKey: MessageKey }>;

export type NavItemId = (typeof NAV_ITEMS)[number]["id"];

