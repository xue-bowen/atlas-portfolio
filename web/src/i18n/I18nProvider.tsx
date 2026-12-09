import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { I18nContext, createI18n } from "./i18nContext";
import {
  LOCALE_STORAGE_KEY,
  applyHtmlLang,
  detectLocale,
  isLocale,
  saveLocale,
  type Locale,
} from "./locales";

interface I18nProviderProps {
  children: ReactNode;
  /** Tests and previews can pin a language; otherwise saved preference, then the browser language. */
  initialLocale?: Locale;
}

export function I18nProvider({ children, initialLocale }: I18nProviderProps) {
  const [locale, setLocaleState] = useState<Locale>(() => initialLocale ?? detectLocale());

  const setLocale = useCallback((next: Locale) => {
    saveLocale(next);
    setLocaleState(next);
  }, []);

  useLayoutEffect(() => {
    applyHtmlLang(locale);
  }, [locale]);

  // Another tab changed the language: follow it.
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === LOCALE_STORAGE_KEY && isLocale(event.newValue)) {
        setLocaleState(event.newValue);
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const value = useMemo(() => createI18n(locale, setLocale), [locale, setLocale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
