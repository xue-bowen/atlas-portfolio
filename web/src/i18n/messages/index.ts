import type { Locale } from "../locales";
import { en, type Messages } from "./en";
import { zhHans } from "./zh-Hans";

export type { Messages };

export const dictionaries: Record<Locale, Messages> = {
  en,
  "zh-Hans": zhHans,
};

type Leaves<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string
    ? `${Prefix}${K}`
    : Leaves<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** Every dotted key path to a string in the English dictionary, e.g. `"nav.dashboard"`. */
export type MessageKey = Leaves<Messages>;
