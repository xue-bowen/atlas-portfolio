import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "./ledger";
import {
  groupValuationIssues,
  selectValuedDateRange,
  type ValuationIssueLike,
} from "./historicalValuationCoverage";

describe("groupValuationIssues", () => {
  it("collapses per-date issues by kind and symbol", () => {
    const issues: ValuationIssueLike[] = [
      ...["2026-01-02", "2026-01-09", "2026-01-16"].map((date) => ({
        date, kind: "SECURITY_PROFILE" as const, symbol: "QQQ", message: `Security profile for QQQ is missing on ${date}.`,
      })),
      { date: "2026-01-09", kind: "USD_CNY", message: "FX unavailable" },
      { date: "2026-01-09", kind: "SECURITY_QUOTE", symbol: "IVV", message: "No close" },
    ];
    expect(groupValuationIssues(issues)).toEqual([
      { kind: "SECURITY_PROFILE", symbol: "QQQ", dateCount: 3, firstDate: "2026-01-02", lastDate: "2026-01-16", message: "Security profile for QQQ is missing on 2026-01-02." },
      { kind: "SECURITY_QUOTE", symbol: "IVV", dateCount: 1, firstDate: "2026-01-09", lastDate: "2026-01-09", message: "No close" },
      { kind: "USD_CNY", dateCount: 1, firstDate: "2026-01-09", lastDate: "2026-01-09", message: "FX unavailable" },
    ]);
  });
});

describe("selectValuedDateRange", () => {
  const deposit = (id: string, occurredAt: string): LedgerEvent => ({
    id, occurredAt, accountId: "anonymous", type: "CNY_DEPOSIT", amountCny: 100,
  });
  const dates = ["2026-01-01", "2026-01-02", "2026-01-09", "2026-01-12", "2026-01-16", "2026-01-23"];

  it("skips failed non-flow dates", () => {
    expect(selectValuedDateRange(dates, new Set(["2026-01-09"]), [deposit("a", "2026-01-01")]))
      .toEqual(["2026-01-01", "2026-01-02", "2026-01-12", "2026-01-16", "2026-01-23"]);
  });

  it("breaks at a failed flow date and keeps the longest valid run", () => {
    const events = [deposit("a", "2026-01-01"), deposit("b", "2026-01-12")];
    expect(selectValuedDateRange(dates, new Set(["2026-01-12"]), events))
      .toEqual(["2026-01-01", "2026-01-02", "2026-01-09"]);
    expect(selectValuedDateRange(dates, new Set(["2026-01-01", "2026-01-12"]), events))
      .toEqual(["2026-01-16", "2026-01-23"]);
  });

  it("treats a failed USD deposit date as a flow-date break", () => {
    const events: LedgerEvent[] = [
      deposit("a", "2026-01-01"),
      { id: "usd", occurredAt: "2026-01-12", accountId: "anonymous", type: "USD_DEPOSIT", amountUsd: 50 },
    ];
    expect(selectValuedDateRange(dates, new Set(["2026-01-12"]), events))
      .toEqual(["2026-01-01", "2026-01-02", "2026-01-09"]);
  });

  it("returns nothing when no run has two dates", () => {
    expect(selectValuedDateRange(["2026-01-01", "2026-01-02"], new Set(["2026-01-02"]), [deposit("a", "2026-01-02")])).toEqual([]);
  });
});
