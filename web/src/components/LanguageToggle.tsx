import { LOCALES, LOCALE_NATIVE_NAME } from "../i18n/locales";
import { useI18n } from "../i18n/useI18n";

interface LanguageToggleProps {
  className?: string;
}

/** 中文 | English. Each button is named in its own language and tagged with that language. */
export function LanguageToggle({ className }: LanguageToggleProps) {
  const { locale, setLocale, t } = useI18n();
  return (
    <div
      className={["language-toggle", className].filter(Boolean).join(" ")}
      role="group"
      aria-label={t("language.heading")}
    >
      {[...LOCALES].reverse().map((option) => (
        <button
          key={option}
          type="button"
          lang={option}
          aria-pressed={option === locale}
          onClick={() => setLocale(option)}
        >
          {LOCALE_NATIVE_NAME[option]}
        </button>
      ))}
    </div>
  );
}
