import { describe, expect, it } from "vitest";
import {
  HTML_LANG,
  LOCALE_STORAGE_KEY,
  applyHtmlLang,
  localeFromNavigatorLanguage,
  readSavedLocale,
  resolveLocale,
  saveLocale,
} from "./locales";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

const throwingStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

describe("language detection", () => {
  it.each(["zh", "zh-CN", "zh-Hans", "zh-SG", "zh-TW", "zh-HK", "zh-Hant", "ZH-cn", "zh_CN"])(
    "maps browser language %s to Simplified Chinese",
    (language) => {
      expect(localeFromNavigatorLanguage(language)).toBe("zh-Hans");
    },
  );

  it.each(["en", "en-US", "fr", "ja", "de-CH", "zhx", "", undefined, null])(
    "maps browser language %s to English",
    (language) => {
      expect(localeFromNavigatorLanguage(language)).toBe("en");
    },
  );

  it("prefers the saved preference over the browser language", () => {
    expect(resolveLocale("en", "zh-CN")).toBe("en");
    expect(resolveLocale("zh-Hans", "en-US")).toBe("zh-Hans");
    expect(resolveLocale(undefined, "zh-TW")).toBe("zh-Hans");
    expect(resolveLocale(undefined, "en-GB")).toBe("en");
  });

  it("reads only valid saved values", () => {
    expect(readSavedLocale(memoryStorage({ [LOCALE_STORAGE_KEY]: "zh-Hans" }))).toBe("zh-Hans");
    expect(readSavedLocale(memoryStorage({ [LOCALE_STORAGE_KEY]: "en" }))).toBe("en");
    expect(readSavedLocale(memoryStorage({ [LOCALE_STORAGE_KEY]: "zh-CN" }))).toBeUndefined();
    expect(readSavedLocale(memoryStorage({ [LOCALE_STORAGE_KEY]: "" }))).toBeUndefined();
    expect(readSavedLocale(memoryStorage())).toBeUndefined();
  });

  it("does not crash when storage is blocked", () => {
    expect(readSavedLocale(throwingStorage)).toBeUndefined();
    expect(saveLocale("zh-Hans", throwingStorage)).toBe(false);
  });

  it("saves the explicit choice under its own key", () => {
    const storage = memoryStorage();
    expect(saveLocale("zh-Hans", storage)).toBe(true);
    expect(storage.data).toEqual({ "atlas-portfolio.ui-language.v1": "zh-Hans" });
  });

  it("sets <html lang> from the locale", () => {
    const root = { lang: "en" };
    applyHtmlLang("zh-Hans", root);
    expect(root.lang).toBe("zh-Hans");
    applyHtmlLang("en", root);
    expect(root.lang).toBe(HTML_LANG.en);
  });
});
