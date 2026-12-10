import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HistoryIssueList } from "../components/HistoryIssueList";
import { loadBenchmarkAdjustedReturns } from "../data/loadBenchmarkAdjustedReturns";
import { parseLedgerCsv } from "../data/parseLedgerCsv";
import { parsePortfolioBackup } from "../data/ledgerStorage";
import { AppError } from "../domain/appError";
import { validateLedgerTimeline } from "../domain/validateLedgerTimeline";
import type { LedgerEvent } from "../domain/ledger";
import { MarketDataProviderError } from "../domain/marketData";
import { errorDetail, errorReason, failureRef, providerNameRef } from "./errorMessage";
import { createI18n, I18nContext } from "./i18nContext";
import { translateRef } from "./translate";

function caught(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error("expected a throw");
}

const base = { accountId: "anonymous" } as const;

describe("coded errors", () => {
  it("keep the exact English message and translate the same failure to Chinese", () => {
    const events: LedgerEvent[] = [
      { ...base, id: "d", occurredAt: "2026-01-01", type: "CNY_DEPOSIT", amountCny: 700 },
      { ...base, id: "fx", occurredAt: "2026-01-02", type: "FX_TO_USD", amountCny: 700, amountUsd: 100 },
      { ...base, id: "b", occurredAt: "2026-01-03", type: "BUY", symbol: "VOO", quantity: 1, priceUsd: 400, feeUsd: 0 },
    ];
    const error = caught(() => validateLedgerTimeline(events));
    expect(error).toBeInstanceOf(AppError);
    expect(error.message).toBe("Insufficient cash in USD after BUY on 2026-01-03.");
    expect(translateRef("en", errorDetail(error))).toBe("Insufficient cash in USD after Buy on 2026-01-03.");
    expect(translateRef("zh-Hans", errorDetail(error))).toBe("2026-01-03 的买入之后，USD 现金不足。");
  });

  it("translates CSV and backup failures", () => {
    const csv = caught(() => parseLedgerCsv("id,occurredAt,accountId,type\n"));
    expect(translateRef("zh-Hans", errorDetail(csv))).toMatch(/[\u4e00-\u9fff]/);
    const backup = caught(() => parsePortfolioBackup("not json"));
    expect(backup.message).toMatch(/JSON/);
    expect(translateRef("zh-Hans", errorDetail(backup))).toMatch(/JSON/);
    expect(translateRef("zh-Hans", errorDetail(backup))).toMatch(/[\u4e00-\u9fff]/);
  });

  it("explain provider codes in Chinese while keeping the provider text as detail", () => {
    const error = new MarketDataProviderError("frankfurter-v2", "RATE_LIMITED", "HTTP 429 from provider.");
    expect(translateRef("en", errorDetail(error))).toBe("HTTP 429 from provider.");
    const zh = translateRef("zh-Hans", errorDetail(error));
    expect(zh).toMatch(/[\u4e00-\u9fff]/);
    expect(zh).toBe("行情数据源请求次数已达上限，请稍后再试（HTTP 429 from provider.）。");
  });

  it("show uncoded errors as is in English and labelled in Chinese, and fall back for non-errors", () => {
    expect(translateRef("en", errorDetail(new Error("internal invariant")))).toBe("internal invariant");
    expect(translateRef("zh-Hans", errorDetail(new Error("internal invariant")))).toBe("出现错误：internal invariant");
    expect(translateRef("zh-Hans", failureRef("oops", "errors.ledgerLoad"))).toBe("无法加载本地账本。");
    expect(translateRef("zh-Hans", errorReason(new Error("disk full")))).toBe("disk full");
    expect(translateRef("zh-Hans", failureRef(new Error("disk full"), "status.importFailedUnknown", "status.importFailed")))
      .toBe("无法导入此文件：disk full");
  });

  it("name known providers and show unknown ids as is", () => {
    expect(translateRef("zh-Hans", providerNameRef("eastmoney-us-eod"))).toBe("东方财富");
    expect(translateRef("en", providerNameRef("yahoo-finance-daily"))).toBe("Yahoo Finance");
    expect(translateRef("zh-Hans", providerNameRef("legacy-provider"))).toBe("legacy-provider");
  });
});

describe("benchmark results", () => {
  it("carry translatable source names and failure reasons next to the English fields", async () => {
    const results = await loadBenchmarkAdjustedReturns("2026-01-01", "2026-01-31", {
      async getLatestOnOrBefore() { return undefined; },
    });
    const unavailable = results[0];
    expect(unavailable.status).toBe("UNAVAILABLE");
    if (unavailable.status !== "UNAVAILABLE") return;
    expect(unavailable.reason).toBe("Local imported adjusted closes: Dividend-adjusted daily closes are missing for this period.");
    expect(unavailable.reasonRefs?.map((ref) => translateRef("en", ref))).toEqual([unavailable.reason]);
    expect(translateRef("zh-Hans", unavailable.reasonRefs![0])).toBe("本地导入的调整后收盘价：该期间缺少分红调整后的日收盘价。");
  });
});

describe("HistoryIssueList", () => {
  const render = (groups: Parameters<typeof HistoryIssueList>[0]["groups"]) =>
    renderToStaticMarkup(
      <I18nContext.Provider value={createI18n("zh-Hans")}><HistoryIssueList groups={groups} /></I18nContext.Provider>,
    );
  const group = { kind: "USD_CNY", dateCount: 1, firstDate: "2026-01-02", lastDate: "2026-01-02" } as const;

  it("renders the coded detail in Chinese", () => {
    const html = render([{ ...group, message: "USD/CNY rate is invalid on 2026-01-02.", detail: { key: "errors.history.rateInvalid", params: { base: "USD", date: "2026-01-02" } } }]);
    expect(html).toContain("2026-01-02 的 USD/CNY 汇率无效。");
  });

  it("falls back to the stored English message for results saved before i18n", () => {
    expect(render([{ ...group, message: "Old stored message." }])).toContain("Old stored message.");
  });
});
