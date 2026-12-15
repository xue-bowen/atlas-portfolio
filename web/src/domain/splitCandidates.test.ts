import { describe, expect, it } from "vitest";
import { calculateBalances } from "./calculateBalances";
import { addStockSplitEvent } from "./addStockSplitEvent";
import { removeLedgerEvent } from "./removeLedgerEvent";
import type { LedgerEvent, StockSplit } from "./ledger";
import { contract, exercise, trade, usdFunding, buy } from "./options/testLedger";
import { parsePortfolioBackup, serializePortfolioBackup } from "../data/ledgerStorage";
import beforeEntry from "../../../docs/examples/anonymous-split-before-entry.json";
import {
  applyAutoSplitEvents,
  detectMissingSplits,
  integerSplitRatio,
  isCleanSplitRatio,
  splitInstantIsPure,
  type AsTradedClose,
  type DetectMissingSplitsOptions,
  type ReportedSplit,
  type SplitInstantValues,
} from "./splitCandidates";

const TODAY = "2026-12-15";
const ACCOUNT = "anonymous";

function detect(
  ledger: readonly LedgerEvent[],
  reported: readonly ReportedSplit[],
  extras: Partial<DetectMissingSplitsOptions> = {},
) {
  return detectMissingSplits(ledger, reported, { today: TODAY, accountId: ACCOUNT, ...extras });
}

function holding(date: string, symbol: string, quantity: number, priceUsd: number): LedgerEvent[] {
  const cost = quantity * priceUsd;
  return [
    { id: `${symbol}-cny`, occurredAt: date, accountId: ACCOUNT, type: "CNY_DEPOSIT", amountCny: cost * 7 },
    { id: `${symbol}-fx`, occurredAt: date, accountId: ACCOUNT, type: "FX_TO_USD", amountCny: cost * 7, amountUsd: cost },
    { id: `${symbol}-buy`, occurredAt: date, accountId: ACCOUNT, type: "BUY", symbol, quantity, priceUsd, feeUsd: 0 },
  ];
}

function row(symbol: string, date: string, numerator: number, denominator: number, rawRatio = `${numerator}:${denominator}`): ReportedSplit {
  return { symbol, date, numerator, denominator, rawRatio };
}

function close(symbol: string, date: string, closeUsd: number): AsTradedClose {
  return { symbol, date, closeUsd };
}

describe("clean split ratios", () => {
  it.each([
    [10, 1], [1, 8], [1, 10], [3, 2], [5, 4], [5, 2], [100, 1], [1, 100], [200, 100], [4, 1], [7, 1], [20, 1],
  ])("accepts %s:%s", (numerator, denominator) => {
    expect(isCleanSplitRatio(numerator, denominator)).toBe(true);
  });

  it.each([
    [1281, 1000], [104, 100], [1998, 1000], [1253, 1000], [101, 1], [1, 101], [11, 2], [26, 25], [1, 1], [10.5, 1],
  ])("rejects %s:%s", (numerator, denominator) => {
    expect(isCleanSplitRatio(numerator, denominator)).toBe(false);
  });

  it("reduces whole numbers, including values Yahoo sends as 10.0", () => {
    expect(integerSplitRatio(10, 1)).toEqual({ newShares: 10, oldShares: 1 });
    expect(integerSplitRatio(10.0, 1.0)).toEqual({ newShares: 10, oldShares: 1 });
    expect(integerSplitRatio(10.0000001, 1)).toEqual({ newShares: 10, oldShares: 1 });
    expect(integerSplitRatio(104, 100)).toEqual({ newShares: 26, oldShares: 25 });
    expect(integerSplitRatio(1998, 1000)).toEqual({ newShares: 999, oldShares: 500 });
    expect(integerSplitRatio(1281, 1000)).toEqual({ newShares: 1281, oldShares: 1000 });
    expect(integerSplitRatio(10.0001, 1)).toBeUndefined();
    expect(integerSplitRatio(0, 1)).toBeUndefined();
    expect(integerSplitRatio(-2, 1)).toBeUndefined();
  });

  it("stores a clean multiple in lowest terms", () => {
    const ledger = holding("2024-06-01", "ANON", 4, 50);
    const result = detect(ledger, [row("ANON", "2024-06-10", 200, 100, "200:100")], {
      closes: [close("ANON", "2024-06-01", 50)],
    });
    expect(result.auto.map((item) => item.event)).toEqual([expect.objectContaining({ newShares: 2, oldShares: 1 })]);
    expect(result.needsConfirmation).toEqual([]);
  });
});

