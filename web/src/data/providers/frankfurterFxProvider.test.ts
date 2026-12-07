import { describe, expect, it, vi } from "vitest";
import { FrankfurterFxProvider } from "./frankfurterFxProvider";

const pair = { baseCurrency: "USD", quoteCurrency: "CNY" } as const;
const now = () => new Date("2026-03-01T00:00:00.000Z");

describe("FrankfurterFxProvider.getFxRateRange", () => {
  it("requests the whole range once and returns ordered rates", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify([
      { date: "2026-01-03", base: "USD", quote: "CNY", rate: 7.2 },
      { date: "2026-01-02", base: "USD", quote: "CNY", rate: 7.1 },
      { date: "2026-01-02", base: "EUR", quote: "CNY", rate: 8 },
    ])));
    const provider = new FrankfurterFxProvider(fetcher, now);
    const rates = await provider.getFxRateRange(pair, "2026-01-02", "2026-01-03");

    expect(fetcher).toHaveBeenCalledTimes(1);
    const url = new URL(String((fetcher.mock.calls as unknown[][])[0][0]));
    expect(url.searchParams.get("from")).toBe("2026-01-02");
    expect(url.searchParams.get("to")).toBe("2026-01-03");
    expect(url.searchParams.get("base")).toBe("USD");
    expect(rates.map((rate) => [rate.marketTimestamp.slice(0, 10), rate.rate])).toEqual([
      ["2026-01-02", 7.1],
      ["2026-01-03", 7.2],
    ]);
    expect(rates[0]).toMatchObject({ kind: "FX_RATE", pair, provider: "frankfurter-v2" });
  });

  it("maps HTTP failures and rejects unordered ranges", async () => {
    const limited = new FrankfurterFxProvider(vi.fn(async () => new Response("busy", { status: 429 })), now);
    await expect(limited.getFxRateRange(pair, "2026-01-02", "2026-01-03")).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(limited.getFxRateRange(pair, "2026-01-03", "2026-01-02")).rejects.toMatchObject({ code: "NOT_SUPPORTED" });
  });
});
