import { createServer } from "node:http";
import { describe, expect, it, vi } from "vitest";
import { createEtfHoldingsMiddleware } from "./etfHoldingsProxy";

async function withBridge(upstream: typeof fetch, check: (base: string) => Promise<void>) {
  const middleware = createEtfHoldingsMiddleware(upstream, () => Date.parse("2026-12-22T00:00:00Z"));
  const server = createServer((request, response) => {
    void middleware(request, response, () => { response.statusCode = 404; response.end(); });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server did not bind.");
  try {
    await check(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

const profile = JSON.stringify({
  fundProfile: { ticker: "VOO", longName: "Vanguard S&P 500 ETF", expenseRatio: "0.0300" },
});
const holdings = JSON.stringify({
  size: 2,
  asOfDate: "2026-11-30T00:00:00-05:00",
  fund: {
    entity: [
      { ticker: "AAPL", longName: "Apple Inc.", percentWeight: "8.15", sharesHeld: "1", marketValue: 1 },
      { ticker: "NVDA", longName: "NVIDIA Corp.", percentWeight: "5.83", sharesHeld: "1", marketValue: 1 },
    ],
  },
});

describe("local ETF holdings bridge", () => {
  it("paginates Vanguard holdings and rejects unsupported requests", async () => {
    const upstream = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/profile")) return new Response(profile);
      if (url.includes("/diversification")) return new Response(JSON.stringify({ sector: {}, country: {} }));
      if (url.includes("/portfolio-holding/stock")) return new Response(holdings);
      return new Response("no", { status: 404 });
    });
    await withBridge(upstream as typeof fetch, async (base) => {
      const result = await fetch(`${base}/api/etf-holdings?symbol=VOO&start=1&count=1`);
      expect(result.status).toBe(200);
      expect(result.headers.get("cache-control")).toBe("no-store");
      const body = await result.json() as { holdings: { ticker: string }[]; totalHoldings: number; source: string };
      expect(body.source).toBe("Vanguard");
      expect(body.totalHoldings).toBe(2);
      expect(body.holdings).toEqual([expect.objectContaining({ ticker: "AAPL" })]);
      expect((await fetch(`${base}/api/etf-holdings?symbol=VOO&count=500`)).status).toBe(400);
      expect((await fetch(`${base}/api/etf-holdings?symbol=VOO`, { method: "POST" })).status).toBe(405);
      expect((await fetch(`${base}/unrelated`)).status).toBe(404);
    });
  });
});