describe("split detection safety checks", () => {
  const nvda = () => holding("2024-06-01", "NVDA", 2, 1200);
  const nvdaClose = [close("NVDA", "2024-06-01", 1208.88)];

  it("does not mutate the ledger and returns the same auto events on a second pass", () => {
    const ledger = nvda();
    const snapshot = structuredClone(ledger);
    const reported = [row("NVDA", "2024-06-10", 10, 1, "10:1")];
    const first = detect(ledger, reported, { closes: nvdaClose });
    const second = detect(ledger, reported, { closes: nvdaClose });
    expect(ledger).toEqual(snapshot);
    expect(second.auto).toEqual(first.auto);
    expect(first.auto).toHaveLength(1);
  });

  it("skips splits before the first record, after today, with no shares, or when the buy is on the split date", () => {
    const late = holding("2024-07-01", "NVDA", 1, 120);
    expect(detect(late, [row("NVDA", "2024-06-10", 10, 1)]).skipped).toContainEqual(
      expect.objectContaining({ date: "2024-06-10", reason: "beforeFirstRecord" }),
    );
    const future = detect(nvda(), [row("NVDA", "2026-12-16", 2, 1)], { closes: nvdaClose });
    expect(future.auto).toEqual([]);
    expect(future.skipped).toContainEqual(expect.objectContaining({ reason: "afterToday" }));

    const sold = [
      ...holding("2024-06-01", "AMC", 10, 5),
      { id: "sold", occurredAt: "2024-06-02", accountId: ACCOUNT, type: "SELL", symbol: "AMC", quantity: 10, priceUsd: 5, feeUsd: 0 },
    ] satisfies LedgerEvent[];
    expect(detect(sold, [row("AMC", "2024-06-10", 1, 10)]).skipped).toContainEqual(
      expect.objectContaining({ reason: "noPosition" }),
    );
    expect(detect(holding("2024-06-10", "NVDA", 1, 120), [row("NVDA", "2024-06-10", 10, 1)]).skipped).toContainEqual(
      expect.objectContaining({ reason: "noPosition" }),
    );
  });

  it("finds a split that was skipped until an earlier buy is added", () => {
    const late = holding("2024-07-01", "NVDA", 1, 120);
    const reported = [row("NVDA", "2024-06-10", 10, 1, "10:1")];
    expect(detect(late, reported).auto).toEqual([]);
    const early: LedgerEvent[] = [
      { id: "early-cny", occurredAt: "2024-06-01", accountId: ACCOUNT, type: "CNY_DEPOSIT", amountCny: 16800 },
      { id: "early-fx", occurredAt: "2024-06-01", accountId: ACCOUNT, type: "FX_TO_USD", amountCny: 16800, amountUsd: 2400 },
      { id: "early-buy", occurredAt: "2024-06-01", accountId: ACCOUNT, type: "BUY", symbol: "NVDA", quantity: 2, priceUsd: 1200, feeUsd: 0 },
    ];
    const found = detect([...early, ...late], reported, { closes: [close("NVDA", "2024-06-01", 1200)] });
    expect(found.auto).toHaveLength(1);
    const applied = applyAutoSplitEvents([...early, ...late], found.auto.map((item) => item.event));
    expect(calculateBalances(applied).positions[0].quantity).toBe(21);
  });

  it("treats a same-day split as already recorded, including a 100:10 entry of a 10:1 split", () => {
    const manual: StockSplit = {
      id: "typed-by-hand", occurredAt: "2024-06-10", accountId: ACCOUNT, type: "STOCK_SPLIT",
      symbol: "NVDA", newShares: 100, oldShares: 10, note: "typed",
    };
    const ledger = addStockSplitEvent(nvda(), manual);
    const result = detect(ledger, [row("NVDA", "2024-06-10", 10, 1, "10:1")], { closes: nvdaClose });
    expect(result.auto).toEqual([]);
    expect(result.needsConfirmation).toEqual([]);
    expect(result.skipped).toContainEqual(expect.objectContaining({ reason: "alreadyRecorded", date: "2024-06-10" }));
  });

  it("does not auto-apply a different ratio on a date that already has a split", () => {
    const manual: StockSplit = {
      id: "typed-by-hand", occurredAt: "2024-06-10", accountId: ACCOUNT, type: "STOCK_SPLIT",
      symbol: "NVDA", newShares: 4, oldShares: 1,
    };
    const ledger = addStockSplitEvent(nvda(), manual);
    const result = detect(ledger, [row("NVDA", "2024-06-10", 10, 1, "10:1")], { closes: nvdaClose });
    expect(result.auto).toEqual([]);
    expect(result.needsConfirmation).toContainEqual(expect.objectContaining({ reason: "ratioConflict", newShares: 10, oldShares: 1 }));
  });

  it("treats the same ratio within five days as recorded and a different ratio as a conflict", () => {
    const buyLedger = holding("2024-06-01", "ANON", 4, 50);
    const withinFive: StockSplit = {
      id: "nearby", occurredAt: "2024-06-15", accountId: ACCOUNT, type: "STOCK_SPLIT", symbol: "ANON", newShares: 2, oldShares: 1,
    };
    const same = detect(addStockSplitEvent(buyLedger, withinFive), [row("ANON", "2024-06-10", 2, 1)], {
      closes: [close("ANON", "2024-06-01", 50)],
    });
    expect(same.auto).toEqual([]);
    expect(same.skipped).toContainEqual(expect.objectContaining({ reason: "nearbyRecorded" }));

    const sixDays: StockSplit = { ...withinFive, id: "six-days", occurredAt: "2024-06-16" };
    const apart = detect(addStockSplitEvent(buyLedger, sixDays), [row("ANON", "2024-06-10", 2, 1)], {
      closes: [close("ANON", "2024-06-01", 50)],
    });
    expect(apart.auto).toHaveLength(1);
    expect(calculateBalances(applyAutoSplitEvents(addStockSplitEvent(buyLedger, sixDays), apart.auto.map((item) => item.event))).positions[0].quantity).toBe(16);

    const other: StockSplit = { ...withinFive, newShares: 4 };
    const conflict = detect(addStockSplitEvent(buyLedger, other), [row("ANON", "2024-06-10", 2, 1)], {
      closes: [close("ANON", "2024-06-01", 50)],
    });
    expect(conflict.auto).toEqual([]);
    expect(conflict.needsConfirmation).toContainEqual(expect.objectContaining({ reason: "ratioConflict" }));
  });

  it("auto-applies two Yahoo splits a few days apart instead of treating the second as a hand entry", () => {
    const ledger = holding("2024-01-02", "ANON", 8, 50);
    const result = detect(ledger, [row("ANON", "2024-02-01", 2, 1), row("ANON", "2024-02-04", 2, 1)], {
      closes: [close("ANON", "2024-01-02", 50)],
    });
    expect(result.auto.map((item) => item.event.occurredAt)).toEqual(["2024-02-01", "2024-02-04"]);
    expect(calculateBalances(applyAutoSplitEvents(ledger, result.auto.map((item) => item.event))).positions[0].quantity).toBe(32);
  });

  it("asks for confirmation of unclean ratios while a position is open and skips them otherwise", () => {
    const ledger = holding("2024-01-02", "GOOGL", 10, 100);
    const held = detect(ledger, [row("GOOGL", "2024-06-03", 1998, 1000, "1998:1000")], {
      closes: [close("GOOGL", "2024-01-02", 100)],
    });
    expect(held.auto).toEqual([]);
    expect(held.needsConfirmation).toEqual([expect.objectContaining({
      reason: "suspiciousRatio", rawRatio: "1998:1000", newShares: 999, oldShares: 500,
    })]);
    const flat = [
      ...ledger,
      { id: "flat", occurredAt: "2024-02-01", accountId: ACCOUNT, type: "SELL", symbol: "GOOGL", quantity: 10, priceUsd: 100, feeUsd: 0 },
    ] satisfies LedgerEvent[];
    expect(detect(flat, [row("GOOGL", "2024-06-03", 1998, 1000, "1998:1000")]).skipped).toContainEqual(
      expect.objectContaining({ reason: "noPosition" }),
    );
  });

  it("refuses a trial that would make a later sale oversell", () => {
    const ledger = [
      ...holding("2024-06-01", "AMC", 10, 10),
      { id: "sale", occurredAt: "2024-06-20", accountId: ACCOUNT, type: "SELL", symbol: "AMC", quantity: 6, priceUsd: 10, feeUsd: 0 },
    ] satisfies LedgerEvent[];
    const result = detect(ledger, [row("AMC", "2024-06-10", 1, 10, "1:10")], { closes: [close("AMC", "2024-06-01", 10)] });
    expect(result.auto).toEqual([]);
    expect(result.needsConfirmation).toContainEqual(expect.objectContaining({
      reason: "trialRejected", errorKey: "errors.ledger.insufficientPosition",
    }));
  });

  it("blocks auto-apply when a pre-split trade matches the adjusted price or the close is missing", () => {
    const adjusted = detect(holding("2024-06-01", "NVDA", 2, 121), [row("NVDA", "2024-06-10", 10, 1)], {
      closes: [close("NVDA", "2024-06-01", 1208.88)],
    });
    expect(adjusted.auto).toEqual([]);
    expect(adjusted.needsConfirmation).toContainEqual(expect.objectContaining({ reason: "adjustedPriceBasis" }));

    const ordinary = detect(holding("2024-06-01", "NVDA", 2, 1200), [row("NVDA", "2024-06-10", 10, 1)], {
      closes: [close("NVDA", "2024-06-01", 1208.88)],
    });
    expect(ordinary.auto).toHaveLength(1);

    const missing = detect(holding("2024-06-01", "NVDA", 2, 1200), [row("NVDA", "2024-06-10", 10, 1)]);
    expect(missing.auto).toEqual([]);
    expect(missing.needsConfirmation).toContainEqual(expect.objectContaining({ reason: "missingClose" }));
  });

  it("blocks a split-day trade that is still at the pre-split price and accepts one at the new price", () => {
    const events = (splitDayPrice: number): LedgerEvent[] => [
      { id: "cny", occurredAt: "2024-06-07", accountId: ACCOUNT, type: "CNY_DEPOSIT", amountCny: 28000 },
      { id: "fx", occurredAt: "2024-06-07", accountId: ACCOUNT, type: "FX_TO_USD", amountCny: 28000, amountUsd: 4000 },
      { id: "buy", occurredAt: "2024-06-07", accountId: ACCOUNT, type: "BUY", symbol: "NVDA", quantity: 1, priceUsd: 1200, feeUsd: 0 },
      { id: "same-day", occurredAt: "2024-06-10", accountId: ACCOUNT, type: "BUY", symbol: "NVDA", quantity: 1, priceUsd: splitDayPrice, feeUsd: 0 },
    ];
    const closes = [close("NVDA", "2024-06-07", 1208), close("NVDA", "2024-06-10", 121)];
    const oldPrice = detect(events(1200), [row("NVDA", "2024-06-10", 10, 1)], { closes });
    expect(oldPrice.auto).toEqual([]);
    expect(oldPrice.needsConfirmation).toContainEqual(expect.objectContaining({ reason: "splitDayOldPrice" }));
    expect(detect(events(121), [row("NVDA", "2024-06-10", 10, 1)], { closes }).auto).toHaveLength(1);
  });

  it("accepts a 3:2 split at the as-traded price and rejects one entered on the adjusted price", () => {
    const reported = [row("ANON", "2024-06-10", 3, 2, "3:2")];
    const asTraded = detect(holding("2024-06-01", "ANON", 10, 150), reported, { closes: [close("ANON", "2024-06-01", 150)] });
    expect(asTraded.auto[0].event).toMatchObject({ newShares: 3, oldShares: 2 });
    expect(asTraded.auto[0].after.quantity).toBeCloseTo(15);
    const adjusted = detect(holding("2024-06-01", "ANON", 10, 100), reported, { closes: [close("ANON", "2024-06-01", 150)] });
    expect(adjusted.auto).toEqual([]);
    expect(adjusted.needsConfirmation).toContainEqual(expect.objectContaining({ reason: "adjustedPriceBasis" }));
  });

  it("keeps an in-kind lot inside the window without requiring a trade close", () => {
    const ledger: LedgerEvent[] = [{
      id: "reward", occurredAt: "2024-06-01", accountId: ACCOUNT, type: "IN_KIND_CONTRIBUTION",
      source: "CASHBACK_REWARD", symbol: "ANON", quantity: 4, priceUsd: 10, currency: "USD",
    }];
    const result = detect(ledger, [row("ANON", "2024-06-10", 2, 1)]);
    expect(result.auto).toHaveLength(1);
    expect(result.auto[0].after.quantity).toBe(8);
    expect(result.auto[0].after.costUsd).toBeCloseTo(result.auto[0].before.costUsd);
  });

  it("preserves the ledger's symbol spelling in the event and uppercases only the id", () => {
    const result = detect(holding("2024-06-01", "Nvda", 1, 100), [row("nvda", "2024-06-10", 10, 1)], {
      closes: [close("NVDA", "2024-06-01", 100)],
    });
    expect(result.auto[0].event.symbol).toBe("Nvda");
    expect(result.auto[0].event.id).toBe("auto-split-NVDA-2024-06-10");
  });

  it("discards a symbol whose report is malformed and still detects a clean symbol beside it", () => {
    const ledger = [...holding("2024-06-01", "NVDA", 2, 100), ...holding("2023-08-01", "AMC", 10, 5).map((event) => (
      event.type === "CNY_DEPOSIT" || event.type === "FX_TO_USD" || event.type === "BUY" ? { ...event, id: `amc-${event.id}` } : event
    ))];
    const result = detect(ledger, [
      row("NVDA", "2024-06-10", 10, 1),
      { symbol: "NVDA", date: "2024-06-10", numerator: 2, denominator: 1 },
      { symbol: "NVDA", date: "not-a-date", numerator: 2, denominator: 1 },
      row("AMC", "2023-08-24", 1, 10, "1:10"),
    ], { closes: [close("AMC", "2023-08-01", 5), close("NVDA", "2024-06-01", 100)] });
    expect(result.rejectedSymbols).toEqual([{ symbol: "NVDA", reason: "invalidReportedSplit" }]);
    expect(result.auto.map((item) => item.event.symbol)).toEqual(["AMC"]);
    expect(result.needsConfirmation).toEqual([]);
  });

  it("does not auto-apply an ignored date, including a suspicious ratio", () => {
    const clean = detect(nvda(), [row("NVDA", "2024-06-10", 10, 1)], {
      closes: nvdaClose, ignored: [{ symbol: "nvda", date: "2024-06-10" }],
    });
    expect(clean.auto).toEqual([]);
    expect(clean.skipped).toContainEqual(expect.objectContaining({ reason: "ignored" }));
    const suspicious = detect(holding("2021-07-01", "GE", 8, 100), [row("GE", "2023-01-04", 1281, 1000, "1281:1000")], {
      closes: [close("GE", "2021-07-01", 100)], ignored: [{ symbol: "GE", date: "2023-01-04" }],
    });
    expect(suspicious.needsConfirmation).toEqual([]);
    expect(suspicious.skipped).toContainEqual(expect.objectContaining({ reason: "ignored", rawRatio: "1281:1000" }));
  });

  it("requires a check date and an account id", () => {
    expect(() => detectMissingSplits([], [], { today: "2026-02-30", accountId: ACCOUNT })).toThrow(/date/);
    expect(() => detectMissingSplits([], [], { today: TODAY, accountId: " " })).toThrow(/account id/);
  });
});

