/** @vitest-environment jsdom */
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HoldingsValuationPosition } from "../domain/calculateHoldingsValuation";
import type { LedgerEvent } from "../domain/ledger";
import { createI18n, I18nContext } from "../i18n/i18nContext";
import { I18nProvider } from "../i18n/I18nProvider";
import { HoldingExpandedPanel } from "./HoldingExpandedPanel";
import { HoldingsList } from "./HoldingsList";

const usd = (value: number) => `$${value.toFixed(2)}`;
const accountId = "anonymous";
const ledger: LedgerEvent[] = [
  { id: "buy-voo", occurredAt: "2026-01-02", accountId, type: "BUY", symbol: "VOO", quantity: 2, priceUsd: 100, feeUsd: 0 },
  { id: "buy-aapl", occurredAt: "2026-01-03", accountId, type: "BUY", symbol: "AAPL", quantity: 1, priceUsd: 180, feeUsd: 0 },
];

function position(symbol: string, assetType: "ETF" | "STOCK"): HoldingsValuationPosition {
  const security = {
    symbol,
    exchange: assetType === "ETF" ? "NYSE ARCA" : "NASDAQ",
    currency: "USD" as const,
    assetType,
  };
  return {
    symbol,
    quantity: 1,
    costUsd: 100,
    averageCostUsd: 100,
    status: "VALUED",
    security,
    quote: {
      kind: "SECURITY_QUOTE",
      security,
      price: 110,
      marketTimestamp: "2026-01-09T21:00:00.000Z",
      fetchedAt: "2026-01-10T00:00:00.000Z",
      provider: "test",
      sourceInstitution: "test",
      isDelayed: true,
    },
    marketValueUsd: 110,
    unrealizedPnlUsd: 10,
  };
}

function holdingsPage(overrides: Record<string, unknown> = {}) {
  return {
    symbol: "VOO",
    fundName: "Vanguard S&P 500 ETF",
    expenseRatioPercent: 0.03,
    totalHoldings: 503,
    asOfDate: "2026-11-30",
    source: "Vanguard",
    start: 1,
    count: 20,
    query: null,
    matchedHoldings: 25,
    holdings: Array.from({ length: 20 }, (_, index) => ({
      rank: index + 1,
      ticker: index === 0 ? "AAPL" : `T${index}`,
      name: index === 0 ? "Apple Inc." : `Company ${index}`,
      weightPercent: 8.15 - index * 0.1,
      sharesHeld: 1,
      marketValueUsd: 1,
      isin: null,
      cusip: null,
      country: null,
    })),
    sectors: [{ name: "Information Technology", weightPercent: 34.9 }],
    countries: [],
    ...overrides,
  };
}

async function waitFor(assertion: () => void, timeoutMs = 3000): Promise<void> {
  const started = Date.now();
  let lastError: unknown;
  while (Date.now() - started < timeoutMs) {
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    }
  }
  throw lastError;
}

