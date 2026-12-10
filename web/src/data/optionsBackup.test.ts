import { describe, expect, it } from "vitest";
import { calculateBalances } from "../domain/calculateBalances";
import type { LedgerEvent } from "../domain/ledger";
import { optionContractKey } from "../domain/options/optionContract";
import type { OptionMark } from "../domain/options/optionMarks";
import { contract, trade, usdFunding } from "../domain/options/testLedger";
import { historicalPerformanceInputHash } from "./historicalPerformanceStorage";
import { OPTIONS_BACKUP_SCHEMA_VERSION, parsePortfolioBackup, serializePortfolioBackup } from "./ledgerStorage";
import golden from "./__fixtures__/backup-golden-44a67e3.json";
import releaseBackup from "../../../docs/examples/anonymous-release-backup.json";
import splitBackup from "../../../docs/examples/anonymous-split-backup.json";
import splitBeforeEntry from "../../../docs/examples/anonymous-split-before-entry.json";

const examples = ["anonymous-release-backup", "anonymous-split-backup", "anonymous-split-before-entry"] as const;
const exampleFiles: Record<(typeof examples)[number], unknown> = {
  "anonymous-release-backup": releaseBackup,
  "anonymous-split-backup": splitBackup,
  "anonymous-split-before-entry": splitBeforeEntry,
};
const exampleText = (name: (typeof examples)[number]) => JSON.stringify(exampleFiles[name]);
const withoutTimestamp = (text: string) => text.replace(/"exportedAt": "[^"]+"/, '"exportedAt": "X"');

const PUT = contract("XYZ", "2026-12-18", 50, "PUT");
const optionLedger: LedgerEvent[] = [...usdFunding("2026-11-01", 6_000), trade("2026-11-02", "SELL_TO_OPEN", PUT, 1, 1.2, 0.65)];
const markFor = (date: string, markUsd: number): OptionMark => ({ contractKey: optionContractKey(PUT), date, markUsd, source: "MANUAL" });

describe("backups before options (schema v1–v3)", () => {
  it.each(examples)("%s loads and exports exactly as before options existed", (name) => {
    const data = parsePortfolioBackup(exampleText(name));
    expect(data.optionMarks).toBeUndefined();
    const serialized = serializePortfolioBackup(data.ledger, data.securityProfiles, [markFor("2026-11-03", 1)]);
    expect(withoutTimestamp(serialized)).toBe(golden[name].serialized);
    expect(JSON.parse(serialized).schemaVersion).toBe(3);
    const balances = calculateBalances(data.ledger);
    expect(balances.usdCash).toBe(golden[name].usdCash);
    expect(balances.realizedPnlUsd).toBe(golden[name].realized);
    expect(balances.positions).toEqual(golden[name].positions);
    expect(historicalPerformanceInputHash(data.ledger, data.securityProfiles, "2026-12-04")).toBe(golden[name].hash);
  });

  it("loads v1, v2 and bare-array backups unchanged", () => {
    const { ledger, securityProfiles } = parsePortfolioBackup(exampleText("anonymous-release-backup"));
    const v1 = JSON.stringify({ app: "atlas-portfolio", schemaVersion: 1, exportedAt: "x", ledger });
    const v2 = JSON.stringify({ app: "atlas-portfolio", schemaVersion: 2, exportedAt: "x", ledger, securityProfiles });
    expect(parsePortfolioBackup(v1)).toEqual({ ledger, securityProfiles: [] });
    expect(parsePortfolioBackup(v2)).toEqual({ ledger, securityProfiles });
    expect(parsePortfolioBackup(JSON.stringify(ledger))).toEqual({ ledger, securityProfiles: [] });
  });

  it("rejects a v1–v3 file that contains option events or marks (not written by Atlas)", () => {
    for (const schemaVersion of [1, 2, 3]) {
      const withEvents = JSON.stringify({ app: "atlas-portfolio", schemaVersion, exportedAt: "x", ledger: optionLedger, securityProfiles: [] });
      expect(() => parsePortfolioBackup(withEvents)).toThrow("Invalid Atlas Portfolio backup.");
      const withMarks = JSON.stringify({
        app: "atlas-portfolio",
        schemaVersion,
        exportedAt: "x",
        ledger: usdFunding("2026-11-01", 1),
        securityProfiles: [],
        optionMarks: [],
      });
      expect(() => parsePortfolioBackup(withMarks)).toThrow("Invalid Atlas Portfolio backup.");
    }
  });
});

