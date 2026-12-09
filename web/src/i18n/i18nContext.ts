import { createContext, type ReactNode } from "react";
import { formattersFor, type Formatters } from "./format";
import { DEFAULT_LOCALE, type Locale } from "./locales";
import type { MessageKey } from "./messages";
import {
  translate,
  translateNodes,
  translateRef,
  type MessageParams,
  type MessageRef,
} from "./translate";

export interface I18n {
  locale: Locale;
  setLocale(next: Locale): void;
  t(key: MessageKey, params?: MessageParams): string;
  /** For language-neutral `{key, params}` references returned by domain/data code. */
  tRef(ref: MessageRef): string;
  /** For sentences that contain an element such as a link: `{link}` is replaced by `nodes.link`. */
  tNodes(key: MessageKey, nodes: Readonly<Record<string, ReactNode>>): ReactNode[];
  fmt: Formatters;
}

export function createI18n(locale: Locale, setLocale: (next: Locale) => void = () => {}): I18n {
  return {
    locale,
    setLocale,
    t: (key, params) => translate(locale, key, params),
    tRef: (ref) => translateRef(locale, ref),
    tNodes: (key, nodes) => translateNodes(locale, key, nodes),
    fmt: formattersFor(locale),
  };
}

/** Without a provider (tests, isolated components) the UI is English. */
export const I18nContext = createContext<I18n>(createI18n(DEFAULT_LOCALE));
