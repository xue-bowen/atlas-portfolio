import { useEffect, useRef, useState } from "react";
import {
  fetchEtfHoldingsPage,
  type EtfHoldingsPage,
  type EtfWeightSlice,
} from "../data/etfHoldings";
import { useI18n } from "../i18n/useI18n";

const PAGE_SIZE = 20;

interface EtfHoldingsPanelProps {
  symbol: string;
  endpoint: string;
}

function formatWeight(value: number): string {
  return `${value.toFixed(2)}%`;
}

function compactSlices(slices: readonly EtfWeightSlice[], limit = 8): EtfWeightSlice[] {
  if (slices.length <= limit) return [...slices];
  const head = slices.slice(0, limit);
  const rest = slices.slice(limit).reduce((sum, slice) => sum + slice.weightPercent, 0);
  return rest > 0 ? [...head, { name: "", weightPercent: rest }] : head;
}

export function EtfHoldingsPanel({ symbol, endpoint }: EtfHoldingsPanelProps) {
  const { t, fmt } = useI18n();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState<EtfHoldingsPage | null>(null);
  const [rows, setRows] = useState<EtfHoldingsPage["holdings"]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadMoreLock = useRef(false);
  const requestId = useRef(0);

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedQuery(query.trim()), 200);
    return () => window.clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    requestId.current += 1;
    loadMoreLock.current = false;
    void fetchEtfHoldingsPage(endpoint, {
      symbol,
      start: 1,
      count: PAGE_SIZE,
      query: debouncedQuery || undefined,
    }).then((result) => {
      if (cancelled) return;
      setLoadingMore(false);
      setPage(result);
      setRows(result.holdings);
      setStatus("ready");
    }).catch(() => {
      if (cancelled) return;
      setLoadingMore(false);
      setPage(null);
      setRows([]);
      setStatus("error");
      setError(endpoint ? t("positions.etfHoldingsError") : t("positions.etfHoldingsUnconfigured"));
    });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, endpoint, reloadToken, symbol, t]);

  async function loadMore() {
    if (!page || loadMoreLock.current) return;
    loadMoreLock.current = true;
    setLoadingMore(true);
    const activeRequest = requestId.current;
    try {
      const next = await fetchEtfHoldingsPage(endpoint, {
        symbol,
        start: rows.length + 1,
        count: PAGE_SIZE,
        query: debouncedQuery || undefined,
      });
      if (activeRequest !== requestId.current) return;
      setPage(next);
      setRows((current) => {
        const seen = new Set(current.map((row) => `${row.rank}:${row.ticker ?? ""}:${row.name}`));
        return [...current, ...next.holdings.filter((row) => !seen.has(`${row.rank}:${row.ticker ?? ""}:${row.name}`))];
      });
    } finally {
      if (activeRequest === requestId.current) {
        loadMoreLock.current = false;
        setLoadingMore(false);
      }
    }
  }

  const sectors = compactSlices(page?.sectors ?? []);
  const countries = compactSlices(page?.countries ?? []);
  const remaining = page ? Math.max(0, page.matchedHoldings - rows.length) : 0;

  return (
    <div className="etf-holdings" data-testid={`etf-holdings-${symbol}`}>
      {status === "loading" && <p className="holding-activity-empty">{t("positions.etfHoldingsLoading")}</p>}
      {status === "error" && (
        <div className="etf-holdings-error">
          <p className="holding-activity-empty">{error}</p>
          <button type="button" onClick={() => {
            setStatus("loading");
            setError(null);
            setReloadToken((value) => value + 1);
          }}>
            {t("positions.etfHoldingsRetry")}
          </button>
        </div>
      )}
      {status === "ready" && page && (
        <>
          <dl className="etf-holdings-meta">
            {page.fundName && (
              <div>
                <dt>{t("positions.etfFundName")}</dt>
                <dd>{page.fundName}</dd>
              </div>
            )}
            <div>
              <dt>{t("positions.etfExpenseRatio")}</dt>
              <dd>
                {page.expenseRatioPercent === null
                  ? t("common.unavailable")
                  : fmt.percent(page.expenseRatioPercent / 100)}
              </dd>
            </div>
            <div>
              <dt>{t("positions.etfHoldingsCount")}</dt>
              <dd>{fmt.number(page.totalHoldings)}</dd>
            </div>
            <div>
              <dt>{t("positions.etfAsOf")}</dt>
              <dd>{page.asOfDate ?? t("common.unavailable")}</dd>
            </div>
            <div>
              <dt>{t("positions.etfSource")}</dt>
              <dd>{page.source}</dd>
            </div>
          </dl>
          {sectors.length > 0 && (
            <WeightBreakdown
              heading={t("positions.etfSectors")}
              slices={sectors}
              otherLabel={t("positions.etfOther")}
            />
          )}
          {countries.length > 0 && (
            <WeightBreakdown
              heading={t("positions.etfCountries")}
              slices={countries}
              otherLabel={t("positions.etfOther")}
            />
          )}
          <label className="etf-holdings-search">
            {t("positions.etfSearch")}
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("positions.etfSearchPlaceholder")}
            />
          </label>
          {rows.length === 0 ? (
            <p className="holding-activity-empty">{t("positions.etfHoldingsEmpty")}</p>
          ) : (
            <div className="etf-holdings-table-wrap">
              <table className="etf-holdings-table">
                <thead>
                  <tr>
                    <th scope="col">{t("positions.etfRank")}</th>
                    <th scope="col">{t("common.symbol")}</th>
                    <th scope="col">{t("positions.etfName")}</th>
                    <th scope="col">{t("positions.etfWeight")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={`${row.rank}-${row.ticker ?? row.name}`}>
                      <td>{row.rank}</td>
                      <td>{row.ticker ?? "—"}</td>
                      <td>{row.name}</td>
                      <td>{formatWeight(row.weightPercent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="paged-list-footer">
            <span aria-live="polite">
              {t("positions.etfShowing", { shown: rows.length, total: page.matchedHoldings })}
            </span>
            {remaining > 0 && (
              <button type="button" disabled={loadingMore} onClick={() => void loadMore()}>
                {t("paged.showMore", { count: Math.min(PAGE_SIZE, remaining) })}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function WeightBreakdown({
  heading,
  slices,
  otherLabel,
}: {
  heading: string;
  slices: readonly EtfWeightSlice[];
  otherLabel: string;
}) {
  const max = Math.max(...slices.map((slice) => slice.weightPercent), 1);
  return (
    <div className="etf-weight-block">
      <p className="etf-weight-heading">{heading}</p>
      <ul className="etf-weight-list">
        {slices.map((slice) => (
          <li key={slice.name || otherLabel}>
            <span className="etf-weight-name">{slice.name || otherLabel}</span>
            <span className="etf-weight-bar" aria-hidden="true">
              <span style={{ width: `${Math.max(4, (slice.weightPercent / max) * 100)}%` }} />
            </span>
            <span className="etf-weight-value">{formatWeight(slice.weightPercent)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