describe("ETF holdings UI", () => {
  let container: HTMLDivElement;
  let root: Root;

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function render(element: ReactElement) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<I18nProvider initialLocale="en">{element}</I18nProvider>);
    });
  }

  it("does not show the ETF holdings tab for a stock", async () => {
    await render(
      <HoldingExpandedPanel
        symbol="AAPL"
        events={ledger}
        quantity={1}
        averageCostUsd={180}
        costUsd={180}
        formatUsd={usd}
        showEtfHoldings={false}
        etfHoldingsEndpoint="/api/etf-holdings"
      />,
    );
    expect(container.textContent).toContain("Activity");
    expect(container.textContent).not.toContain("ETF holdings");
  });

  it("lazy-fetches holdings only after the ETF tab is opened", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("q=apple")) {
        return new Response(JSON.stringify(holdingsPage({
          query: "apple",
          matchedHoldings: 1,
          holdings: [holdingsPage().holdings[0]],
        })));
      }
      if (url.includes("start=21")) {
        return new Response(JSON.stringify(holdingsPage({
          start: 21,
          matchedHoldings: 25,
          holdings: [{
            rank: 21, ticker: "MORE", name: "More Co", weightPercent: 0.4,
            sharesHeld: 1, marketValueUsd: 1, isin: null, cusip: null, country: null,
          }],
        })));
      }
      return new Response(JSON.stringify(holdingsPage()));
    });
    vi.stubGlobal("fetch", fetcher);

    await render(
      <HoldingExpandedPanel
        symbol="VOO"
        events={ledger}
        quantity={2}
        averageCostUsd={100}
        costUsd={200}
        formatUsd={usd}
        showEtfHoldings
        etfHoldingsEndpoint="/api/etf-holdings"
      />,
    );
    expect(container.textContent).toContain("Activity");
    expect(container.textContent).toContain("ETF holdings");
    expect(fetcher).not.toHaveBeenCalled();

    const holdingsTab = [...container.querySelectorAll("button")].find((button) =>
      button.textContent === "ETF holdings");
    await act(async () => {
      holdingsTab?.click();
    });
    await waitFor(() => {
      expect(container.textContent).toContain("Vanguard S&P 500 ETF");
    });
    expect(fetcher).toHaveBeenCalled();
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("/api/etf-holdings?symbol=VOO");
    expect(container.textContent).toContain("0.03%");
    expect(container.textContent).toContain("503");
    expect(container.textContent).toContain("2026-11-30");
    expect(container.textContent).toContain("Vanguard");
    expect(container.textContent).toContain("Information Technology");
    expect(container.textContent).toContain("Apple Inc.");
    expect(container.textContent).toContain("Showing 20 of 25 holdings");

    const loadMore = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Show 5 more"));
    await act(async () => {
      loadMore?.click();
    });
    await waitFor(() => {
      expect(container.textContent).toContain("More Co");
    });
    const ranks = [...container.querySelectorAll(".etf-holdings-table tbody tr td:first-child")].map((cell) => cell.textContent);
    expect(ranks).toEqual([...Array.from({ length: 20 }, (_, index) => String(index + 1)), "21"]);
  });

  it("ignores a second load-more click while the next page is in flight", async () => {
    let release: ((value: Response) => void) | undefined;
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("start=21")) {
        return await new Promise<Response>((resolve) => {
          release = resolve;
        });
      }
      return new Response(JSON.stringify(holdingsPage()));
    });
    vi.stubGlobal("fetch", fetcher);
    await render(
      <HoldingExpandedPanel
        symbol="VOO"
        events={ledger}
        quantity={2}
        averageCostUsd={100}
        costUsd={200}
        formatUsd={usd}
        showEtfHoldings
        etfHoldingsEndpoint="/api/etf-holdings"
      />,
    );
    const holdingsTab = [...container.querySelectorAll("button")].find((button) =>
      button.textContent === "ETF holdings");
    await act(async () => {
      holdingsTab?.click();
    });
    await waitFor(() => {
      expect(container.textContent).toContain("Showing 20 of 25 holdings");
    });
    const loadMore = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Show 5 more"));
    await act(async () => {
      loadMore?.click();
      loadMore?.click();
    });
    expect(fetcher.mock.calls.filter((call) => String(call[0]).includes("start=21"))).toHaveLength(1);
    await act(async () => {
      release?.(new Response(JSON.stringify(holdingsPage({
        start: 21,
        matchedHoldings: 25,
        holdings: [{
          rank: 21, ticker: "MORE", name: "More Co", weightPercent: 0.4,
          sharesHeld: 1, marketValueUsd: 1, isin: null, cusip: null, country: null,
        }],
      }))));
    });
    await waitFor(() => {
      expect(container.textContent).toContain("More Co");
    });
    expect(container.textContent?.match(/More Co/g)).toHaveLength(1);
  });

  it("filters holdings through the search box", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("q=corp")) {
        return new Response(JSON.stringify(holdingsPage({
          query: "corp",
          matchedHoldings: 2,
          holdings: [
            { ...holdingsPage().holdings[1], rank: 1, ticker: "NVDA", name: "NVIDIA Corp." },
            { ...holdingsPage().holdings[2], rank: 2, ticker: "MSFT", name: "Microsoft Corp." },
          ],
        })));
      }
      return new Response(JSON.stringify(holdingsPage()));
    });
    vi.stubGlobal("fetch", fetcher);
    await render(
      <HoldingExpandedPanel
        symbol="VOO"
        events={ledger}
        quantity={2}
        averageCostUsd={100}
        costUsd={200}
        formatUsd={usd}
        showEtfHoldings
        etfHoldingsEndpoint="/api/etf-holdings"
      />,
    );
    const holdingsTab = [...container.querySelectorAll("button")].find((button) =>
      button.textContent === "ETF holdings");
    await act(async () => {
      holdingsTab?.click();
    });
    await waitFor(() => {
      expect(container.querySelector('input[type="search"]')).not.toBeNull();
    });
    const search = container.querySelector('input[type="search"]') as HTMLInputElement;
    const setSearch = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      setSearch?.call(search, "corp");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await waitFor(() => {
      expect(container.textContent).toContain("Showing 2 of 2 holdings");
    });
    expect(fetcher.mock.calls.some((call) => String(call[0]).includes("q=corp"))).toBe(true);
    const ranks = [...container.querySelectorAll(".etf-holdings-table tbody tr td:first-child")].map((cell) => cell.textContent);
    expect(ranks).toEqual(["1", "2"]);
  });

  it("shows a calm error with retry when the bridge fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "nope" }), { status: 502 })));
    await render(
      <HoldingExpandedPanel
        symbol="VXUS"
        events={ledger}
        quantity={1}
        averageCostUsd={50}
        costUsd={50}
        formatUsd={usd}
        showEtfHoldings
        etfHoldingsEndpoint="/api/etf-holdings"
      />,
    );
    const holdingsTab = [...container.querySelectorAll("button")].find((button) =>
      button.textContent === "ETF holdings");
    await act(async () => {
      holdingsTab?.click();
    });
    await waitFor(() => {
      expect(container.textContent).toContain("ETF holdings could not be loaded.");
    });
    expect(container.textContent).toContain("Retry");
  });

  it("keeps collapsed holdings free of ETF holdings copy", () => {
    const markup = renderToStaticMarkup(
      <I18nContext.Provider value={createI18n("en")}>
        <HoldingsList
          positions={[position("VOO", "ETF"), position("AAPL", "STOCK")]}
          ledger={ledger}
          quoteStates={{}}
          formatUsd={usd}
          etfHoldingsEndpoint="/api/etf-holdings"
        />
      </I18nContext.Provider>,
    );
    expect(markup).not.toContain("ETF holdings");
    expect(markup).toContain('data-testid="holding-valuation-VOO"');
    expect(markup).toContain('data-testid="holding-valuation-AAPL"');
  });
});
