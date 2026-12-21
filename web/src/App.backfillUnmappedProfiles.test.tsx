/** @vitest-environment jsdom */
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { IndexedDbLedgerStore } from "./data/indexedDbLedgerStore";
import { LEDGER_MIGRATION_MARKER_KEY } from "./data/migrateLegacyLedger";
import { loadSecurityProfileRegistry } from "./data/securityProfileStorage";
import type { LedgerEvent } from "./domain/ledger";
import { I18nProvider } from "./i18n/I18nProvider";

const yumLedger: LedgerEvent[] = [
  {
    id: "cashback-yum",
    occurredAt: "2026-12-16",
    accountId: "personal-main",
    type: "IN_KIND_CONTRIBUTION",
    source: "CASHBACK_REWARD",
    symbol: "YUM",
    quantity: 1,
    priceUsd: 140,
    currency: "USD",
  },
  {
    id: "cashback-tcehy",
    occurredAt: "2026-12-16",
    accountId: "personal-main",
    type: "IN_KIND_CONTRIBUTION",
    source: "CASHBACK_REWARD",
    symbol: "TCEHY",
    quantity: 1,
    priceUsd: 50,
    currency: "USD",
  },
];

const seconds = (value: string) => Date.parse(value) / 1000;

function yahooChart(symbol: string, exchangeName: string, close: number) {
  return {
    chart: {
      error: null,
      result: [{
        meta: {
          symbol,
          currency: "USD",
          exchangeName,
          instrumentType: "EQUITY",
          exchangeTimezoneName: "America/New_York",
          currentTradingPeriod: { regular: { end: seconds("2026-12-18T21:00:00Z") } },
        },
        timestamp: [seconds("2026-12-17T14:30:00Z"), seconds("2026-12-18T14:30:00Z")],
        indicators: { quote: [{ close: [close, close] }], adjclose: [{ adjclose: [close, close] }] },
        events: { splits: {} },
      }],
    },
  };
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

async function waitFor(assertion: () => void, timeoutMs = 4000): Promise<void> {
  const started = Date.now();
  let lastError: unknown;
  while (Date.now() - started < timeoutMs) {
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 25));
      });
    }
  }
  throw lastError;
}

describe("unmapped security-profile backfill", () => {
  let container: HTMLDivElement;
  let root: Root;
  let yumLookupShouldFail: boolean;
  const yahooRequests: string[] = [];

  beforeEach(async () => {
    yumLookupShouldFail = false;
    yahooRequests.length = 0;
    window.localStorage.clear();
    window.localStorage.setItem(LEDGER_MIGRATION_MARKER_KEY, "true");
    await new IndexedDbLedgerStore().write(yumLedger);

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.includes("frankfurter")) {
        return new Response(JSON.stringify([
          { date: "2026-12-18", base: "USD", quote: "CNY", rate: 7.1 },
          { date: "2026-12-18", base: "HKD", quote: "CNY", rate: 0.91 },
        ]));
      }

      const symbol = new URL(url, "http://localhost").searchParams.get("symbol")?.toUpperCase() ?? "";
      if (url.includes("yahoo-chart") || url.includes("/api/yahoo-chart")) {
        yahooRequests.push(symbol);
        if (symbol === "TCEHY") {
          return new Response(JSON.stringify(yahooChart("TCEHY", "PNK", 50)));
        }
        if (symbol === "YUM") {
          if (yumLookupShouldFail) return new Response("offline", { status: 503 });
          return new Response(JSON.stringify(yahooChart("YUM", "NYQ", 151.25)));
        }
        return new Response(JSON.stringify(yahooChart(symbol || "IVV", "PCX", 100)));
      }

      return new Response("not mocked", { status: 404 });
    }));

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function renderApp() {
    await act(async () => {
      root.render(
        <I18nProvider initialLocale="en">
          <App />
        </I18nProvider>,
      );
    });
  }

  it("backfills existing unmapped holdings on load and does not re-query unsupported symbols", async () => {
    await renderApp();

    await waitFor(() => {
      expect(loadSecurityProfileRegistry().profiles.map((profile) => profile.positionSymbol)).toEqual(["YUM"]);
      expect(container.querySelector('[data-testid="holding-valuation-YUM"]')?.textContent).toContain("$151.25");
      expect(container.querySelector('[data-testid="holding-valuation-YUM"]')?.textContent)
        .not.toContain("Security profile required");
    });

    const tcehyLookups = yahooRequests.filter((symbol) => symbol === "TCEHY").length;
    expect(tcehyLookups).toBeGreaterThan(0);
    expect(container.textContent).toContain("TCEHY");
    expect(container.textContent).toContain("Security profile required");

    const chineseToggle = [...container.querySelectorAll("button")].find((button) => button.textContent === "中文");
    expect(chineseToggle).toBeTruthy();
    await act(async () => {
      chineseToggle!.click();
    });
    await waitFor(() => {
      expect(container.textContent).toContain("需要证券资料");
    });

    expect(yahooRequests.filter((symbol) => symbol === "TCEHY")).toHaveLength(tcehyLookups);
  });

  it("backfills an unmapped symbol and fetches its close in the same refresh click", async () => {
    yumLookupShouldFail = true;
    await renderApp();

    await waitFor(() => {
      expect(container.textContent).toContain("YUM");
      expect(container.textContent).toContain("Security profile required");
    });
    expect(loadSecurityProfileRegistry().profiles).toEqual([]);

    yumLookupShouldFail = false;
    const refresh = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Refresh closing prices",
    );
    expect(refresh).toBeTruthy();
    await act(async () => {
      refresh!.click();
    });

    await waitFor(() => {
      expect(loadSecurityProfileRegistry().profiles.map((profile) => profile.positionSymbol)).toEqual(["YUM"]);
      expect(container.textContent).toContain("$151.25");
      expect(container.querySelector('[data-testid="holding-valuation-YUM"]')?.textContent)
        .not.toContain("Security profile required");
    });
  });
});
