/** Small, dependency-free helpers shared by the SVG performance charts. */

const DAY_MS = 86_400_000;

export function dateTime(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

/** Maps calendar dates to x; a single-day range is centred instead of dividing by zero. */
export function timeScale(firstDate: string, lastDate: string, left: number, right: number) {
  const first = dateTime(firstDate);
  const range = dateTime(lastDate) - first;
  return (date: string) =>
    range > 0 ? left + ((dateTime(date) - first) / range) * (right - left) : (left + right) / 2;
}

/** Value domain padded by 10%; a flat series gets a visible band around its value. */
export function paddedDomain(values: readonly number[], include: readonly number[] = []): [number, number] {
  const finite = [...values, ...include].filter(Number.isFinite);
  if (finite.length === 0) return [0, 1];
  const lowest = Math.min(...finite);
  const highest = Math.max(...finite);
  const spread = highest - lowest;
  if (spread === 0) {
    const pad = Math.max(Math.abs(highest) * 0.05, 1);
    return [lowest - pad, highest + pad];
  }
  return [lowest - spread * 0.1, highest + spread * 0.1];
}

export function linearScale([low, high]: [number, number], top: number, bottom: number) {
  return (value: number) => top + ((high - value) / (high - low)) * (bottom - top);
}

/** About `count` round tick values (1/2/5 × 10^n) inside the domain. */
export function niceTicks([low, high]: [number, number], count = 4): number[] {
  if (!(high > low) || !Number.isFinite(low) || !Number.isFinite(high)) return [];
  const raw = (high - low) / Math.max(count, 1);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((factor) => factor * magnitude).find((value) => value >= raw)!;
  const ticks: number[] = [];
  for (let value = Math.ceil(low / step) * step; value <= high + step * 1e-9; value += step) {
    ticks.push(Number(value.toPrecision(12)));
  }
  return ticks;
}

/** First-of-month dates strictly inside the range, thinned to at most `maxTicks`. */
export function monthTicks(firstDate: string, lastDate: string, maxTicks = 6): string[] {
  const months: string[] = [];
  const start = new Date(dateTime(firstDate));
  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const end = dateTime(lastDate);
  while (cursor.getTime() < end) {
    months.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  if (months.length <= maxTicks) return months;
  const step = Math.ceil(months.length / maxTicks);
  return months.filter((_, index) => index % step === 0);
}

export function monthLabel(date: string): string {
  return date.slice(0, 7);
}

export function extremes<T>(items: readonly T[], value: (item: T) => number): { min: T; max: T } | undefined {
  if (items.length === 0) return undefined;
  let min = items[0];
  let max = items[0];
  for (const item of items) {
    if (value(item) < value(min)) min = item;
    if (value(item) > value(max)) max = item;
  }
  return { min, max };
}

export function daysBetween(firstDate: string, lastDate: string): number {
  return Math.round((dateTime(lastDate) - dateTime(firstDate)) / DAY_MS);
}

export interface BenchmarkLine {
  symbol: string;
  series: readonly { date: string; adjustedCloseUsd: number }[];
}

/** Rebases a benchmark series to 100 at its first observation. */
export function rebaseBenchmark(line: BenchmarkLine): { date: string; index: number }[] {
  const base = line.series[0]?.adjustedCloseUsd;
  if (!base || !Number.isFinite(base) || base <= 0) return [];
  return line.series.map((point) => ({ date: point.date, index: (100 * point.adjustedCloseUsd) / base }));
}

