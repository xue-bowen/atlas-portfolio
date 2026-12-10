import type { LedgerEvent } from "../ledger";
import { isCalendarDate } from "../marketData";
import {
  intrinsicValuePerShare,
  optionContractKey,
  pickOptionContract,
  type OptionContract,
} from "./optionContract";

/** R1 stores manual marks only; later releases add imported and fetched sources. */
export type OptionMarkSource = "MANUAL";

/** A user-entered price per share for one contract on one date. */
export interface OptionMark {
  /** `optionContractKey` of the contract. */
  contractKey: string;
  date: string; // YYYY-MM-DD
  markUsd: number; // per share
  source: OptionMarkSource;
  note?: string;
}

/** How a mark was obtained, shown next to every option value. */
export type ResolvedMarkSource =
  /** Entered by you. */
  | "MANUAL"
  /** Premium of your latest trade in this contract. */
  | "FILL"
  /** Intrinsic value from the underlying close (no time value). */
  | "INTRINSIC"
  /** No price: the option, and so the total, cannot be valued. */
  | "MISSING";

export interface ResolvedOptionMark {
  source: ResolvedMarkSource;
  markUsd?: number;
  /** Date of the mark or fill used. */
  markDate?: string;
  /** Fill or manual mark was below intrinsic value and was raised to it. */
  raisedToIntrinsic: boolean;
  /** Valuation date is after expiry: the contract still needs an expiration, exercise or assignment. */
  expiredUnresolved: boolean;
}

export function isOptionMark(value: unknown): value is OptionMark {
  if (typeof value !== "object" || value === null) return false;
  const mark = value as Record<string, unknown>;
  return (
    typeof mark.contractKey === "string" &&
    mark.contractKey.split("|").length === 5 &&
    typeof mark.date === "string" &&
    isCalendarDate(mark.date) &&
    typeof mark.markUsd === "number" &&
    Number.isFinite(mark.markUsd) &&
    mark.markUsd >= 0 &&
    mark.source === "MANUAL" &&
    (mark.note === undefined || typeof mark.note === "string")
  );
}

export function optionMarkId(mark: Pick<OptionMark, "contractKey" | "date" | "source">): string {
  return `${mark.contractKey}@${mark.date}:${mark.source}`;
}

export interface LatestFill {
  date: string;
  premiumUsd: number;
}

/** Latest trade premium per contract key on or before `date` (same date: the later entry). */
export function latestFillsByContract(
  events: readonly LedgerEvent[],
  date: string,
): Map<string, LatestFill> {
  const fills = new Map<string, LatestFill>();
  for (const event of events) {
    if (event.type !== "OPTION_TRADE" || event.occurredAt > date) continue;
    const key = optionContractKey(pickOptionContract(event));
    const previous = fills.get(key);
    if (!previous || event.occurredAt >= previous.date) {
      fills.set(key, { date: event.occurredAt, premiumUsd: event.premiumUsd });
    }
  }
  return fills;
}

export interface MarkResolutionInput {
  contract: OptionContract;
  date: string;
  /** Manual marks for any contracts; only this contract's, dated on or before `date`, are used. */
  marks: readonly OptionMark[];
  latestFill?: LatestFill;
  underlyingPrice?: number;
}

/**
 * Mark ladder (R1):
 * 1. after expiry: intrinsic value at the underlying close (the likely settlement);
 * 2. the newer of your latest manual mark and your latest trade premium
 *    (on the same date the manual mark wins), raised to intrinsic value when below it;
 * 3. intrinsic value;
 * 4. missing — never valued at zero.
 */
export function resolveOptionMark({
  contract,
  date,
  marks,
  latestFill,
  underlyingPrice,
}: MarkResolutionInput): ResolvedOptionMark {
  const intrinsic =
    underlyingPrice !== undefined && Number.isFinite(underlyingPrice) && underlyingPrice > 0
      ? intrinsicValuePerShare(contract, underlyingPrice)
      : undefined;
  const expiredUnresolved = date > contract.expiry;

  if (expiredUnresolved) {
    return intrinsic === undefined
      ? { source: "MISSING", raisedToIntrinsic: false, expiredUnresolved }
      : { source: "INTRINSIC", markUsd: intrinsic, raisedToIntrinsic: false, expiredUnresolved };
  }

  const key = optionContractKey(contract);
  let manual: OptionMark | undefined;
  for (const mark of marks) {
    if (mark.contractKey !== key || mark.date > date) continue;
    if (!manual || mark.date > manual.date) manual = mark;
  }
  const fill = latestFill && latestFill.date <= date ? latestFill : undefined;
  const chosen =
    manual && (!fill || manual.date >= fill.date)
      ? { source: "MANUAL" as const, markUsd: manual.markUsd, markDate: manual.date }
      : fill
        ? { source: "FILL" as const, markUsd: fill.premiumUsd, markDate: fill.date }
        : undefined;

  if (chosen) {
    const raised = intrinsic !== undefined && chosen.markUsd < intrinsic - 1e-9;
    return {
      ...chosen,
      markUsd: raised ? intrinsic : chosen.markUsd,
      raisedToIntrinsic: raised,
      expiredUnresolved,
    };
  }
  return intrinsic === undefined
    ? { source: "MISSING", raisedToIntrinsic: false, expiredUnresolved }
    : { source: "INTRINSIC", markUsd: intrinsic, raisedToIntrinsic: false, expiredUnresolved };
}

/** Marks belonging to contracts that appear in the ledger, in a stable order (for backups). */
export function marksForLedger(events: readonly LedgerEvent[], marks: readonly OptionMark[]): OptionMark[] {
  const keys = new Set(
    events.flatMap((event) =>
      "underlying" in event ? [optionContractKey(pickOptionContract(event))] : [],
    ),
  );
  return marks
    .filter((mark) => keys.has(mark.contractKey))
    .sort((a, b) => a.contractKey.localeCompare(b.contractKey) || a.date.localeCompare(b.date));
}

