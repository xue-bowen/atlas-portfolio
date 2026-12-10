import { describe, expect, it } from "vitest";
import { calculateBalances } from "../calculateBalances";
import { validateLedgerTimeline } from "../validateLedgerTimeline";
import type { LedgerEvent } from "../ledger";
import { OptionLedgerError } from "./optionErrors";
import { assign, buy, contract, exercise, expire, sell, trade, usdFunding } from "./testLedger";

const AAPL_200C = contract("AAPL", "2026-12-18", 200, "CALL");
const XYZ_50P = contract("XYZ", "2026-12-18", 50, "PUT");
const XYZ_52C = contract("XYZ", "2026-12-18", 52, "CALL");
const XYZ_100C = contract("XYZ", "2026-12-18", 100, "CALL");
const XYZ_100P = contract("XYZ", "2026-12-18", 100, "PUT");

function balances(events: LedgerEvent[]) {
  return calculateBalances(validateLedgerTimeline(events));
}

function errorKey(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof OptionLedgerError ? error.ref.key : `plain:${(error as Error).message}`;
  }
  return undefined;
}

describe("option trades: cash, positions and realized P/L", () => {
  it("worked example 1: long call round trip with a partial close and expiry", () => {
    const funding = usdFunding("2026-11-01", 10_000);
    const opened = [...funding, trade("2026-11-02", "BUY_TO_OPEN", AAPL_200C, 2, 3, 1.3)];
    const afterOpen = balances(opened);
    expect(afterOpen.usdCash).toBeCloseTo(10_000 - 601.3, 6);
    expect(afterOpen.optionPositions).toHaveLength(1);
    expect(afterOpen.optionPositions[0]).toMatchObject({ side: "LONG", contracts: 2, openAmountUsd: 601.3, openedOn: "2026-11-02" });
    expect(afterOpen.totalFeesUsd).toBeCloseTo(1.3, 6);
    expect(afterOpen.positions).toEqual([]);

    const partly = [...opened, trade("2026-11-20", "SELL_TO_CLOSE", AAPL_200C, 1, 4.5, 0.65)];
    const afterClose = balances(partly);
    expect(afterClose.usdCash).toBeCloseTo(10_000 - 601.3 + 449.35, 6);
    expect(afterClose.realizedOptionPnlUsd).toBeCloseTo(148.7, 6);
    expect(afterClose.realizedPnlUsd).toBeCloseTo(148.7, 6);
    expect(afterClose.optionPositions[0]).toMatchObject({ contracts: 1, openAmountUsd: 300.65 });

    const expired = balances([...partly, expire("2026-12-18", AAPL_200C, 1)]);
    expect(expired.optionPositions).toEqual([]);
    expect(expired.realizedOptionPnlUsd).toBeCloseTo(148.7 - 300.65, 6);
    expect(expired.usdCash).toBeCloseTo(afterClose.usdCash, 6);
    expect(expired.totalFeesUsd).toBeCloseTo(1.95, 6);
  });

  it("worked example 2: cash-secured put assigned, then the shares are sold", () => {
    const events = [
      ...usdFunding("2026-11-01", 5_000),
      trade("2026-11-02", "SELL_TO_OPEN", XYZ_50P, 1, 1.2, 0.65),
    ];
    const open = balances(events);
    expect(open.usdCash).toBeCloseTo(5_119.35, 6);
    expect(open.optionPositions[0]).toMatchObject({ side: "SHORT", openAmountUsd: 119.35 });

    const assigned = [...events, assign("2026-12-18", XYZ_50P, 1)];
    const afterAssign = balances(assigned);
    expect(afterAssign.usdCash).toBeCloseTo(119.35, 6);
    expect(afterAssign.positions).toEqual([{ symbol: "XYZ", quantity: 100, costUsd: 4_880.65 }]);
    expect(afterAssign.realizedPnlUsd).toBe(0);
    expect(afterAssign.optionPositions).toEqual([]);

    const sold = balances([...assigned, sell("2026-12-21", "XYZ", 100, 52)]);
    expect(sold.realizedPnlUsd).toBeCloseTo(319.35, 6);
    expect(sold.usdCash - 5_000).toBeCloseTo(319.35, 6);
    expect(sold.realizedOptionPnlUsd).toBe(0);
  });

  it("worked example 3: covered call assigned folds the premium into the sale", () => {
    const result = balances([
      ...usdFunding("2026-11-01", 4_800),
      buy("2026-11-01", "XYZ", 100, 48),
      trade("2026-11-02", "SELL_TO_OPEN", XYZ_52C, 1, 1, 0.65),
      assign("2026-12-18", XYZ_52C, 1),
    ]);
    expect(result.positions).toEqual([]);
    expect(result.realizedPnlUsd).toBeCloseTo(499.35, 6);
    expect(result.usdCash).toBeCloseTo(5_299.35, 6);
  });

  it("worked example 4: exercising a long call adds the premium to the share cost", () => {
    const result = balances([
      ...usdFunding("2026-11-01", 10_300),
      trade("2026-11-02", "BUY_TO_OPEN", XYZ_100C, 1, 2.5, 0.65),
      exercise("2026-12-18", XYZ_100C, 1),
    ]);
    expect(result.positions).toEqual([{ symbol: "XYZ", quantity: 100, costUsd: 10_250.65 }]);
    expect(result.usdCash).toBeCloseTo(10_300 - 250.65 - 10_000, 6);
    expect(result.realizedPnlUsd).toBe(0);
  });

  it("worked example 5: exercising a long put sells held shares", () => {
    const result = balances([
      ...usdFunding("2026-11-01", 12_400),
      buy("2026-11-01", "XYZ", 100, 120),
      trade("2026-11-02", "BUY_TO_OPEN", XYZ_100P, 1, 3, 0.65),
      exercise("2026-12-18", XYZ_100P, 1),
    ]);
    expect(result.positions).toEqual([]);
    expect(result.realizedPnlUsd).toBeCloseTo(-2_300.65, 6);
    expect(result.usdCash).toBeCloseTo(12_400 - 12_000 - 300.65 + 10_000, 6);
  });

  it("averages premiums when adding to a position and closes pro rata", () => {
    const result = balances([
      ...usdFunding("2026-11-01", 2_000),
      trade("2026-11-02", "BUY_TO_OPEN", AAPL_200C, 1, 2),
      trade("2026-11-03", "BUY_TO_OPEN", AAPL_200C, 3, 4),
      trade("2026-11-04", "SELL_TO_CLOSE", AAPL_200C, 2, 5),
    ]);
    // Average 3.50/share: closing 2 contracts removes 700 cost against 1,000 proceeds.
    expect(result.realizedOptionPnlUsd).toBeCloseTo(300, 6);
    expect(result.optionPositions[0]).toMatchObject({ contracts: 2, openAmountUsd: 700 });
  });

  it("buy to close realizes the credit minus the cost", () => {
    const result = balances([
      ...usdFunding("2026-11-01", 6_000),
      trade("2026-11-02", "SELL_TO_OPEN", XYZ_50P, 2, 1.5, 1.3),
      trade("2026-11-10", "BUY_TO_CLOSE", XYZ_50P, 2, 0.4, 1.3),
    ]);
    expect(result.realizedOptionPnlUsd).toBeCloseTo(298.7 - 81.3, 6);
    expect(result.optionPositions).toEqual([]);
    expect(result.totalFeesUsd).toBeCloseTo(2.6, 6);
  });

  it("short expiring worthless keeps the whole credit", () => {
    const result = balances([
      ...usdFunding("2026-11-01", 6_000),
      trade("2026-11-02", "SELL_TO_OPEN", XYZ_50P, 1, 1.2, 0.65),
      expire("2026-12-19", XYZ_50P, 1),
    ]);
    expect(result.realizedOptionPnlUsd).toBeCloseTo(119.35, 6);
  });

  it("keeps different strikes, expiries, rights and multipliers apart", () => {
    const nonStandard = { ...AAPL_200C, multiplier: 10 };
    const result = balances([
      ...usdFunding("2026-11-01", 20_000),
      trade("2026-11-02", "BUY_TO_OPEN", AAPL_200C, 1, 1),
      trade("2026-11-02", "BUY_TO_OPEN", { ...AAPL_200C, strike: 205 }, 1, 1),
      trade("2026-11-02", "BUY_TO_OPEN", { ...AAPL_200C, right: "PUT" }, 1, 1),
      trade("2026-11-02", "BUY_TO_OPEN", { ...AAPL_200C, expiry: "2027-01-15" }, 1, 1),
      trade("2026-11-02", "BUY_TO_OPEN", nonStandard, 1, 1),
    ]);
    expect(result.optionPositions).toHaveLength(5);
    expect(result.usdCash).toBeCloseTo(20_000 - 410, 6);
    expect(result.optionPositions.at(-1)!.contract.expiry).toBe("2027-01-15");
  });
});