describe("backups with options (schema v4)", () => {
  it("is written only once an option event exists, with marks of ledger contracts", () => {
    const unrelated: OptionMark = { contractKey: "OTHER|2026-12-18|CALL|1000|100", date: "2026-11-03", markUsd: 1, source: "MANUAL" };
    const text = serializePortfolioBackup(optionLedger, [], [markFor("2026-11-05", 0.9), unrelated, markFor("2026-11-03", 1.1)]);
    const parsed = JSON.parse(text);
    expect(parsed.schemaVersion).toBe(OPTIONS_BACKUP_SCHEMA_VERSION);
    expect(parsed.optionMarks).toEqual([markFor("2026-11-03", 1.1), markFor("2026-11-05", 0.9)]);
    expect(Object.keys(parsed)).toEqual(["app", "schemaVersion", "exportedAt", "ledger", "securityProfiles", "optionMarks"]);
  });

  it("round-trips ledger, profiles and marks", () => {
    const marks = [markFor("2026-11-03", 1.1)];
    const restored = parsePortfolioBackup(serializePortfolioBackup(optionLedger, [], marks));
    expect(restored.ledger).toEqual(optionLedger);
    expect(restored.optionMarks).toEqual(marks);
    expect(calculateBalances(restored.ledger).optionPositions[0]).toMatchObject({ side: "SHORT", openAmountUsd: 119.35 });
    expect(withoutTimestamp(serializePortfolioBackup(restored.ledger, restored.securityProfiles, restored.optionMarks))).toBe(
      withoutTimestamp(serializePortfolioBackup(optionLedger, [], marks)),
    );
  });

  it("writes v4 even with no marks, and reads a v4 file without optionMarks", () => {
    const parsed = JSON.parse(serializePortfolioBackup(optionLedger, []));
    expect(parsed.optionMarks).toEqual([]);
    delete parsed.optionMarks;
    expect(parsePortfolioBackup(JSON.stringify(parsed)).optionMarks).toEqual([]);
  });

  it("rejects malformed option events and marks", () => {
    const backup = JSON.parse(serializePortfolioBackup(optionLedger, [], [markFor("2026-11-03", 1)]));
    const variants: Array<(copy: Record<string, unknown> & { ledger: Record<string, unknown>[]; optionMarks: Record<string, unknown>[] }) => void> = [
      (copy) => (copy.ledger[2].contracts = 1.5),
      (copy) => (copy.ledger[2].right = "C"),
      (copy) => (copy.ledger[2].strike = -1),
      (copy) => (copy.ledger[2].expiry = "2026-13-01"),
      (copy) => (copy.ledger[2].action = "BUY"),
      (copy) => (copy.ledger[2].underlying = "xyz"),
      (copy) => delete copy.ledger[2].multiplier,
      (copy) => (copy.optionMarks[0].markUsd = -1),
      (copy) => (copy.optionMarks[0].source = "YAHOO"),
      (copy) => (copy.optionMarks[0].date = "soon"),
      (copy) => (copy.optionMarks = "none" as never),
    ];
    for (const change of variants) {
      const copy = structuredClone(backup);
      change(copy);
      expect(() => parsePortfolioBackup(JSON.stringify(copy))).toThrow("Invalid Atlas Portfolio backup.");
    }
  });

  it("accepts option events in a bare array (CSV and the local store use this path)", () => {
    expect(parsePortfolioBackup(JSON.stringify(optionLedger)).ledger).toHaveLength(3);
  });
});
