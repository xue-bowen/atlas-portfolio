import { describe, expect, it } from "vitest";
import { dictionaries } from "./messages";
import { en } from "./messages/en";
import { zhHans } from "./messages/zh-Hans";

function flatten(node: unknown, prefix = ""): Array<[string, string]> {
  if (typeof node === "string") return [[prefix, node]];
  if (typeof node !== "object" || node === null) return [];
  return Object.entries(node).flatMap(([key, value]) =>
    flatten(value, prefix ? `${prefix}.${key}` : key),
  );
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

const enEntries = flatten(en);
const zhEntries = flatten(zhHans);

describe("message dictionaries", () => {
  it("have exactly the same keys in en and zh-Hans", () => {
    expect(zhEntries.map(([key]) => key).sort()).toEqual(enEntries.map(([key]) => key).sort());
  });

  it("have no empty or whitespace-only values", () => {
    for (const [locale, entries] of [["en", enEntries], ["zh-Hans", zhEntries]] as const) {
      for (const [key, value] of entries) {
        expect(value.trim(), `${locale}:${key}`).not.toBe("");
      }
    }
  });

  it("use the same {placeholders} in every language", () => {
    const zh = new Map(zhEntries);
    for (const [key, value] of enEntries) {
      expect(placeholders(zh.get(key) ?? ""), key).toEqual(placeholders(value));
    }
  });

  it("only reuse English text in zh-Hans where it is deliberately the same (brand, bilingual labels)", () => {
    const allowed = new Set([
      "app.name",
      "language.heading",
      "assetType.ETF",
      "dataSource.named",
      "errors.detail",
      // Placeholders only; the call/put word inside is translated.
      "options.contractLabel",
      "options.contractLabelMultiplier",
    ]);
    const zh = new Map(zhEntries);
    for (const [key, value] of enEntries) {
      if (zh.get(key) === value) expect(allowed.has(key), key).toBe(true);
    }
  });

  it("contains Chinese characters in translated values that have words", () => {
    const zh = new Map(zhEntries);
    for (const [key] of enEntries) {
      if (key === "app.name" || key === "assetType.ETF") continue;
      const value = zh.get(key) ?? "";
      // Pure placeholder/punctuation templates such as "{category}：{amount}" need no Han text.
      if (!/[A-Za-z]/.test(value.replace(/\{\w+\}/g, ""))) continue;
      expect(value, key).toMatch(/\p{Script=Han}/u);
    }
  });

  it("registers both languages", () => {
    expect(Object.keys(dictionaries).sort()).toEqual(["en", "zh-Hans"]);
  });

  it("uses the approved Chinese wording", () => {
    expect(zhHans.nav.dashboard).toBe("总览");
    expect(zhHans.nav.performance).toBe("收益");
  });
});
