export const DEFAULT_PAGE_SIZE = 20;

/** Newest-first copy for display; the source (chronological) array is untouched. */
export function newestFirst<T>(items: readonly T[]): T[] {
  return [...items].reverse();
}

/** Distinct YYYY-MM keys, newest first, with item counts. */
export function monthOptions<T>(
  items: readonly T[],
  date: (item: T) => string,
): { month: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const month = date(item).slice(0, 7);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([month, count]) => ({ month, count }));
}

/**
 * How many rows to render: the requested window, widened to the page that
 * contains `ensureIndex` (e.g. the selected ledger event) so it stays visible.
 */
export function visibleRowCount(
  total: number,
  requested: number,
  pageSize = DEFAULT_PAGE_SIZE,
  ensureIndex?: number,
): number {
  const ensured =
    ensureIndex !== undefined && ensureIndex >= 0
      ? Math.ceil((ensureIndex + 1) / pageSize) * pageSize
      : 0;
  return Math.min(total, Math.max(requested, ensured, Math.min(pageSize, total)));
}

export type PagedWindowAction = "MORE" | "ALL" | "FEWER";

export function nextRequestedCount(
  action: PagedWindowAction,
  shown: number,
  total: number,
  pageSize = DEFAULT_PAGE_SIZE,
): number {
  switch (action) {
    case "MORE":
      return Math.min(total, shown + pageSize);
    case "ALL":
      return total;
    case "FEWER":
      return pageSize;
  }
}
