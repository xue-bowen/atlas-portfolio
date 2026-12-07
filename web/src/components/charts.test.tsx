import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CnyPerformancePoint } from "../domain/calculateCnyPerformanceSeries";
import type { UsdTwrPoint } from "../domain/calculateUsdTwrSeries";
import { monthTicks, niceTicks, paddedDomain, rebaseBenchmark, timeScale } from "./chartScale";
import { CnyNavChart } from "./CnyNavChart";
import { UsdTwrChart } from "./UsdTwrChart";

function twr(date: string, growthIndex: number): UsdTwrPoint {
  return { date, growthIndex, navUsd: growthIndex, netExternalFlowUsd: 0, periodReturn: 0, cumulativeReturn: growthIndex / 100 - 1 };
}

function nav(date: string, navCny: number, contributions: number): CnyPerformancePoint {
  return {
    date, navCny, externalCashContributionsCny: 0, externalWithdrawalsCny: 0, externalInKindContributionsCny: 0,
    netExternalFlowCny: 0, cumulativeExternalCashContributionsCny: contributions, cumulativeExternalWithdrawalsCny: 0,
    cumulativeExternalInKindContributionsCny: 0, cumulativeNetContributionsCny: contributions, totalPnlCny: navCny - contributions,
  };
}

function polylinePoints(markup: string): string[] {
  return [...markup.matchAll(/<polyline[^>]*points="([^"]*)"/g)].map((match) => match[1]);
}

describe("chart scale helpers", () => {
  it("never divides by a zero time or value range", () => {
    expect(timeScale("2026-01-01", "2026-01-01", 0, 100)("2026-01-01")).toBe(50);
    const [low, high] = paddedDomain([100, 100, 100]);
    expect(low).toBeLessThan(100);
    expect(high).toBeGreaterThan(100);
  });

  it("produces round ticks and thinned month ticks", () => {
    expect(niceTicks([92, 168])).toEqual([100, 120, 140, 160]);
    expect(monthTicks("2026-01-15", "2026-04-02")).toEqual(["2026-02-01", "2026-03-01", "2026-04-01"]);
    expect(monthTicks("2025-01-15", "2026-12-31", 6).length).toBeLessThanOrEqual(6);
  });

  it("rebases a benchmark to 100", () => {
    expect(rebaseBenchmark({ symbol: "IVV", series: [{ date: "a", adjustedCloseUsd: 50 }, { date: "b", adjustedCloseUsd: 60 }] }))
      .toEqual([{ date: "a", index: 100 }, { date: "b", index: 120 }]);
  });
});

describe("UsdTwrChart", () => {
  it("renders the line, a point per close, axes and min/max/last labels", () => {
    const points = [twr("2026-01-02", 100), twr("2026-02-06", 95), twr("2026-03-06", 112), twr("2026-04-03", 108)];
    const markup = renderToStaticMarkup(<UsdTwrChart points={points} />);
    expect(polylinePoints(markup)).toHaveLength(1);
    expect(polylinePoints(markup)[0]).not.toMatch(/NaN|Infinity/);
    expect(markup.match(/<circle/g)).toHaveLength(4);
    expect(markup).toContain("max 112.0");
    expect(markup).toContain("min 95.0");
    expect(markup).toContain(">108.0<");
    expect(markup).toContain(">2026-02<");
    expect(markup).toContain("performance-chart-grid");
  });

  it("draws IVV/QQQ comparison lines when adjusted series exist", () => {
    const points = [twr("2026-01-02", 100), twr("2026-01-09", 104)];
    const markup = renderToStaticMarkup(<UsdTwrChart points={points} benchmarks={[
      { symbol: "IVV", series: [{ date: "2026-01-02", adjustedCloseUsd: 500 }, { date: "2026-01-09", adjustedCloseUsd: 510 }] },
      { symbol: "QQQ", series: [{ date: "2026-01-02", adjustedCloseUsd: 400 }] },
    ]} />);
    expect(polylinePoints(markup)).toHaveLength(2);
    expect(markup).toContain("performance-chart-benchmark-ivv");
    expect(markup).not.toContain("performance-chart-benchmark-qqq");
    expect(markup).toContain("IVV (adjusted)");
  });

  it("handles a flat series and too few points", () => {
    const flat = renderToStaticMarkup(<UsdTwrChart points={[twr("2026-01-02", 100), twr("2026-01-09", 100)]} />);
    expect(polylinePoints(flat)[0]).not.toMatch(/NaN|Infinity/);
    expect(renderToStaticMarkup(<UsdTwrChart points={[twr("2026-01-02", 100)]} />)).toBe("");
  });
});

describe("CnyNavChart", () => {
  const points = [nav("2026-01-02", 7000, 7000), nav("2026-02-06", 7700, 7000), nav("2026-03-06", 15000, 14000)];

  it("renders value and contribution lines with finite coordinates", () => {
    const markup = renderToStaticMarkup(<CnyNavChart points={points} />);
    const lines = polylinePoints(markup);
    expect(lines).toHaveLength(2);
    lines.forEach((line) => expect(line).not.toMatch(/NaN|Infinity/));
    expect(markup.match(/<circle/g)).toHaveLength(3);
  });

  it("can hide contributions for a range that starts mid-history", () => {
    const markup = renderToStaticMarkup(<CnyNavChart points={points} showContributions={false} />);
    expect(polylinePoints(markup)).toHaveLength(1);
    expect(markup).toContain("Net contributions are hidden");
  });

  it("returns nothing for fewer than two points", () => {
    expect(renderToStaticMarkup(<CnyNavChart points={[points[0]]} />)).toBe("");
  });
});