describe("option validation", () => {
  const funded = usdFunding("2026-11-01", 50_000);

  it("rejects closing more than is open, or the wrong side", () => {
    expect(errorKey(() => balances([...funded, trade("2026-11-02", "SELL_TO_CLOSE", AAPL_200C, 1, 1)]))).toBe(
      "options.errors.exceedsLong",
    );
    expect(
      errorKey(() =>
        balances([
          ...funded,
          trade("2026-11-02", "BUY_TO_OPEN", AAPL_200C, 1, 1),
          trade("2026-11-03", "SELL_TO_CLOSE", AAPL_200C, 2, 1),
        ]),
      ),
    ).toBe("options.errors.exceedsLong");
    expect(
      errorKey(() =>
        balances([
          ...funded,
          trade("2026-11-02", "BUY_TO_OPEN", AAPL_200C, 1, 1),
          trade("2026-11-03", "BUY_TO_CLOSE", AAPL_200C, 1, 1),
        ]),
      ),
    ).toBe("options.errors.exceedsShort");
  });

  it("rejects opening against the opposite side", () => {
    expect(
      errorKey(() =>
        balances([
          ...funded,
          trade("2026-11-02", "BUY_TO_OPEN", AAPL_200C, 1, 1),
          trade("2026-11-03", "SELL_TO_OPEN", AAPL_200C, 1, 1),
        ]),
      ),
    ).toBe("options.errors.openAgainstLong");
    expect(
      errorKey(() =>
        balances([
          ...funded,
          trade("2026-11-02", "SELL_TO_OPEN", AAPL_200C, 1, 1),
          trade("2026-11-03", "BUY_TO_OPEN", AAPL_200C, 1, 1),
        ]),
      ),
    ).toBe("options.errors.openAgainstShort");
  });

  it("rejects trades after expiry and expirations before it", () => {
    expect(errorKey(() => balances([...funded, trade("2026-12-19", "BUY_TO_OPEN", AAPL_200C, 1, 1)]))).toBe(
      "options.errors.tradeAfterExpiry",
    );
    expect(
      errorKey(() =>
        balances([...funded, trade("2026-11-02", "BUY_TO_OPEN", AAPL_200C, 1, 1), expire("2026-12-17", AAPL_200C, 1)]),
      ),
    ).toBe("options.errors.expirationBeforeExpiry");
    // On the expiration date itself a trade is still allowed.
    expect(() => balances([...funded, trade("2026-12-18", "BUY_TO_OPEN", AAPL_200C, 1, 1)])).not.toThrow();
  });

  it("allows exercise early and up to 3 days after expiry", () => {
    const open = [...funded, trade("2026-11-02", "BUY_TO_OPEN", XYZ_100C, 1, 1)];
    expect(() => balances([...open, exercise("2026-11-05", XYZ_100C, 1)])).not.toThrow();
    expect(() => balances([...open, exercise("2026-12-21", XYZ_100C, 1)])).not.toThrow();
    expect(errorKey(() => balances([...open, exercise("2026-12-22", XYZ_100C, 1)]))).toBe(
      "options.errors.settlementAfterExpiry",
    );
  });

  it("exercise needs a long position and assignment a short one", () => {
    const long = [...funded, trade("2026-11-02", "BUY_TO_OPEN", XYZ_100C, 1, 1)];
    expect(errorKey(() => balances([...long, assign("2026-12-18", XYZ_100C, 1)]))).toBe("options.errors.exceedsShort");
    const short = [...funded, trade("2026-11-02", "SELL_TO_OPEN", XYZ_100P, 1, 1)];
    expect(errorKey(() => balances([...short, exercise("2026-12-18", XYZ_100P, 1)]))).toBe("options.errors.exceedsLong");
  });

  it("does not create short stock: put exercise or call assignment needs the shares", () => {
    expect(
      errorKey(() =>
        balances([...funded, trade("2026-11-02", "SELL_TO_OPEN", XYZ_52C, 1, 1), assign("2026-12-18", XYZ_52C, 1)]),
      ),
    ).toBe("options.errors.insufficientShares");
    expect(
      errorKey(() =>
        balances([
          ...funded,
          buy("2026-11-01", "XYZ", 50, 40),
          trade("2026-11-02", "BUY_TO_OPEN", XYZ_100P, 1, 1),
          exercise("2026-12-18", XYZ_100P, 1),
        ]),
      ),
    ).toBe("options.errors.insufficientShares");
  });

  it("needs USD cash for premiums and for buying shares at the strike (no margin)", () => {
    const small = usdFunding("2026-11-01", 1_000);
    expect(errorKey(() => balances([...small, trade("2026-11-02", "BUY_TO_OPEN", AAPL_200C, 5, 3)]))).toMatch(
      /^plain:Insufficient cash in USD after OPTION_TRADE/,
    );
    expect(
      errorKey(() =>
        balances([...small, trade("2026-11-02", "SELL_TO_OPEN", XYZ_50P, 1, 1), assign("2026-12-18", XYZ_50P, 1)]),
      ),
    ).toMatch(/^plain:Insufficient cash in USD after OPTION_ASSIGNMENT/);
  });

  it("validates contract fields and counts", () => {
    expect(errorKey(() => balances([...funded, trade("2026-11-02", "BUY_TO_OPEN", AAPL_200C, 1.5, 1)]))).toBe(
      "options.errors.invalidContracts",
    );
    expect(errorKey(() => balances([...funded, trade("2026-11-02", "BUY_TO_OPEN", { ...AAPL_200C, strike: 0 }, 1, 1)]))).toBe(
      "options.errors.invalidStrike",
    );
    expect(
      errorKey(() => balances([...funded, trade("2026-11-02", "BUY_TO_OPEN", { ...AAPL_200C, strike: 1.2345 }, 1, 1)])),
    ).toBe("options.errors.invalidStrike");
    expect(
      errorKey(() => balances([...funded, trade("2026-11-02", "BUY_TO_OPEN", { ...AAPL_200C, expiry: "2026-02-30" }, 1, 1)])),
    ).toBe("options.errors.invalidExpiry");
    expect(errorKey(() => balances([...funded, trade("2026-11-02", "BUY_TO_OPEN", AAPL_200C, 1, 0)]))).toBe(
      "options.errors.invalidPremium",
    );
    expect(errorKey(() => balances([...funded, trade("2026-11-02", "BUY_TO_OPEN", AAPL_200C, 1, 1, -1)]))).toBe(
      "options.errors.invalidFee",
    );
    expect(
      errorKey(() => balances([...funded, trade("2026-11-02", "BUY_TO_OPEN", { ...AAPL_200C, multiplier: 0 }, 1, 1)])),
    ).toBe("options.errors.invalidMultiplier");
    expect(errorKey(() => balances([...funded, trade("2026-11-02", "SELL_TO_OPEN", AAPL_200C, 1, 0.005, 1)]))).toBe(
      "options.errors.feeExceedsPremium",
    );
  });

  it("rejects a split on an underlying with open contracts", () => {
    expect(
      errorKey(() =>
        balances([
          ...funded,
          buy("2026-11-01", "XYZ", 100, 40),
          trade("2026-11-02", "SELL_TO_OPEN", XYZ_52C, 1, 1),
          { id: "split", occurredAt: "2026-11-10", accountId: "anon", type: "STOCK_SPLIT", symbol: "XYZ", newShares: 2, oldShares: 1 },
        ]),
      ),
    ).toBe("options.errors.splitWithOpenOptions");
  });

  it("orders same-date events by entry: a close entered before its open is rejected", () => {
    const open = trade("2026-11-02", "BUY_TO_OPEN", AAPL_200C, 1, 1);
    const close = trade("2026-11-02", "SELL_TO_CLOSE", AAPL_200C, 1, 2);
    expect(() => balances([...funded, open, close])).not.toThrow();
    expect(errorKey(() => balances([...funded, close, open]))).toBe("options.errors.exceedsLong");
  });

  it("has English messages with the contract and the numbers", () => {
    try {
      balances([...funded, trade("2026-11-02", "SELL_TO_CLOSE", AAPL_200C, 2, 1)]);
    } catch (error) {
      expect((error as Error).message).toBe("AAPL 2026-12-18 200 Call on 2026-11-02: 2 long contract(s) needed, 0 open.");
    }
  });
});

