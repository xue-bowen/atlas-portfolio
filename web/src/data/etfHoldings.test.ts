import { describe, expect, it } from "vitest";
import { etfHoldingsEndpointFromBridge } from "./etfHoldings";

describe("etfHoldingsEndpointFromBridge", () => {
  it("reuses the Yahoo Worker origin and the local Vite path", () => {
    expect(etfHoldingsEndpointFromBridge("/api/yahoo-chart", true)).toBe("/api/etf-holdings");
    expect(etfHoldingsEndpointFromBridge(
      "https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/yahoo-chart",
    )).toBe("https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/etf-holdings");
    expect(etfHoldingsEndpointFromBridge("", false)).toBe("");
    expect(etfHoldingsEndpointFromBridge("", true)).toBe("/api/etf-holdings");
  });
});
