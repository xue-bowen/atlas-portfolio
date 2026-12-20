// web/src/domain/ledger.ts

export type Currency = "CNY" | "HKD" | "USD";

export type LedgerEventType =
  | "CNY_DEPOSIT"
  | "CNY_WITHDRAWAL"
  | "USD_DEPOSIT"
  | "USD_WITHDRAWAL"
  | "FX_TO_USD"
  | "FX_TO_CNY"
  | "BUY"
  | "SELL"
  | "STOCK_SPLIT"
  | "IN_KIND_CONTRIBUTION"
  | "DIVIDEND"
  | "INTEREST"
  | "FEE"
  | OptionEventType;

export type OptionEventType =
  | "OPTION_TRADE"
  | "OPTION_EXPIRATION"
  | "OPTION_EXERCISE"
  | "OPTION_ASSIGNMENT";

interface BaseLedgerEvent {
  id: string;
  occurredAt: string; // YYYY-MM-DD
  accountId: string;
  note?: string;
}

// 金额始终填正数；资金方向由事件类型决定。
export interface CnyDeposit extends BaseLedgerEvent {
  type: "CNY_DEPOSIT";
  amountCny: number;
}

export interface CnyWithdrawal extends BaseLedgerEvent {
  type: "CNY_WITHDRAWAL";
  amountCny: number;
}

export interface UsdDeposit extends BaseLedgerEvent {
  type: "USD_DEPOSIT";
  amountUsd: number;
}

export interface UsdWithdrawal extends BaseLedgerEvent {
  type: "USD_WITHDRAWAL";
  amountUsd: number;
}

export interface FxToUsd extends BaseLedgerEvent {
  type: "FX_TO_USD";
  amountCny: number;
  amountUsd: number;
}

export interface FxToCny extends BaseLedgerEvent {
  type: "FX_TO_CNY";
  amountUsd: number;
  amountCny: number;
}

export interface SecurityTrade extends BaseLedgerEvent {
  type: "BUY" | "SELL";
  symbol: string;
  quantity: number;
  priceUsd: number;
  feeUsd: number;
}

export interface InKindContribution extends BaseLedgerEvent {
  type: "IN_KIND_CONTRIBUTION";
  source: "CASHBACK_REWARD";
  symbol: string;
  quantity: number;
  priceUsd: number;
  currency: "USD";
}

export interface StockSplit extends BaseLedgerEvent {
  type: "STOCK_SPLIT";
  symbol: string;
  newShares: number;
  oldShares: number;
}

export interface Dividend extends BaseLedgerEvent {
  type: "DIVIDEND";
  symbol: string;
  grossAmountUsd: number;
  withholdingTaxUsd: number;
}

export type Interest = BaseLedgerEvent & {
  type: "INTEREST";
} & (
    | {
        currency: Currency;
        amount: number;
      }
    | {
        currency?: never;
        amountUsd: number;
      }
  );

export interface Fee extends BaseLedgerEvent {
  type: "FEE";
  amountUsd: number;
  category: "COMMISSION" | "ADR_FEE" | "OTHER";
}

export type OptionRight = "CALL" | "PUT";

/**
 * A US-listed equity/ETF option series, USD, physically settled.
 * `multiplier` is always stored (100 for standard contracts) so a later
 * default can never reinterpret saved events.
 */
export interface OptionContractFields {
  underlying: string;
  expiry: string; // YYYY-MM-DD, last trading day
  strike: number; // USD per share
  right: OptionRight;
  multiplier: number;
}

export type OptionTradeAction =
  | "BUY_TO_OPEN"
  | "SELL_TO_OPEN"
  | "BUY_TO_CLOSE"
  | "SELL_TO_CLOSE";

export interface OptionTrade extends BaseLedgerEvent, OptionContractFields {
  type: "OPTION_TRADE";
  action: OptionTradeAction;
  contracts: number; // positive whole number
  premiumUsd: number; // per share, as quoted
  feeUsd: number; // total for the order
}

/** Contracts expired worthless: no cash moves. */
export interface OptionExpiration extends BaseLedgerEvent, OptionContractFields {
  type: "OPTION_EXPIRATION";
  contracts: number;
}

/** Long contracts exercised by you: shares change hands at the strike. */
export interface OptionExercise extends BaseLedgerEvent, OptionContractFields {
  type: "OPTION_EXERCISE";
  contracts: number;
  feeUsd: number;
}

/** Short contracts assigned to you: shares change hands at the strike. */
export interface OptionAssignment extends BaseLedgerEvent, OptionContractFields {
  type: "OPTION_ASSIGNMENT";
  contracts: number;
  feeUsd: number;
}

export type OptionLedgerEvent =
  | OptionTrade
  | OptionExpiration
  | OptionExercise
  | OptionAssignment;

export type LedgerEvent =
  | CnyDeposit
  | CnyWithdrawal
  | UsdDeposit
  | UsdWithdrawal
  | FxToUsd
  | FxToCny
  | SecurityTrade
  | StockSplit
  | InKindContribution
  | Dividend
  | Interest
  | Fee
  | OptionLedgerEvent;

const OPTION_EVENT_TYPES: ReadonlySet<string> = new Set<OptionEventType>([
  "OPTION_TRADE",
  "OPTION_EXPIRATION",
  "OPTION_EXERCISE",
  "OPTION_ASSIGNMENT",
]);

export function isOptionEvent(event: LedgerEvent): event is OptionLedgerEvent {
  return OPTION_EVENT_TYPES.has(event.type);
}

export function isOptionEventType(type: unknown): type is OptionEventType {
  return typeof type === "string" && OPTION_EVENT_TYPES.has(type);
}

export function isUsdCashFlowEvent(
  event: LedgerEvent,
): event is UsdDeposit | UsdWithdrawal {
  return event.type === "USD_DEPOSIT" || event.type === "USD_WITHDRAWAL";
}

export function isUsdCashFlowEventType(
  type: unknown,
): type is "USD_DEPOSIT" | "USD_WITHDRAWAL" {
  return type === "USD_DEPOSIT" || type === "USD_WITHDRAWAL";
}