describe("open options", () => {
  const call = contract("XYZ", "2026-12-18", 100, "CALL");

  it("notices a split while contracts are open and applies one after exercise", () => {
    const opened = [
      ...usdFunding("2026-11-01", 10_300),
      trade("2026-11-02", "BUY_TO_OPEN", call, 1, 2.5, 0.65),
    ];
    const beforeTrade = detect(opened, [row("XYZ", "2026-10-01", 2, 1)], { accountId: "anon" });
    expect(beforeTrade.auto).toEqual([]);
    expect(beforeTrade.notices).toEqual([]);
    expect(beforeTrade.skipped).toContainEqual(expect.objectContaining({ reason: "beforeFirstRecord" }));

    const noticed = detect(opened, [row("XYZ", "2026-11-10", 2, 1)], { accountId: "anon" });
    expect(noticed.auto).toEqual([]);
    expect(noticed.needsConfirmation).toEqual([]);
    expect(noticed.notices).toEqual([expect.objectContaining({
      reason: "openOptions", symbol: "XYZ", date: "2026-11-10", newShares: 2, oldShares: 1,
    })]);

    const covered = [
      ...usdFunding("2026-11-01", 5_000),
      buy("2026-11-01", "XYZ", 100, 40),
      trade("2026-11-02", "SELL_TO_OPEN", contract("XYZ", "2026-12-18", 52, "CALL"), 1, 1),
    ];
    const withShares = detect(covered, [row("XYZ", "2026-11-10", 2, 1)], { accountId: "anon" });
    expect(withShares.auto).toEqual([]);
    expect(withShares.notices).toEqual([expect.objectContaining({ reason: "openOptions" })]);

    const exercised = [...opened, exercise("2026-12-18", call, 1)];
    const later = detect(exercised, [row("XYZ", "2026-12-19", 2, 1)], { accountId: "anon", today: "2026-12-31" });
    expect(later.notices).toEqual([]);
    expect(later.auto).toHaveLength(1);
    const applied = applyAutoSplitEvents(exercised, later.auto.map((item) => item.event));
    expect(calculateBalances(applied).positions[0]).toMatchObject({ symbol: "XYZ", quantity: 200 });
    expect(calculateBalances(applied).positions[0].costUsd).toBeCloseTo(calculateBalances(exercised).positions[0].costUsd);
  });
});

