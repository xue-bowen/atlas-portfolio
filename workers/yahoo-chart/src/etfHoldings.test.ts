import { describe, expect, it, vi } from "vitest";
import { createYahooChartHandler, type BridgeCache, type Env } from "./index";

const origin = "https://xue-bowen.github.io";

function setup(fetcher: typeof fetch) {
  const clock = Date.parse("2026-12-22T12:00:00Z");
  const entries = new Map<string, { response: Response; expires: number }>();
  const cache: BridgeCache = {
    async match(key) {
      const entry = entries.get(key.url);
      return entry && entry.expires > clock ? entry.response.clone() : undefined;
    },
    async put(key, response) {
      entries.set(key.url, { response: response.clone(), expires: clock + 86_400_000 });
    },
  };
  const tasks: Promise<unknown>[] = [];
  const context = { waitUntil(task: Promise<unknown>) { tasks.push(task); } };
  const limiter = vi.fn(async () => ({ success: true }));
  const env: Env = { ALLOWED_ORIGINS: origin, YAHOO_RATE_LIMIT: { limit: limiter } };
  const handle = createYahooChartHandler({ fetcher, cache, now: () => clock });
  const request = (path = "?symbol=VOO", options: RequestInit = {}) => {
    const headers = new Headers({ Origin: origin, "CF-Connecting-IP": "192.0.2.1" });
    new Headers(options.headers).forEach((value, key) => headers.set(key, value));
    return handle(new Request(`https://bridge.example/api/etf-holdings${path}`, {
      ...options, headers,
    }), env, context);
  };
  return { request, limiter, entries, async flush() { await Promise.all(tasks); } };
}

function vanguardFetcher() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/profile")) {
      return new Response(JSON.stringify({
        fundProfile: { ticker: "VOO", longName: "Vanguard S&P 500 ETF", expenseRatio: "0.0300" },
      }));
    }
    if (url.includes("/diversification")) {
      return new Response(JSON.stringify({
        sector: { currentAsOfDate: "2026-11-30", long: [{ item: [{ name: "Information Technology", currYrPct: "34.90" }] }] },
        country: {},
      }));
    }
    if (url.includes("/portfolio-holding/stock")) {
      return new Response(JSON.stringify({
        size: 2,
        asOfDate: "2026-11-30T00:00:00-05:00",
        fund: {
          entity: [
            { ticker: "AAPL", longName: "Apple Inc.", percentWeight: "8.15" },
            { ticker: "MSFT", longName: "Microsoft Corp.", percentWeight: "5.71" },
          ],
        },
      }));
    }
    return new Response("unexpected", { status: 500 });
  });
}

describe("ETF holdings Worker route", () => {
  it("returns paginated Vanguard holdings with CORS and caches the full snapshot", async () => {
    const upstream = vanguardFetcher();
    const bridge = setup(upstream as typeof fetch);
    const first = await bridge.request("?symbol=VOO&start=1&count=1");
    expect(first.status).toBe(200);
    expect(first.headers.get("Access-Control-Allow-Origin")).toBe(origin);
    expect(first.headers.get("Cache-Control")).toBe("no-store");
    const body = await first.json() as { holdings: { ticker: string }[]; source: string; totalHoldings: number };
    expect(body.source).toBe("Vanguard");
    expect(body.totalHoldings).toBe(2);
    expect(body.holdings).toEqual([expect.objectContaining({ ticker: "AAPL" })]);
    await bridge.flush();
    expect([...bridge.entries.keys()][0]).toBe("https://bridge.example/api/etf-holdings?symbol=VOO&date=2026-12-22");
    const second = await bridge.request("?symbol=VOO&start=2&count=1");
    expect((await second.json() as { holdings: { ticker: string }[] }).holdings[0]?.ticker).toBe("MSFT");
    expect(upstream.mock.calls.length).toBeGreaterThan(0);
    const callsAfterFirst = upstream.mock.calls.length;
    await bridge.request("?symbol=VOO&q=micro");
    expect(upstream.mock.calls.length).toBe(callsAfterFirst);
    expect(bridge.limiter).toHaveBeenCalledWith({ key: "etf-holdings:192.0.2.1" });
  });

  it("rejects disallowed origins, extra parameters, and Yahoo chart paths stay separate", async () => {
    const upstream = vanguardFetcher();
    const bridge = setup(upstream as typeof fetch);
    expect((await bridge.request("?symbol=VOO", { headers: { Origin: "https://evil.example" } })).status).toBe(403);
    expect((await bridge.request("?symbol=VOO&crumb=secret")).status).toBe(400);
    expect((await bridge.request("?symbol=VOO&count=200")).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
});
