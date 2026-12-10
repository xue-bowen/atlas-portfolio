import type { OptionContractFields, OptionRight } from "../ledger";
import { isCalendarDate } from "../marketData";
import { OptionLedgerError } from "./optionErrors";

export const DEFAULT_OPTION_MULTIPLIER = 100;
/** OCC symbols carry the strike in thousandths in 8 digits. */
const MAX_STRIKE = 99_999.999;
const MAX_MULTIPLIER = 10_000;

export type OptionContract = OptionContractFields;

/** Upper-cases the underlying and fills the default multiplier; does not validate. */
export function normalizeOptionContract(
  fields: Omit<OptionContractFields, "multiplier"> & { multiplier?: number },
): OptionContract {
  return {
    underlying: fields.underlying.trim().toUpperCase(),
    expiry: fields.expiry,
    strike: fields.strike,
    right: fields.right,
    multiplier: fields.multiplier ?? DEFAULT_OPTION_MULTIPLIER,
  };
}

export function pickOptionContract(fields: OptionContractFields): OptionContract {
  return {
    underlying: fields.underlying,
    expiry: fields.expiry,
    strike: fields.strike,
    right: fields.right,
    multiplier: fields.multiplier,
  };
}

function strikeThousandths(strike: number): number {
  return Math.round(strike * 1000);
}

/** Stable identity: two events refer to the same position iff their keys match. */
export function optionContractKey(contract: OptionContract): string {
  return [
    contract.underlying.trim().toUpperCase(),
    contract.expiry,
    contract.right,
    strikeThousandths(contract.strike),
    contract.multiplier,
  ].join("|");
}

/** OCC root: the underlying without punctuation (BRK-B → BRKB), at most 6 characters. */
export function occRoot(underlying: string): string {
  return underlying.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

/** e.g. `AAPL261218C00200000`. Derived for display and import; never the stored identity. */
export function occSymbol(contract: OptionContract): string {
  const [year, month, day] = contract.expiry.split("-");
  return (
    occRoot(contract.underlying) +
    year.slice(2) +
    month +
    day +
    (contract.right === "CALL" ? "C" : "P") +
    String(strikeThousandths(contract.strike)).padStart(8, "0")
  );
}

export interface ParsedOccSymbol {
  root: string;
  expiry: string;
  right: OptionRight;
  strike: number;
}

/** Parses `ROOT YYMMDD C|P 8-digit strike`, with optional spaces padding the root. */
export function parseOccSymbol(value: string): ParsedOccSymbol | undefined {
  const match = /^([A-Z][A-Z0-9]{0,5})\s*(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/.exec(
    value.trim().toUpperCase(),
  );
  if (!match) return undefined;
  const [, root, yy, mm, dd, right, strike] = match;
  const expiry = `20${yy}-${mm}-${dd}`;
  const strikeValue = Number(strike) / 1000;
  if (!isCalendarDate(expiry) || strikeValue <= 0) return undefined;
  return { root, expiry, right: right === "C" ? "CALL" : "PUT", strike: strikeValue };
}

export function isOptionRight(value: unknown): value is OptionRight {
  return value === "CALL" || value === "PUT";
}

export function isValidStrike(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= MAX_STRIKE &&
    Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6
  );
}

export function isValidMultiplier(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= MAX_MULTIPLIER;
}

export function isValidContractCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function isValidUnderlying(value: unknown): value is string {
  return typeof value === "string" && /^[A-Z][A-Z0-9.-]{0,19}$/.test(value.trim().toUpperCase());
}

/** Throws an OptionLedgerError naming the first invalid field. */
export function assertValidOptionContract(contract: OptionContract): void {
  if (!isValidUnderlying(contract.underlying)) {
    throw new OptionLedgerError("options.errors.invalidUnderlying");
  }
  if (!isCalendarDate(contract.expiry)) throw new OptionLedgerError("options.errors.invalidExpiry");
  if (!isValidStrike(contract.strike)) throw new OptionLedgerError("options.errors.invalidStrike");
  if (!isOptionRight(contract.right)) throw new OptionLedgerError("options.errors.invalidRight");
  if (!isValidMultiplier(contract.multiplier)) {
    throw new OptionLedgerError("options.errors.invalidMultiplier");
  }
}

export function sharesPerContract(contract: OptionContract): number {
  return contract.multiplier;
}

/** Intrinsic value per share at an underlying price. */
export function intrinsicValuePerShare(contract: OptionContract, underlyingPrice: number): number {
  return contract.right === "CALL"
    ? Math.max(underlyingPrice - contract.strike, 0)
    : Math.max(contract.strike - underlyingPrice, 0);
}

function utcDay(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

/** Calendar days from `from` to `to` (negative when `to` is earlier). */
export function calendarDaysBetween(from: string, to: string): number {
  return Math.round(utcDay(to) - utcDay(from));
}

export function addCalendarDays(date: string, days: number): string {
  return new Date((utcDay(date) + days) * 86_400_000).toISOString().slice(0, 10);
}

/** Money rounding that removes floating-point noise (1e-6 USD). */
export function roundUsd(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
