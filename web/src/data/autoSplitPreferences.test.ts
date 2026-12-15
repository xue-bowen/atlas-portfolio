import { describe, expect, it } from "vitest";
import {
  AUTO_SPLIT_STORAGE_KEY,
  defaultAutoSplitPreferences,
  ignoreAutoSplit,
  loadAutoSplitPreferences,
  restoreAutoSplit,
  saveAutoSplitPreferences,
  setAutoSplitEnabled,
} from "./autoSplitPreferences";

function memory() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

describe("automatic split preferences", () => {
  it("defaults to on and ignores a corrupt payload", () => {
    const storage = memory();
    expect(loadAutoSplitPreferences(storage).enabled).toBe(true);
    storage.setItem(AUTO_SPLIT_STORAGE_KEY, "{");
    expect(loadAutoSplitPreferences(storage)).toEqual(defaultAutoSplitPreferences());
    storage.setItem(AUTO_SPLIT_STORAGE_KEY, JSON.stringify({ enabled: false, ignored: [{ symbol: "bad symbol", date: "2024-06-10" }] }));
    const loaded = loadAutoSplitPreferences(storage);
    expect(loaded.enabled).toBe(false);
    expect(loaded.ignored).toEqual([]);
  });

  it("round-trips an ignore list without adding ledger fields", () => {
    const storage = memory();
    const saved = ignoreAutoSplit(defaultAutoSplitPreferences(), "nvda", "2024-06-10");
    saveAutoSplitPreferences(saved, storage);
    const text = storage.getItem(AUTO_SPLIT_STORAGE_KEY) ?? "";
    expect(text).not.toContain("STOCK_SPLIT");
    expect(loadAutoSplitPreferences(storage).ignored).toEqual([{ symbol: "NVDA", date: "2024-06-10" }]);
    expect(restoreAutoSplit(loadAutoSplitPreferences(storage), "NVDA", "2024-06-10").ignored).toEqual([]);
    expect(setAutoSplitEnabled(saved, false).enabled).toBe(false);
  });
});
