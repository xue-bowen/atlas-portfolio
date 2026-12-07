import type { FxPair, FxRate, FxRateRequest } from "../domain/marketData";
import type { HistoricalFxSource } from "./loadHistoricalValuationInputs";

export interface FxRangeProvider {
  getFxRateRange(pair: FxPair, from: string, to: string): Promise<FxRate[]>;
}

/** Days a range observation may be carried forward (weekends, holidays). */
const MAX_CARRY_FORWARD_DAYS = 7;

function daysBetween(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
}

/**
 * Serves historical FX for a calculation from one range request per currency
 * pair. Dates the range cannot answer (request failed, gap too long) fall back
 * to the per-date source, which keeps the existing cache behaviour.
 */
export class RangeHistoricalFxSource implements HistoricalFxSource {
  private readonly ranges = new Map<string, Promise<FxRate[] | undefined>>();
  private readonly from: string;
  private readonly to: string;
  private readonly rangeProvider: FxRangeProvider;
  private readonly fallback: HistoricalFxSource;

  constructor(
    from: string,
    to: string,
    rangeProvider: FxRangeProvider,
    fallback: HistoricalFxSource,
  ) {
    this.from = from;
    this.to = to;
    this.rangeProvider = rangeProvider;
    this.fallback = fallback;
  }

  private range(pair: FxPair): Promise<FxRate[] | undefined> {
    const key = `${pair.baseCurrency}/${pair.quoteCurrency}`;
    let pending = this.ranges.get(key);
    if (!pending) {
      pending = this.rangeProvider
        .getFxRateRange(pair, this.from, this.to)
        .catch(() => undefined);
      this.ranges.set(key, pending);
    }
    return pending;
  }

  async getFxRate(request: FxRateRequest): Promise<{ rate: FxRate }> {
    const date = request.date;
    if (date && date >= this.from && date <= this.to) {
      const rates = await this.range(request.pair);
      const match = rates?.findLast(
        (rate) => rate.marketTimestamp.slice(0, 10) <= date,
      );
      if (
        match &&
        daysBetween(match.marketTimestamp.slice(0, 10), date) <= MAX_CARRY_FORWARD_DAYS
      ) {
        return { rate: match };
      }
    }
    return this.fallback.getFxRate(request);
  }
}
