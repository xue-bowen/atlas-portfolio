import { describe, expect, it } from "vitest";
import {
  calendarDaysBetween,
  intrinsicValuePerShare,
  normalizeOptionContract,
  occRoot,
  occSymbol,
  optionContractKey,
  parseOccSymbol,
} from "./optionContract";
import { contract } from "./testLedger";

describe("option contract identity", () => {
  it("builds OCC symbols with the strike in thousandths", () => {
    expect(occSymbol(contract("AAPL", "2026-12-18", 200, "CALL"))).toBe("AAPL261218C00200000");
    expect(occSymbol(contract("SPY", "2027-01-15", 2.5, "PUT"))).toBe("SPY270115P00002500");
    expect(occSymbol(contract("XYZ", "2026-12-18", 12.375, "PUT"))).toBe("XYZ261218P00012375");
    expect(occRoot("BRK-B")).toBe("BRKB");
    expect(occRoot("brk.b")).toBe("BRKB");
  });

  it("parses OCC symbols back into fields, with or without root padding", () => {
    expect(parseOccSymbol("AAPL261218C00200000")).toEqual({ root: "AAPL", expiry: "2026-12-18", right: "CALL", strike: 200 });
    expect(parseOccSymbol("spy   270115p00002500")).toEqual({ root: "SPY", expiry: "2027-01-15", right: "PUT", strike: 2.5 });
    expect(parseOccSymbol("AAPL261318C00200000")).toBeUndefined();
    expect(parseOccSymbol("AAPL261218X00200000")).toBeUndefined();
    expect(parseOccSymbol("AAPL261218C00000000")).toBeUndefined();
    expect(parseOccSymbol("AAPL")).toBeUndefined();
  });

  it("round-trips build and parse", () => {
    for (const fields of [
      contract("QQQ", "2026-03-20", 512.5, "CALL"),
      contract("TSLA", "2028-01-21", 1, "PUT"),
      contract("GOOGL", "2026-06-18", 99_999.999, "CALL"),
    ]) {
      const parsed = parseOccSymbol(occSymbol(fields))!;
      expect(parsed.expiry).toBe(fields.expiry);
      expect(parsed.strike).toBeCloseTo(fields.strike, 6);
      expect(parsed.right).toBe(fields.right);
    }
  });

  it("keys contracts by underlying, expiry, right, strike and multiplier", () => {
    const base = contract("AAPL", "2026-12-18", 200, "CALL");
    expect(optionContractKey(base)).toBe("AAPL|2026-12-18|CALL|200000|100");
    expect(optionContractKey({ ...base, underlying: " aapl " })).toBe(optionContractKey(base));
    expect(optionContractKey({ ...base, strike: 200.0000001 })).toBe(optionContractKey(base));
    expect(optionContractKey({ ...base, multiplier: 10 })).not.toBe(optionContractKey(base));
    expect(optionContractKey({ ...base, right: "PUT" })).not.toBe(optionContractKey(base));
  });

  it("defaults the multiplier to 100 and upper-cases the underlying", () => {
    expect(normalizeOptionContract({ underlying: " xyz ", expiry: "2026-12-18", strike: 5, right: "PUT" })).toEqual({
      underlying: "XYZ",
      expiry: "2026-12-18",
      strike: 5,
      right: "PUT",
      multiplier: 100,
    });
  });

  it("computes intrinsic value and calendar days", () => {
    expect(intrinsicValuePerShare(contract("X", "2026-12-18", 50, "CALL"), 53.5)).toBeCloseTo(3.5);
    expect(intrinsicValuePerShare(contract("X", "2026-12-18", 50, "CALL"), 49)).toBe(0);
    expect(intrinsicValuePerShare(contract("X", "2026-12-18", 50, "PUT"), 47)).toBe(3);
    expect(calendarDaysBetween("2026-12-28", "2027-01-02")).toBe(5);
    expect(calendarDaysBetween("2027-03-10", "2027-03-07")).toBe(-3);
    expect(calendarDaysBetween("2028-02-28", "2028-03-01")).toBe(2);
  });
});
