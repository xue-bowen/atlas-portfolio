import type { I18n } from "../../i18n/i18nContext";
import { errorMessageRef } from "../../domain/options/optionErrors";
import { optionContractRef } from "../../domain/options/describeOptionEvent";
import type { OptionContract } from "../../domain/options/optionContract";
import type { ResolvedOptionMark } from "../../domain/options/optionMarks";
import type { OptionPositionValuation } from "../../domain/options/calculateOptionsValuation";

export function contractText(i18n: I18n, contract: OptionContract): string {
  return i18n.tRef(optionContractRef(contract));
}

/** Translated text for an option rule error; other errors keep their message. */
export function errorText(i18n: I18n, error: unknown, fallback: string): string {
  const ref = errorMessageRef(error);
  if (ref) return i18n.tRef(ref);
  return error instanceof Error ? error.message : fallback;
}

export function markSourceText(i18n: I18n, mark: ResolvedOptionMark): string {
  const base = i18n.t(`options.markSource.${mark.source}`, { date: mark.markDate ?? "" });
  return mark.raisedToIntrinsic ? `${base} · ${i18n.t("options.markSource.raised")}` : base;
}

export function coverageText(i18n: I18n, position: OptionPositionValuation): string | undefined {
  if (!position.coverage) return undefined;
  return i18n.t(`options.coverage.${position.coverage}`, {
    covered: position.coveredContracts ?? 0,
    total: position.contracts,
  });
}

export function signedUsd(i18n: I18n, value: number): string {
  const text = i18n.fmt.money(Math.abs(value), "USD");
  return value < -1e-9 ? `−${text}` : value > 1e-9 ? `+${text}` : text;
}