describe("known split fixtures", () => {
  it("applies NVDA 10:1 on 2024-06-10 to the anonymous pre-entry ledger", () => {
    const parsed = parsePortfolioBackup(JSON.stringify(beforeEntry));
    expect(parsed.ledger.some((event) => event.type === "STOCK_SPLIT")).toBe(false);
    const original = structuredClone(parsed.ledger);
    const before = calculateBalances(parsed.ledger);
    const reported = [
      row("NVDA", "2000-06-27", 2, 1, "2:1"),
      row("NVDA", "2001-09-12", 2, 1, "2:1"),
      row("NVDA", "2006-04-07", 2, 1, "2:1"),
      row("NVDA", "2007-09-11", 3, 2, "3:2"),
      row("NVDA", "2021-07-20", 4, 1, "4:1"),
      row("NVDA", "2024-06-10", 10, 1, "10:1"),
    ];
    const result = detect(parsed.ledger, reported, {
      accountId: "anonymous-split-release",
      closes: [close("NVDA", "2024-06-07", 1208.88)],
    });
    expect(result.needsConfirmation).toEqual([]);
    expect(result.notices).toEqual([]);
    expect(result.auto).toHaveLength(1);
    const event = result.auto[0].event;
    expect(event).toEqual({
      id: "auto-split-NVDA-2024-06-10",
      occurredAt: "2024-06-10",
      accountId: "anonymous-split-release",
      type: "STOCK_SPLIT",
      symbol: "NVDA",
      newShares: 10,
      oldShares: 1,
      note: "Auto-applied from Yahoo Finance split data on 2026-12-15.",
    });
    expect(result.auto[0].before.quantity).toBe(2);
    expect(result.auto[0].after.quantity).toBe(20);
    expect(result.auto[0].after.costUsd).toBeCloseTo(result.auto[0].before.costUsd);
    expect(result.auto[0].after.usdCash).toBeCloseTo(result.auto[0].before.usdCash);
    expect(result.auto[0].after.realizedPnlUsd).toBeCloseTo(result.auto[0].before.realizedPnlUsd);
    expect(result.skipped.filter((item) => item.date !== "2024-06-10").every((item) => item.reason === "beforeFirstRecord")).toBe(true);

    const applied = applyAutoSplitEvents(parsed.ledger, [event]);
    expect(parsed.ledger).toEqual(original);
    const after = calculateBalances(applied);
    expect(after.positions).toEqual([{ symbol: "NVDA", quantity: 19, costUsd: expect.closeTo(2281.9, 2) }]);
    expect(after.positions[0].costUsd / after.positions[0].quantity).toBeCloseTo(120.1);
    expect(after.realizedPnlUsd).toBeCloseTo(8.9);
    expect(after.usdCash).toBeCloseTo(7727);
    expect(after.cnyCash).toBeCloseTo(30000);
    expect(after.totalFeesUsd).toBeCloseTo(3);
    expect(after.usdCash).toBeCloseTo(before.usdCash);
    expect(after.totalFeesUsd).toBeCloseTo(before.totalFeesUsd);
    expect(after.realizedPnlUsd).not.toBeCloseTo(before.realizedPnlUsd);

    const again = detect(applied, reported, {
      accountId: "anonymous-split-release",
      closes: [close("NVDA", "2024-06-07", 1208.88)],
    });
    expect(again.auto).toEqual([]);
    expect(again.skipped).toContainEqual(expect.objectContaining({ date: "2024-06-10", reason: "alreadyRecorded" }));
    expect(() => applyAutoSplitEvents(applied, [event])).toThrow(/one split/);

    const text = serializePortfolioBackup(applied, parsed.securityProfiles);
    const saved = JSON.parse(text) as { schemaVersion: number; ledger: LedgerEvent[] };
    expect(saved.schemaVersion).toBe(3);
    const roundTrip = parsePortfolioBackup(text);
    expect(roundTrip.ledger).toEqual(applied);
    const stored = roundTrip.ledger.find((item) => item.type === "STOCK_SPLIT");
    expect(stored && Object.keys(stored).sort()).toEqual([
      "accountId", "id", "newShares", "note", "occurredAt", "oldShares", "symbol", "type",
    ]);

    const removed = removeLedgerEvent(applied, event.id);
    expect(removed.some((item) => item.type === "STOCK_SPLIT")).toBe(false);
    expect(calculateBalances(removed).positions[0].quantity).toBe(1);
    const restored = detect(removed, reported, {
      accountId: "anonymous-split-release",
      closes: [close("NVDA", "2024-06-07", 1208.88)],
    });
    expect(restored.auto).toHaveLength(1);
    const suppressed = detect(removed, reported, {
      accountId: "anonymous-split-release",
      closes: [close("NVDA", "2024-06-07", 1208.88)],
      ignored: [{ symbol: "NVDA", date: "2024-06-10" }],
    });
    expect(suppressed.auto).toEqual([]);
    expect(suppressed.skipped).toContainEqual(expect.objectContaining({ reason: "ignored" }));

    const liquidated = applied.map((item) => item.id === "split-release-sale" ? { ...item, quantity: 20 } : item);
    expect(() => removeLedgerEvent(liquidated, event.id)).toThrow(/insufficient position/);
  });

  it("applies the AMC 1:10 reverse split and keeps the fractional shares", () => {
    const ledger = holding("2023-08-01", "AMC", 15, 8);
    const result = detect(ledger, [row("AMC", "2023-08-24", 1, 10, "1:10")], {
      closes: [close("AMC", "2023-08-01", 8)],
    });
    expect(result.auto).toHaveLength(1);
    expect(result.auto[0].fractionalShares).toBe(true);
    expect(result.auto[0].event).toMatchObject({
      id: "auto-split-AMC-2023-08-24", newShares: 1, oldShares: 10, occurredAt: "2023-08-24",
    });
    expect(result.auto[0].after.quantity).toBeCloseTo(1.5);
    expect(result.auto[0].after.costUsd).toBeCloseTo(120);
    const applied = applyAutoSplitEvents(ledger, result.auto.map((item) => item.event));
    expect(calculateBalances(applied).positions[0].quantity).toBeCloseTo(1.5);
    expect(calculateBalances(applied).usdCash).toBeCloseTo(calculateBalances(ledger).usdCash);
    expect(applied.filter((event) => event.type !== "STOCK_SPLIT")).toEqual(ledger);
  });

  it("applies the GE 1:8 reverse split and holds the spin-off ratios for confirmation", () => {
    const ledger = holding("2021-07-01", "GE", 80, 100);
    const result = detect(ledger, [
      row("GE", "2019-02-26", 104, 100, "104:100"),
      row("GE", "2021-08-02", 1, 8, "1:8"),
      row("GE", "2023-01-04", 1281, 1000, "1281:1000"),
      row("GE", "2024-04-02", 1253, 1000, "1253:1000"),
    ], { closes: [close("GE", "2021-07-01", 100)] });
    expect(result.auto.map((item) => item.event)).toEqual([expect.objectContaining({
      id: "auto-split-GE-2021-08-02", symbol: "GE", occurredAt: "2021-08-02", newShares: 1, oldShares: 8,
    })]);
    expect(result.auto[0].after.quantity).toBeCloseTo(10);
    expect(result.auto[0].fractionalShares).toBe(false);
    expect(result.needsConfirmation).toEqual([
      expect.objectContaining({ date: "2023-01-04", rawRatio: "1281:1000", newShares: 1281, oldShares: 1000, reason: "suspiciousRatio" }),
      expect.objectContaining({ date: "2024-04-02", rawRatio: "1253:1000", newShares: 1253, oldShares: 1000, reason: "suspiciousRatio" }),
    ]);
    expect(result.skipped).toContainEqual(expect.objectContaining({ date: "2019-02-26", rawRatio: "104:100", reason: "beforeFirstRecord" }));
  });

  it("round-trips an auto split inside a schema v4 options backup without extra event fields", () => {
    const call = contract("XYZ", "2026-12-18", 100, "CALL");
    const ledger = [
      ...usdFunding("2026-11-01", 10_300),
      trade("2026-11-02", "BUY_TO_OPEN", call, 1, 2.5, 0.65),
      exercise("2026-12-18", call, 1),
    ];
    const detected = detect(ledger, [row("XYZ", "2026-12-19", 2, 1)], { accountId: "anon", today: "2026-12-31" });
    const applied = applyAutoSplitEvents(ledger, detected.auto.map((item) => item.event));
    const text = serializePortfolioBackup(applied, []);
    expect(JSON.parse(text).schemaVersion).toBe(4);
    expect(parsePortfolioBackup(text).ledger).toEqual(applied);
    const stored = parsePortfolioBackup(text).ledger.find((event) => event.type === "STOCK_SPLIT");
    expect(stored && Object.keys(stored).sort()).toEqual([
      "accountId", "id", "newShares", "note", "occurredAt", "oldShares", "symbol", "type",
    ]);
  });
});

describe("split instant invariant", () => {
  const base: SplitInstantValues = {
    cnyCash: 30_000, hkdCash: 0, usdCash: 7598, totalFeesUsd: 2, realizedPnlUsd: 0, costUsd: 2402,
  };

  it("accepts an unchanged instant and rejects a cash, fee, realized, or cost change", () => {
    expect(splitInstantIsPure(base, { ...base, usdCash: base.usdCash + 1e-8 })).toBe(true);
    expect(splitInstantIsPure(base, { ...base, usdCash: base.usdCash + 1e-4 })).toBe(false);
    expect(splitInstantIsPure(base, { ...base, totalFeesUsd: base.totalFeesUsd + 1 })).toBe(false);
    expect(splitInstantIsPure(base, { ...base, realizedPnlUsd: 8.9 })).toBe(false);
    expect(splitInstantIsPure(base, { ...base, costUsd: base.costUsd + 1 })).toBe(false);
    expect(splitInstantIsPure(base, { ...base, cnyCash: 0 })).toBe(false);
    expect(splitInstantIsPure(base, { ...base, hkdCash: 1 })).toBe(false);
  });
});
