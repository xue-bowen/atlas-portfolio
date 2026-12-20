import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "./ledger";
import {
  holdingActivityAmountUsd,
  holdingActivityEvents,
  isPurchaseActivity,
  optionSettlementAddsShares,
} from "./holdingActivity";

const accountId = "anonymous";

const ledger: LedgerEvent[] = [
  { id: "deposit", occurredAt: "2026-01-01", accountId, type: "CNY_DEPOSIT", amountCny: 10_000 },
  { id: "buy-voo", occurredAt: "2026-01-02", accountId, type: "BUY", symbol: "VOO", quantity: 2, priceUsd: 100, feeUsd: 1 },
  { id: "buy-googl", occurredAt: "2026-01-03", accountId, type: "BUY", symbol: "GOOGL", quantity: 1, priceUsd: 180, feeUsd: 0 },
  { id: "cashback", occurredAt: "2026-01-04", accountId, type: "IN_KIND_CONTRIBUTION", source: "CASHBACK_REWARD", symbol: "voo", quantity: 0.1, priceUsd: 101, currency: "USD" },
  { id: "div", occurredAt: "2026-01-05", accountId, type: "DIVIDEND", symbol: "VOO", grossAmountUsd: 4, withholdingTaxUsd: 0 },
  { id: "sell", occurredAt: "2026-01-06", accountId, type: "SELL", symbol: "VOO", quantity: 0.5, priceUsd: 110, feeUsd: 1 },
  { id: "split", occurredAt: "2026-01-07", accountId, type: "STOCK_SPLIT", symbol: "VOO", newShares: 2, oldShares: 1 },
  {
    id: "exercise-call",
    occurredAt: "2026-01-08",
    accountId,
    type: "OPTION_EXERCISE",
    underlying: "VOO",
    expiry: "2026-01-16",
    strike: 90,
    right: "CALL",
    multiplier: 100,
    contracts: 1,
    feeUsd: 0.5,
  },
  {
    id: "assign-call",
    occurredAt: "2026-01-09",
    accountId,
    type: "OPTION_ASSIGNMENT",
    underlying: "VOO",
    expiry: "2026-01-16",
    strike: 120,
    right: "CALL",
    multiplier: 100,
    contracts: 1,
    feeUsd: 0.5,
  },
  {
    id: "trade",
    occurredAt: "2026-01-10",
    accountId,
    type: "OPTION_TRADE",
    action: "BUY_TO_OPEN",
    underlying: "VOO",
    expiry: "2026-02-20",
    strike: 100,
    right: "PUT",
    multiplier: 100,
    contracts: 1,
    premiumUsd: 2,
    feeUsd: 0.5,
  },
];

describe("holding activity", () => {
  it("keeps share-changing VOO events and ignores dividends, cash, and option trades", () => {
    expect(holdingActivityEvents(ledger, "voo").map((event) => event.id)).toEqual([
      "buy-voo",
      "cashback",
      "sell",
      "split",
      "exercise-call",
      "assign-call",
    ]);
  });

  it("limits Purchases to buys, cashback, and share-adding settlements", () => {
    expect(holdingActivityEvents(ledger, "VOO", "PURCHASES").map((event) => event.id)).toEqual([
      "buy-voo",
      "cashback",
      "exercise-call",
    ]);
    expect(isPurchaseActivity(ledger[8] as Extract<LedgerEvent, { type: "OPTION_ASSIGNMENT" }>)).toBe(false);
  });

  it("treats long calls and short puts as share purchases", () => {
    expect(optionSettlementAddsShares({
      id: "c", occurredAt: "2026-01-08", accountId, type: "OPTION_EXERCISE",
      underlying: "VOO", expiry: "2026-01-16", strike: 90, right: "CALL", multiplier: 100, contracts: 1, feeUsd: 0,
    })).toBe(true);
    expect(optionSettlementAddsShares({
      id: "p", occurredAt: "2026-01-08", accountId, type: "OPTION_ASSIGNMENT",
      underlying: "VOO", expiry: "2026-01-16", strike: 90, right: "PUT", multiplier: 100, contracts: 1, feeUsd: 0,
    })).toBe(true);
    expect(optionSettlementAddsShares({
      id: "x", occurredAt: "2026-01-08", accountId, type: "OPTION_EXERCISE",
      underlying: "VOO", expiry: "2026-01-16", strike: 90, right: "PUT", multiplier: 100, contracts: 1, feeUsd: 0,
    })).toBe(false);
  });

  it("computes cash or acquisition amounts without changing the source events", () => {
    const before = structuredClone(ledger);
    const buy = ledger[1];
    const sell = ledger[5];
    const cashback = ledger[3];
    const split = ledger[6];
    const exercise = ledger[7];
    if (buy.type !== "BUY" || sell.type !== "SELL" || cashback.type !== "IN_KIND_CONTRIBUTION" || split.type !== "STOCK_SPLIT" || exercise.type !== "OPTION_EXERCISE") {
      throw new Error("fixture types");
    }
    expect(holdingActivityAmountUsd(buy)).toBe(201);
    expect(holdingActivityAmountUsd(sell)).toBe(54);
    expect(holdingActivityAmountUsd(cashback)).toBeCloseTo(10.1);
    expect(holdingActivityAmountUsd(split)).toBeNull();
    expect(holdingActivityAmountUsd(exercise)).toBe(9000.5);
    expect(ledger).toEqual(before);
  });
});
