import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import type { OptionMark } from "../domain/options/optionMarks";
import { IndexedDbOptionMarkStore } from "./optionMarkStore";

const mark = (date: string, markUsd: number, note?: string): OptionMark => ({
  contractKey: "XYZ|2026-12-18|PUT|50000|100",
  date,
  markUsd,
  source: "MANUAL",
  ...(note ? { note } : {}),
});

describe("IndexedDbOptionMarkStore", () => {
  it("puts, replaces per date, removes and survives reconnects", async () => {
    const name = `atlas-anonymous-marks-${crypto.randomUUID()}`;
    const store = new IndexedDbOptionMarkStore(name);
    expect(await store.readAll()).toEqual([]);
    await store.put(mark("2026-11-03", 1.1));
    await store.put(mark("2026-11-03", 1.2, "corrected"));
    await store.put(mark("2026-11-04", 0.9));
    await store.close();

    const reopened = new IndexedDbOptionMarkStore(name);
    const all = (await reopened.readAll()).sort((a, b) => a.date.localeCompare(b.date));
    expect(all).toEqual([mark("2026-11-03", 1.2, "corrected"), mark("2026-11-04", 0.9)]);
    await reopened.remove(mark("2026-11-03", 0));
    expect(await reopened.readAll()).toEqual([mark("2026-11-04", 0.9)]);
    await reopened.replaceAll([mark("2026-11-10", 0.5)]);
    expect(await reopened.readAll()).toEqual([mark("2026-11-10", 0.5)]);
    await reopened.close();
  });

  it("rejects invalid or duplicate marks without writing", async () => {
    const store = new IndexedDbOptionMarkStore(`atlas-anonymous-marks-${crypto.randomUUID()}`);
    await expect(store.put({ ...mark("2026-11-03", 1), markUsd: -1 })).rejects.toThrow("Option mark is invalid.");
    await expect(store.replaceAll([mark("2026-11-03", 1), mark("2026-11-03", 2)])).rejects.toThrow(/duplicate/);
    expect(await store.readAll()).toEqual([]);
    await store.close();
  });
});
