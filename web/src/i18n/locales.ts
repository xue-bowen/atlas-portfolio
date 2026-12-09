/** Supported UI languages. The stored ledger, backups and caches never depend on this. */
export const LOCALES = ["en", "zh-Hans"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

/** Only an explicit toggle writes this key; a detected language is never saved. */
export const LOCALE_STORAGE_KEY = "atlas-portfolio.ui-language.v1";

/** BCP 47 tag for `Intl` formatters. */
export const INTL_LOCALE: Record<Locale, string> = {
  en: "en",
  "zh-Hans": "zh-Hans",
};

/** Value of `<html lang>`. */
export const HTML_LANG: Record<Locale, string> = {
  en: "en",
  "zh-Hans": "zh-Hans",
};

/** Each language is always named in itself, whatever the active language is. */
export const LOCALE_NATIVE_NAME: Record<Locale, string> = {
  en: "English",
  "zh-Hans": "中文",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Any Chinese browser language (zh, zh-CN, zh-TW, zh-HK, zh-Hans…) maps to Simplified Chinese. */
export function localeFromNavigatorLanguage(language: string | undefined | null): Locale {
  return typeof language === "string" && /^zh(?:[-_]|$)/i.test(language.trim())
    ? "zh-Hans"
    : DEFAULT_LOCALE;
}

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem">;

export function readSavedLocale(storage?: ReadableStorage): Locale | undefined {
  try {
    const source = storage ?? window.localStorage;
    const saved = source.getItem(LOCALE_STORAGE_KEY);
    return isLocale(saved) ? saved : undefined;
  } catch {
    return undefined;
  }
}

export function saveLocale(locale: Locale, storage?: WritableStorage): boolean {
  try {
    (storage ?? window.localStorage).setItem(LOCALE_STORAGE_KEY, locale);
    return true;
  } catch {
    // Blocked storage / private mode: the choice still applies for this session.
    return false;
  }
}

/** Saved preference, then `navigator.language`, otherwise English. */
export function resolveLocale(
  saved: Locale | undefined,
  navigatorLanguage: string | undefined | null,
): Locale {
  return saved ?? localeFromNavigatorLanguage(navigatorLanguage);
}

export function detectLocale(): Locale {
  const language = typeof navigator === "undefined" ? undefined : navigator.language;
  return resolveLocale(readSavedLocale(), language);
}

export function applyHtmlLang(locale: Locale, root: { lang: string } = document.documentElement): void {
  root.lang = HTML_LANG[locale];
}
