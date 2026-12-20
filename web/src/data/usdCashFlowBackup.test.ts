import { describe, expect, it } from "vitest";
import { calculateBalances } from "../domain/calculateBalances";
import type { LedgerEvent } from "../domain/ledger";
import { optionContractKey } from "../domain/options/optionContract";
import type { OptionMark } from "../domain/options/optionMarks";
import { contract, trade, usdFunding } from "../domain/options/testLedger";
import {
  OPTIONS_BACKUP_SCHEMA_VERSION,
  parsePortfolioBackup,
  serializePortfolioBackup,
  USD_CASH_FLOW_BACKUP_SCHEMA_VERSION,
} from "./ledgerStorage";
import splitBackup from "../../../docs/examples/anonymous-split-backup.json";

const usdLedger: LedgerEvent[] = [
  { id: "cny", occurredAt: "2026-01-01", accountId: "personal-main", type: "CNY_DEPOSIT", amountCny: 700 },
  { id: "usd-in", occurredAt: "2026-01-02", accountId: "personal-main", type: "USD_DEPOSIT", amountUsd: 1_000 },
  { id: "usd-out", occurredAt: "2026-01-03", accountId: "personal-main", type: "USD_WITHDRAWAL", amountUsd: 250 },
];

const PUT = contract("XYZ", "2026-12-18", 50, "PUT");
const optionLedger: LedgerEvent[] = [...usdFunding("2026-11-01", 6_000), trade("2026-11-02", "SELL_TO_OPEN", PUT, 1, 1.2, 0.65)];
const mixedLedger: LedgerEvent[] = [
  ...usdLedger,
  trade("2026-11-02", "SELL_TO_OPEN", PUT, 1, 1.2, 0.65),
];
const markFor = (date: string, markUsd: number): OptionMark => ({
  contractKey: optionContractKey(PUT),
  date,
  markUsd,
  source: "MANUAL",
});

describe("USD cash-flow backups", () => {
  it("keeps schema v3 for a ledger without USD cash-flow or option events", () => {
    const data = parsePortfolioBackup(JSON.stringify(splitBackup));
    const serialized = serializePortfolioBackup(data.ledger, data.securityProfiles);
    expect(JSON.parse(serialized).schemaVersion).toBe(3);
    expect(JSON.parse(serialized).ledger.some((event: LedgerEvent) => event.type === "USD_DEPOSIT")).toBe(false);
  });

  it("keeps schema v4 when the ledger has options but no USD cash flows", () => {
    const parsed = JSON.parse(serializePortfolioBackup(optionLedger, []));
    expect(parsed.schemaVersion).toBe(OPTIONS_BACKUP_SCHEMA_VERSION);
  });

  it("writes schema v5 and round-trips USD deposits and withdrawals", () => {
    const text = serializePortfolioBackup(usdLedger, []);
    const parsed = JSON.parse(text);
    expect(parsed.schemaVersion).toBe(USD_CASH_FLOW_BACKUP_SCHEMA_VERSION);
    expect(parsed.optionMarks).toBeUndefined();
    const restored = parsePortfolioBackup(text);
    expect(restored.ledger).toEqual(usdLedger);
    expect(calculateBalances(restored.ledger)).toMatchObject({ cnyCash: 700, usdCash: 750 });
  });

  it("writes schema v5 with option marks when both kinds of events exist", () => {
    const marks = [markFor("2026-11-03", 1.1)];
    const text = serializePortfolioBackup(mixedLedger, [], marks);
    const parsed = JSON.parse(text);
    expect(parsed.schemaVersion).toBe(USD_CASH_FLOW_BACKUP_SCHEMA_VERSION);
    expect(parsed.optionMarks).toEqual(marks);
    expect(parsePortfolioBackup(text).ledger).toEqual(mixedLedger);
  });

  it("still imports v1–v4 backups and raw arrays that do not use the new types", () => {
    const v3 = parsePortfolioBackup(JSON.stringify(splitBackup));
    const v1 = JSON.stringify({ app: "atlas-portfolio", schemaVersion: 1, exportedAt: "x", ledger: v3.ledger });
    const v2 = JSON.stringify({ app: "atlas-portfolio", schemaVersion: 2, exportedAt: "x", ledger: v3.ledger, securityProfiles: v3.securityProfiles });
    expect(parsePortfolioBackup(v1).ledger).toEqual(v3.ledger);
    expect(parsePortfolioBackup(v2).ledger).toEqual(v3.ledger);
    expect(parsePortfolioBackup(JSON.stringify(v3.ledger)).ledger).toEqual(v3.ledger);
    expect(parsePortfolioBackup(serializePortfolioBackup(optionLedger, [])).ledger).toEqual(optionLedger);
  });

  it("accepts USD cash-flow events in a bare array used by CSV and IndexedDB", () => {
    expect(parsePortfolioBackup(JSON.stringify(usdLedger)).ledger).toEqual(usdLedger);
  });

  it("rejects a v1–v4 file that contains USD cash-flow events", () => {
    for (const schemaVersion of [1, 2, 3, 4]) {
      const text = JSON.stringify({
        app: "atlas-portfolio",
        schemaVersion,
        exportedAt: "x",
        ledger: usdLedger,
        securityProfiles: [],
        ...(schemaVersion === 4 ? { optionMarks: [] } : {}),
      });
      expect(() => parsePortfolioBackup(text)).toThrow("Invalid Atlas Portfolio backup.");
    }
  });

  it("rejects a non-positive USD cash-flow amount", () => {
    expect(() => parsePortfolioBackup(JSON.stringify([
      { id: "bad", occurredAt: "2026-01-01", accountId: "personal-main", type: "USD_DEPOSIT", amountUsd: 0 },
    ]))).toThrow("Invalid Atlas Portfolio backup.");
  });
});
