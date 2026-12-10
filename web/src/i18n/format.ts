import { INTL_LOCALE, type Locale } from "./locales";

export type FormatCurrency = "CNY" | "HKD" | "USD";

/**
 * Currency symbols are fixed per currency, whatever the UI language is, so
 * `¥`, `$` and `HK$` always mean CNY, USD and HKD. Currency codes stay in labels.
 */
const SYMBOL_LOCALE: Record<FormatCurrency, string> = {
  USD: "en-US",
  CNY: "zh-CN",
  HKD: "en-HK",
};

export const CURRENCY_SYMBOL: Record<FormatCurrency, string> = {
  USD: "$",
  CNY: "¥",
  HKD: "HK$",
};

export interface Formatters {
  /** `$1,234.50`, `¥1,234.50`, `HK$1,234.50` — same in both languages. */
  money(value: number, currency: FormatCurrency): string;
  /** Chart axes: `¥1.2万` / `¥1.2亿` in Chinese, `¥1.2M` / `$12.3K` in English. */
  compactMoney(value: number, currency: FormatCurrency): string;
  number(value: number, options?: Intl.NumberFormatOptions): string;
  /** `12.34%` for a ratio of `0.1234`. */
  percent(ratio: number): string;
  /** 4–6 fraction digits, e.g. `7.2345`. */
  fxRate(rate: number): string;
  /** Timestamp in the UI language (list dates stay ISO `YYYY-MM-DD` and do not use this). */
  dateTime(isoTimestamp: string): string;
}

const cache = new Map<Locale, Formatters>();

export function createFormatters(locale: Locale): Formatters {
  const intlLocale = INTL_LOCALE[locale];
  const money = Object.fromEntries(
    (Object.keys(SYMBOL_LOCALE) as FormatCurrency[]).map((currency) => [
      currency,
      new Intl.NumberFormat(SYMBOL_LOCALE[currency], { style: "currency", currency }),
    ]),
  ) as Record<FormatCurrency, Intl.NumberFormat>;
  const compact = Object.fromEntries(
    (Object.keys(SYMBOL_LOCALE) as FormatCurrency[]).map((currency) => [
      currency,
      new Intl.NumberFormat(intlLocale, {
        style: "currency",
        currency,
        currencyDisplay: "narrowSymbol",
        notation: "compact",
        maximumFractionDigits: 1,
      }),
    ]),
  ) as Record<FormatCurrency, Intl.NumberFormat>;
  const percent = new Intl.NumberFormat("en-US", {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const fxRate = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 6,
  });
  const dateTime = new Intl.DateTimeFormat(intlLocale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return {
    money: (value, currency) => money[currency].format(value),
    compactMoney: (value, currency) =>
      compact[currency]
        .formatToParts(value)
        .map((part) => (part.type === "currency" ? CURRENCY_SYMBOL[currency] : part.value))
        .join(""),
    number: (value, options) => new Intl.NumberFormat(intlLocale, options).format(value),
    percent: (ratio) => percent.format(ratio),
    fxRate: (rate) => fxRate.format(rate),
    dateTime: (isoTimestamp) => {
      const date = new Date(isoTimestamp);
      return Number.isFinite(date.getTime()) ? dateTime.format(date) : isoTimestamp;
    },
  };
}

/** One formatter set per language, created on first use. */
export function formattersFor(locale: Locale): Formatters {
  let formatters = cache.get(locale);
  if (!formatters) {
    formatters = createFormatters(locale);
    cache.set(locale, formatters);
  }
  return formatters;
}
