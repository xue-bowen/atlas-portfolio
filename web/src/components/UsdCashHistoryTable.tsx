import { useState } from "react";
import type { UsdCashTransaction } from "../domain/calculateUsdCashHistory";
import { MonthFilter, PagedListFooter } from "./PagedListControls";
import {
  DEFAULT_PAGE_SIZE,
  monthOptions,
  newestFirst,
  nextRequestedCount,
  visibleRowCount,
} from "./pagedWindow";

interface UsdCashHistoryTableProps {
  /** Chronological history; running balances are already computed in that order. */
  transactions: readonly UsdCashTransaction[];
  formatUsd: (value: number) => string;
  pageSize?: number;
}

export function UsdCashHistoryTable({
  transactions,
  formatUsd,
  pageSize = DEFAULT_PAGE_SIZE,
}: UsdCashHistoryTableProps) {
  const [month, setMonth] = useState("");
  const [requested, setRequested] = useState(pageSize);
  const filtered = newestFirst(transactions).filter(
    (transaction) => !month || transaction.occurredAt.startsWith(month),
  );
  const shown = visibleRowCount(filtered.length, requested, pageSize);

  return (
    <>
      <MonthFilter
        id="cash-history-month"
        value={month}
        options={monthOptions(transactions, (transaction) => transaction.occurredAt)}
        onChange={(next) => {
          setMonth(next);
          setRequested(pageSize);
        }}
      />
      <div className="cash-history-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Description</th>
              <th>Inflow</th>
              <th>Outflow</th>
              <th>Balance</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, shown).map((transaction) => (
              <tr key={transaction.id}>
                <td>{transaction.occurredAt}</td>
                <td>{transaction.eventType}</td>
                <td>{transaction.description}</td>
                <td>{transaction.inflowUsd > 0 ? formatUsd(transaction.inflowUsd) : "—"}</td>
                <td>{transaction.outflowUsd > 0 ? formatUsd(transaction.outflowUsd) : "—"}</td>
                <td>{formatUsd(transaction.balanceUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PagedListFooter
        shown={shown}
        total={filtered.length}
        itemLabel="USD cash movements"
        pageSize={pageSize}
        onChange={(action) => setRequested(nextRequestedCount(action, shown, filtered.length, pageSize))}
      />
    </>
  );
}
