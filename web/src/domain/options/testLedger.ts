import type {
  LedgerEvent,
  OptionAssignment,
  OptionContractFields,
  OptionExercise,
  OptionExpiration,
  OptionTrade,
  OptionTradeAction,
} from "../ledger";

/** Anonymous test data helpers. */
let sequence = 0;
const nextId = (prefix: string) => `${prefix}-${(sequence += 1)}`;

export function contract(
  underlying: string,
  expiry: string,
  strike: number,
  right: "CALL" | "PUT",
): OptionContractFields {
  return { underlying, expiry, strike, right, multiplier: 100 };
}

export function usdFunding(date: string, amountUsd: number): LedgerEvent[] {
  return [
    { id: nextId("dep"), occurredAt: date, accountId: "anon", type: "CNY_DEPOSIT", amountCny: amountUsd * 7 },
    { id: nextId("fx"), occurredAt: date, accountId: "anon", type: "FX_TO_USD", amountCny: amountUsd * 7, amountUsd },
  ];
}

export function buy(date: string, symbol: string, quantity: number, priceUsd: number, feeUsd = 0): LedgerEvent {
  return { id: nextId("buy"), occurredAt: date, accountId: "anon", type: "BUY", symbol, quantity, priceUsd, feeUsd };
}

export function sell(date: string, symbol: string, quantity: number, priceUsd: number, feeUsd = 0): LedgerEvent {
  return { id: nextId("sell"), occurredAt: date, accountId: "anon", type: "SELL", symbol, quantity, priceUsd, feeUsd };
}

export function trade(
  date: string,
  action: OptionTradeAction,
  fields: OptionContractFields,
  contracts: number,
  premiumUsd: number,
  feeUsd = 0,
): OptionTrade {
  return { id: nextId("opt"), occurredAt: date, accountId: "anon", type: "OPTION_TRADE", action, ...fields, contracts, premiumUsd, feeUsd };
}

export function expire(date: string, fields: OptionContractFields, contracts: number): OptionExpiration {
  return { id: nextId("exp"), occurredAt: date, accountId: "anon", type: "OPTION_EXPIRATION", ...fields, contracts };
}

export function exercise(date: string, fields: OptionContractFields, contracts: number, feeUsd = 0): OptionExercise {
  return { id: nextId("ex"), occurredAt: date, accountId: "anon", type: "OPTION_EXERCISE", ...fields, contracts, feeUsd };
}

export function assign(date: string, fields: OptionContractFields, contracts: number, feeUsd = 0): OptionAssignment {
  return { id: nextId("as"), occurredAt: date, accountId: "anon", type: "OPTION_ASSIGNMENT", ...fields, contracts, feeUsd };
}
