import type { Connect } from "vite";
import {
  ETF_HOLDINGS_CACHE_SECONDS,
  EtfHoldingsRequestError,
  fetchEtfHoldingsJson,
  loadEtfHoldingsSnapshot,
  parseEtfHoldingsQuery,
  type EtfHoldingsSnapshot,
} from "./etfHoldingsRequest.ts";

interface CachedSnapshot {
  snapshot: EtfHoldingsSnapshot;
  expires: number;
}

/** Fixed upstreams: this endpoint cannot proxy arbitrary URLs. */
export function createEtfHoldingsMiddleware(
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
): Connect.NextHandleFunction {
  const cache = new Map<string, CachedSnapshot>();
  return async (request, response, next) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname !== "/api/etf-holdings") return next();
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Cache-Control", "no-store");
    const fail = (status: number, message: string) => {
      response.statusCode = status;
      response.end(JSON.stringify({ error: message }));
    };
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      return fail(405, "Only GET is supported.");
    }
    try {
      const query = parseEtfHoldingsQuery(url.searchParams);
      const cached = cache.get(query.symbol);
      const snapshot = cached && cached.expires > now()
        ? cached.snapshot
        : await loadEtfHoldingsSnapshot(query.symbol, fetcher);
      if (!cached || cached.expires <= now()) {
        cache.set(query.symbol, { snapshot, expires: now() + ETF_HOLDINGS_CACHE_SECONDS * 1000 });
      }
      response.statusCode = 200;
      response.end(await fetchEtfHoldingsJson(query, fetcher, snapshot));
    } catch (error) {
      fail(
        error instanceof EtfHoldingsRequestError ? error.status : 502,
        error instanceof EtfHoldingsRequestError ? error.message : "Unable to fetch ETF holdings.",
      );
    }
  };
}
