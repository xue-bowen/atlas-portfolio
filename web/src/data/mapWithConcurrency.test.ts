import { describe, expect, it } from "vitest";
import { mapWithConcurrency } from "./mapWithConcurrency";

describe("mapWithConcurrency", () => {
  it("bounds in-flight callbacks and preserves order", async () => {
    let inFlight = 0;
    let peak = 0;
    const started: number[] = [];
    const result = await mapWithConcurrency([5, 1, 4, 2, 3, 0], 2, async (value, index) => {
      started.push(index);
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, value));
      inFlight -= 1;
      return value * 10;
    });
    expect(result).toEqual([50, 10, 40, 20, 30, 0]);
    expect(peak).toBe(2);
    expect(started).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("stops scheduling after abort", async () => {
    const controller = new AbortController();
    const seen: number[] = [];
    await expect(mapWithConcurrency([1, 2, 3, 4], 1, async (value) => {
      seen.push(value);
      if (value === 2) controller.abort(new Error("cancelled"));
      return value;
    }, controller.signal)).rejects.toThrow("cancelled");
    expect(seen).toEqual([1, 2]);
  });

  it("rejects an invalid limit and handles empty input", async () => {
    await expect(mapWithConcurrency([1], 0, async (value) => value)).rejects.toThrow(/positive/);
    await expect(mapWithConcurrency([], 3, async (value) => value)).resolves.toEqual([]);
  });
});
