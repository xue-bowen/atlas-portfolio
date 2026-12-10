import { describe, expect, it } from "vitest";
import { calculateBalances } from "../domain/calculateBalances";
import { validateLedgerTimeline } from "../domain/validateLedgerTimeline";
import { OptionLedgerError } from "../domain/options/optionErrors";
import { parseLedgerCsv } from "./parseLedgerCsv";

const header =
  "id,occurredAt,accountId,type,amountCny,amountUsd,action,occSymbol,underlying,expiry,strike,right,contracts,premiumUsd,feeUsd,multiplier,note";

function csv(...rows: string[]) {
  return [header, ...rows].join("\n");
}

function refKey(run: () => unknown) {
  try {
    run();
  } catch (error) {
    return error instanceof OptionLedgerError ? error.ref : (error as Error).message;
  }
}

describe("CSV import of option events", () => {
  it("accepts an OCC symbol or separate contract fields and defaults the multiplier", () => {
    const events = parseLedgerCsv(
      csv(
        "d,2026-11-01,anon,CNY_DEPOSIT,70000,,,,,,,,,,,,",
        "f,2026-11-01,anon,FX_TO_USD,70000,10000,,,,,,,,,,,",
        "o1,2026-11-02,anon,OPTION_TRADE,,,sell_to_open,XYZ261218P00050000,,,,,1,1.20,0.65,,Fictional",
        "o2,2026-11-03,anon,OPTION_TRADE,,,BUY_TO_OPEN,,aapl,2026-12-18,200,c,2,3.00,1.30,,",
        "o3,2026-12-18,anon,OPTION_ASSIGNMENT,,,,XYZ261218P00050000,XYZ,2026-12-18,50,P,1,,0,100,",
        "o4,2026-12-18,anon,OPTION_EXPIRATION,,,,AAPL261218C00200000,,,,,2,,,,",
      ),
    );
    expect(events[2]).toEqual({
      id: "o1",
      occurredAt: "2026-11-02",
      accountId: "anon",
      type: "OPTION_TRADE",
      action: "SELL_TO_OPEN",
      underlying: "XYZ",
      expiry: "2026-12-18",
      strike: 50,
      right: "PUT",
      contracts: 1,
      premiumUsd: 1.2,
      feeUsd: 0.65,
      multiplier: 100,
      note: "Fictional",
    });
    expect(events[3]).toMatchObject({ underlying: "AAPL", right: "CALL", strike: 200, multiplier: 100 });
    expect(events[5]).not.toHaveProperty("feeUsd");
    const balances = calculateBalances(validateLedgerTimeline(events));
    expect(balances.positions).toEqual([{ symbol: "XYZ", quantity: 100, costUsd: 4_880.65 }]);
    expect(balances.optionPositions).toEqual([]);
  });

  it("rejects bad or conflicting contract identities with row numbers", () => {
    expect(refKey(() => parseLedgerCsv(csv("o,2026-11-02,anon,OPTION_TRADE,,,BUY_TO_OPEN,XYZ26121P00050000,,,,,1,1,0,,")))).toEqual({
      key: "options.csv.invalidOcc",
      params: { row: 2 },
    });
    expect(
      refKey(() => parseLedgerCsv(csv("o,2026-11-02,anon,OPTION_TRADE,,,BUY_TO_OPEN,XYZ261218P00050000,,,55,,1,1,0,,"))),
    ).toEqual({ key: "options.csv.conflict", params: { row: 2 } });
    expect(
      refKey(() => parseLedgerCsv(csv("o,2026-11-02,anon,OPTION_TRADE,,,BUY_TO_OPEN,XYZ261218P00050000,ABC,,,,1,1,0,,"))),
    ).toEqual({ key: "options.csv.conflict", params: { row: 2 } });
    expect(refKey(() => parseLedgerCsv(csv("o,2026-11-02,anon,OPTION_TRADE,,,BUY_TO_OPEN,,XYZ,2026-12-18,,PUT,1,1,0,,")))).toEqual({
      key: "options.csv.missingContract",
      params: { row: 2 },
    });
    expect(refKey(() => parseLedgerCsv(csv("o,2026-11-02,anon,OPTION_TRADE,,,HOLD,XYZ261218P00050000,,,,,1,1,0,,")))).toBe(
      "Invalid Atlas Portfolio backup.",
    );
  });

  it("still parses CSVs without option columns as before", () => {
    const events = parseLedgerCsv(
      "id,occurredAt,accountId,type,amountCny\nd,2026-11-01,anon,CNY_DEPOSIT,100",
    );
    expect(events).toEqual([{ id: "d", occurredAt: "2026-11-01", accountId: "anon", type: "CNY_DEPOSIT", amountCny: 100 }]);
  });
});
