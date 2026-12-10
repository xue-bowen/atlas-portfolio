import { describe, expect, it } from "vitest";
import { calculateBalances } from "../calculateBalances";
import { calculateUsdCashHistory } from "../calculateUsdCashHistory";
import { buildLedgerEdit, getLedgerEditFields, ledgerEditValues, replaceLedgerEvent } from "../editLedgerEvent";
import type { LedgerEvent } from "../ledger";
import { translateRef } from "../../i18n/translate";
import { describeOptionEventRef } from "./describeOptionEvent";
import { assign, buy, contract, exercise, expire, trade, usdFunding } from "./testLedger";

const PUT = contract("XYZ", "2026-12-18", 50, "PUT");
const CALL = contract("AAPL", "2026-12-18", 200, "CALL");

describe("option event descriptions", () => {
  it("describes trades and settlements in English and Chinese (认购/认沽)", () => {
    const sto = trade("2026-11-02", "SELL_TO_OPEN", PUT, 1, 1.2, 0.65);
    expect(translateRef("en", describeOptionEventRef(sto))).toBe("Sell to open 1 × XYZ 2026-12-18 50 Put @ $1.20");
    expect(translateRef("zh-Hans", describeOptionEventRef(sto))).toBe("卖出开仓 1 张 XYZ 2026-12-18 50 认沽 @ $1.20");
    const bto = trade("2026-11-02", "BUY_TO_OPEN", CALL, 2, 3);
    expect(translateRef("zh-Hans", describeOptionEventRef(bto))).toBe("买入开仓 2 张 AAPL 2026-12-18 200 认购 @ $3.00");
    expect(translateRef("en", describeOptionEventRef(expire("2026-12-18", CALL, 2)))).toBe(
      "Expired worthless: 2 × AAPL 2026-12-18 200 Call",
    );
    expect(translateRef("en", describeOptionEventRef(assign("2026-12-18", PUT, 1)))).toBe(
      "Assigned 1 × XYZ 2026-12-18 50 Put: bought 100 XYZ at $50.00",
    );
    expect(translateRef("zh-Hans", describeOptionEventRef(exercise("2026-12-18", CALL, 1)))).toBe(
      "行权 1 张 AAPL 2026-12-18 200 认购：以 $200.00 买入 100 股 AAPL",
    );
    expect(translateRef("en", describeOptionEventRef(trade("2026-11-02", "BUY_TO_OPEN", { ...CALL, multiplier: 10, strike: 12.5 }, 1, 1)))).toBe(
      "Buy to open 1 × AAPL 2026-12-18 12.5 Call ×10 @ $1.00",
    );
  });
});

describe("USD cash history with options", () => {
  it("lists premiums and strike payments and matches the ledger balance", () => {
    const events: LedgerEvent[] = [
      ...usdFunding("2026-11-01", 10_000),
      buy("2026-11-01", "AAPL", 100, 50),
      trade("2026-11-02", "SELL_TO_OPEN", PUT, 1, 1.2, 0.65),
      trade("2026-11-03", "BUY_TO_OPEN", CALL, 1, 3, 0.65),
      expire("2026-12-18", CALL, 1),
      assign("2026-12-18", PUT, 1, 1),
    ];
    const history = calculateUsdCashHistory(events);
    const options = history.filter((row) => row.eventType.startsWith("OPTION_"));
    expect(options.map((row) => [row.eventType, row.inflowUsd, row.outflowUsd])).toEqual([
      ["OPTION_TRADE", 119.35, 0],
      ["OPTION_TRADE", 0, 300.65],
      ["OPTION_ASSIGNMENT", 0, 5_001],
    ]);
    expect(options[0].descriptionRef?.key).toBe("options.describe.trade");
    expect(options[0].description).toBe("Sell to open 1 × XYZ 2026-12-18 50 Put @ $1.20");
    expect(history.at(-1)!.balanceUsd).toBeCloseTo(calculateBalances(events).usdCash, 6);
  });
});

describe("editing option events", () => {
  const ledger: LedgerEvent[] = [
    ...usdFunding("2026-11-01", 10_000),
    trade("2026-11-02", "BUY_TO_OPEN", CALL, 2, 3, 1),
    trade("2026-11-05", "SELL_TO_CLOSE", CALL, 1, 4, 1),
  ];

  it("edits contracts, premium and fee but keeps the contract identity", () => {
    expect(getLedgerEditFields(ledger[2]).map((field) => [field.key, field.labelKey])).toEqual([
      ["contracts", "options.edit.contracts"],
      ["premiumUsd", "options.edit.premium"],
      ["feeUsd", "options.edit.fee"],
    ]);
    expect(getLedgerEditFields(expire("2026-12-18", CALL, 1)).map((field) => field.key)).toEqual(["contracts"]);
    expect(getLedgerEditFields(assign("2026-12-18", PUT, 1)).map((field) => field.key)).toEqual(["contracts", "feeUsd"]);
    const edited = buildLedgerEdit(ledger[2], { ...ledgerEditValues(ledger[2]), premiumUsd: "2.5", strike: "999", underlying: "MSFT" });
    expect(edited).toMatchObject({ premiumUsd: 2.5, strike: 200, underlying: "AAPL" });
    const result = calculateBalances(replaceLedgerEvent(ledger, edited));
    expect(result.optionPositions[0].openAmountUsd).toBeCloseTo(501 / 2, 6);
  });

  it("re-validates later events: reducing the opening trade below a later close fails", () => {
    const edited = buildLedgerEdit(ledger[2], { ...ledgerEditValues(ledger[2]), contracts: "1" });
    expect(() => replaceLedgerEvent(ledger, { ...edited, contracts: 0.5 } as LedgerEvent)).toThrow();
    expect(() => replaceLedgerEvent([...ledger, trade("2026-11-06", "SELL_TO_CLOSE", CALL, 1, 4)], edited)).toThrow(
      /long contract\(s\) needed/,
    );
  });
});
