import type { MouseEventHandler } from "react";
import { useI18n } from "../i18n/useI18n";
import { NAV_ITEMS, type NavItemId } from "./navItems";

interface NavLinksProps {
  ids: readonly NavItemId[];
  activeId?: string;
  onNavigate?: MouseEventHandler<HTMLAnchorElement>;
}

/** Navigation links in the active language; the desktop sidebar and mobile menus share the item list. */
export function NavLinks({ ids, activeId, onNavigate }: NavLinksProps) {
  const { t } = useI18n();
  return (
    <>
      {NAV_ITEMS.filter((item) => ids.includes(item.id)).map((item) => (
        <a
          key={item.id}
          href={item.href}
          aria-current={activeId === item.id ? "page" : undefined}
          onClick={onNavigate}
        >
          {t(item.labelKey)}
        </a>
      ))}
    </>
  );
}
