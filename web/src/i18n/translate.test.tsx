import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LanguageToggle } from "../components/LanguageToggle";
import { NAV_ITEMS } from "../components/navItems";
import { NavLinks } from "../components/navigation";
import { I18nProvider } from "./I18nProvider";
import { createI18n } from "./i18nContext";
import { interpolate, messageRef, messageTemplate, templateToNodes, translate, translateNodes } from "./translate";
import { useI18n } from "./useI18n";
import type { Locale } from "./locales";

const render = (locale: Locale, node: ReactNode) =>
  renderToStaticMarkup(<I18nProvider initialLocale={locale}>{node}</I18nProvider>);

describe("translate", () => {
  it("looks up keys per language and falls back to the key for unknown ones", () => {
    expect(translate("en", "nav.dashboard")).toBe("Dashboard");
    expect(translate("zh-Hans", "nav.dashboard")).toBe("总览");
    // @ts-expect-error unknown keys do not type-check
    expect(translate("en", "nav.missing")).toBe("nav.missing");
  });

  it("interpolates placeholders, nested references and leaves unknown ones visible", () => {
    const renderRef = (ref: { key: string }) => `<${ref.key}>`;
    expect(interpolate("Showing {shown} of {total}", { shown: 20, total: "152" }, renderRef)).toBe("Showing 20 of 152");
    expect(interpolate("Type: {type}", { type: messageRef("nav.cash") }, renderRef)).toBe("Type: <nav.cash>");
    expect(interpolate("Hello {name}", { other: 1 }, renderRef)).toBe("Hello {name}");
    expect(interpolate("No params {x}", undefined, renderRef)).toBe("No params {x}");
  });

  it("resolves {key, params} references and builds them", () => {
    const i18n = createI18n("zh-Hans");
    expect(i18n.tRef(messageRef("nav.settings"))).toBe("设置");
    expect(messageRef("nav.cash")).toEqual({ key: "nav.cash" });
    expect(messageRef("nav.cash", { a: 1 })).toEqual({ key: "nav.cash", params: { a: 1 } });
  });

  it("splits a sentence around an element, in either word order", () => {
    const link = <a href="#csv">CSV</a>;
    const html = (template: string, nodes: Record<string, ReactNode>) =>
      renderToStaticMarkup(<>{templateToNodes(template, nodes)}</>);
    expect(html("Add from {link} now", { link })).toBe('Add from <a href="#csv">CSV</a> now');
    expect(html("现在从{link}添加", { link })).toBe('现在从<a href="#csv">CSV</a>添加');
    expect(html("Keep {unknown} text", { link })).toBe("Keep {unknown} text");
    expect(html("{link}", { link })).toBe('<a href="#csv">CSV</a>');
    expect(renderToStaticMarkup(<>{translateNodes("zh-Hans", "nav.cash", {})}</>)).toBe("现金");
  });

  it("keeps a message template unchanged when it has no params", () => {
    expect(messageTemplate("en", "recovery.title")).toBe("Local ledger needs recovery");
  });
});

describe("rendering in both languages", () => {
  function Probe() {
    const { t, locale } = useI18n();
    return <p data-locale={locale}>{t("nav.addTransaction")}</p>;
  }

  it("defaults to English without a provider", () => {
    expect(renderToStaticMarkup(<Probe />)).toContain("Add transaction");
  });

  it("renders the navigation in English and Simplified Chinese", () => {
    const ids = NAV_ITEMS.map((item) => item.id);
    const english = render("en", <NavLinks ids={ids} />);
    const chinese = render("zh-Hans", <NavLinks ids={ids} />);
    for (const label of ["Dashboard", "Portfolio", "Transactions", "Cash", "Performance", "Market Data", "Settings"]) {
      expect(english).toContain(`>${label}</a>`);
    }
    for (const label of ["总览", "投资组合", "交易", "现金", "收益", "行情数据", "设置"]) {
      expect(chinese).toContain(`>${label}</a>`);
    }
    expect(chinese).toContain('href="#market-data"');
  });

  it("renders the toggle with 中文 first, each button in its own language, and the active one pressed", () => {
    const english = render("en", <LanguageToggle />);
    const chinese = render("zh-Hans", <LanguageToggle />);
    expect(english.indexOf("中文")).toBeLessThan(english.indexOf("English"));
    expect(english).toContain('lang="zh-Hans"');
    expect(english).toContain('lang="en"');
    expect(english).toMatch(/aria-pressed="false"[^>]*>中文/);
    expect(english).toMatch(/aria-pressed="true"[^>]*>English/);
    expect(chinese).toMatch(/aria-pressed="true"[^>]*>中文/);
    expect(chinese).toMatch(/aria-pressed="false"[^>]*>English/);
    expect(chinese).toContain('role="group"');
    expect(chinese).toContain('aria-label="Language / 语言"');
  });
});
