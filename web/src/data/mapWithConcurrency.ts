/**
 * Maps items with at most `limit` callbacks in flight, preserving input order
 * in the result. Workers take items in order, so callbacks start in order.
 * Stops scheduling new items once `signal` is aborted and rejects with its reason.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  callback: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal,
): Promise<R[]> {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("Concurrency limit must be a positive integer.");
  }
  const results = new Array<R>(items.length);
  let next = 0;

  async function worker(): Promise<void> {
    while (next < items.length) {
      signal?.throwIfAborted();
      const index = next;
      next += 1;
      results[index] = await callback(items[index], index);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  signal?.throwIfAborted();
  return results;
}
