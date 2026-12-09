import { describe, expect, it } from "vitest";
import { createFormatters } from "./format";

const en = createFormatters("en");
const zh = createFormatters("zh-Hans");

describe("formatters", () => {
  it("keeps fixed currency symbols in both languages", () => {
    for (const fmt of [en, zh]) {
      expect(fmt.money(1234567.5, "USD")).toBe("$1,234,567.50");
      expect(fmt.money(1234567.5, "CNY")).toBe("¥1,234,567.50");
      expect(fmt.money(1234567.5, "HKD")).toBe("HK$1,234,567.50");
    }
  });

  it("uses K/M in English and 万/亿 in Chinese on compact chart amounts, with the same fixed symbols", () => {
    expect(en.compactMoney(1_234_567, "CNY")).toBe("¥1.2M");
    expect(en.compactMoney(12_345, "CNY")).toBe("¥12.3K");
    expect(zh.compactMoney(12_345, "CNY")).toBe("¥1.2万");
    expect(zh.compactMoney(123_456_789, "CNY")).toBe("¥1.2亿");
    expect(en.compactMoney(1_234_567, "USD")).toBe("$1.2M");
    expect(zh.compactMoney(1_234_567, "USD")).toBe("$123.5万");
    expect(en.compactMoney(1_234_567, "HKD")).toBe("HK$1.2M");
    expect(zh.compactMoney(1_234_567, "HKD")).toBe("HK$123.5万");
  });

  it("formats percent and FX rates the same in both languages", () => {
    for (const fmt of [en, zh]) {
      expect(fmt.percent(0.1234)).toBe("12.34%");
      expect(fmt.fxRate(7.2345)).toBe("7.2345");
      expect(fmt.fxRate(7.2345678)).toBe("7.234568");
    }
  });

  it("formats timestamps in the UI language and passes through invalid values", () => {
    const stamp = "2026-12-09T10:32:00Z";
    expect(en.dateTime(stamp)).toMatch(/Dec 9, 2026/);
    expect(zh.dateTime(stamp)).toMatch(/2026年12月9日/);
    expect(en.dateTime("not a date")).toBe("not a date");
  });

  it("formats plain numbers with the UI-language digits grouping", () => {
    expect(en.number(1234.5)).toBe("1,234.5");
    expect(zh.number(1234.5)).toBe("1,234.5");
  });
});