describe("option accounting invariants", () => {
  it("conserves value: cash + remaining cost bases − short credits = funding + realized P/L", () => {
    // Deterministic pseudo-random streams of valid option activity.
    let seed = 7;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    const strikes = [40, 45, 50];
    const seen = new Set<string>();
    for (let run = 0; run < 40; run += 1) {
      const events: LedgerEvent[] = [...usdFunding("2026-01-02", 1_000_000), buy("2026-01-02", "XYZ", 1_000, 45, 1)];
      for (let day = 0; day < 30; day += 1) {
        const date = new Date(Date.UTC(2026, 0, 5 + day)).toISOString().slice(0, 10);
        const fields = contract("XYZ", "2026-06-19", strikes[Math.floor(random() * 3)], random() < 0.5 ? "CALL" : "PUT");
        const open = calculateBalances(events).optionPositions.find(
          (position) => position.contract.strike === fields.strike && position.contract.right === fields.right,
        );
        const premium = Math.round((0.1 + random() * 5) * 100) / 100;
        const fee = Math.round(random() * 200) / 100;
        const n = 1 + Math.floor(random() * 3);
        const roll = random();
        let next: LedgerEvent;
        if (!open || roll < 0.4) {
          const side = open?.side ?? (random() < 0.5 ? "LONG" : "SHORT");
          next = trade(date, side === "LONG" ? "BUY_TO_OPEN" : "SELL_TO_OPEN", fields, n, premium, fee);
        } else if (roll < 0.8) {
          const count = Math.min(n, open.contracts);
          next = trade(date, open.side === "LONG" ? "SELL_TO_CLOSE" : "BUY_TO_CLOSE", fields, count, premium, fee);
        } else {
          const count = Math.min(n, open.contracts);
          next = open.side === "LONG" ? exercise(date, fields, count, fee) : assign(date, fields, count, fee);
        }
        try {
          validateLedgerTimeline([...events, next]);
          events.push(next);
          seen.add(next.type === "OPTION_TRADE" ? next.action : next.type);
        } catch {
          // e.g. a short call assignment without enough shares: skip that draw.
        }
      }
      const result = balances(events);
      const stockCost = result.positions.reduce((total, position) => total + position.costUsd, 0);
      const optionBasis = result.optionPositions.reduce(
        (total, position) => total + (position.side === "LONG" ? position.openAmountUsd : -position.openAmountUsd),
        0,
      );
      expect(result.usdCash + stockCost + optionBasis).toBeCloseTo(1_000_000 + result.realizedPnlUsd, 4);
    }
    expect([...seen].sort()).toEqual([
      "BUY_TO_CLOSE",
      "BUY_TO_OPEN",
      "OPTION_ASSIGNMENT",
      "OPTION_EXERCISE",
      "SELL_TO_CLOSE",
      "SELL_TO_OPEN",
    ]);
  });

  it("a ledger without options has no option fields set", () => {
    const result = balances([...usdFunding("2026-01-02", 1_000), buy("2026-01-03", "ANON", 1, 10)]);
    expect(result.optionPositions).toEqual([]);
    expect(result.realizedOptionPnlUsd).toBe(0);
  });
});
