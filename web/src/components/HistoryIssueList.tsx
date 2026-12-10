import { useI18n } from "../i18n/useI18n";
import type { ValuationIssueGroup } from "../domain/historicalValuationCoverage";

const kindLabels: Record<string, string> = {
  SECURITY_PROFILE: "Security profile missing",
  SECURITY_QUOTE: "Closing price unavailable",
  USD_CNY: "USD/CNY rate unavailable",
  HKD_CNY: "HKD/CNY rate unavailable",
};

interface HistoryIssueListProps {
  groups: readonly ValuationIssueGroup[];
  limit?: number;
}

/** One line per kind+symbol instead of one line per date. */
export function HistoryIssueList({ groups, limit = 5 }: HistoryIssueListProps) {
  const { t } = useI18n();
  return (
    <>
      <ul className="performance-issue-list">
        {groups.slice(0, limit).map((group) => (
          <li key={`${group.kind}:${group.symbol ?? ""}`}>
            <strong>
              {group.kind === "OPTION_MARK" ? t("options.history.markMissing") : kindLabels[group.kind] ?? group.kind}
              {group.symbol ? ` · ${group.symbol}` : ""}
            </strong>
            {" — "}
            {group.dateCount === 1
              ? `on ${group.firstDate}`
              : `${group.dateCount} closes, ${group.firstDate} to ${group.lastDate}`}
            {group.kind !== "SECURITY_PROFILE" && <span className="performance-issue-detail">{group.message}</span>}
            {group.kind === "SECURITY_PROFILE" && (
              <>
                {" · "}
                <a href="#security-profiles">Open Security profiles</a>
              </>
            )}
          </li>
        ))}
      </ul>
      {groups.length > limit && <p>{groups.length - limit} more issue types.</p>}
    </>
  );
}
