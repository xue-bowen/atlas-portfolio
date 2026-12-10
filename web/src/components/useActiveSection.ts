import { useEffect, useState } from "react";
import { NAV_ITEMS } from "./navItems";

const SECTION_IDS = NAV_ITEMS.map((item) => item.id);

/**
 * Which nav section is in view. The page is one long scroll, so this follows
 * scroll and the hash rather than hiding the other sections.
 */
export function useActiveSection(enabled: boolean): string {
  const [activeId, setActiveId] = useState("dashboard");

  useEffect(() => {
    if (!enabled) return;
    const update = () => {
      const nodes = SECTION_IDS.map((id) => document.getElementById(id)).filter(
        (node): node is HTMLElement => node !== null,
      );
      if (nodes.length === 0) return;
      // Stay with the section that has reached the top of the content, so the
      // short dashboard header stays current until the next section scrolls up.
      const marker = 96;
      let current = nodes[0].id;
      for (const node of nodes) {
        if (node.getBoundingClientRect().top <= marker) current = node.id;
      }
      setActiveId(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("hashchange", update);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("hashchange", update);
      window.removeEventListener("resize", update);
    };
  }, [enabled]);

  return activeId;
}
