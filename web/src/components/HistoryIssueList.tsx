import type { ValuationIssueGroup } from "../domain/historicalValuationCoverage";
import { useI18n } from "../i18n/useI18n";

interface HistoryIssueListProps {
  groups: readonly ValuationIssueGroup[];
  limit?: number;
}

/** One line per kind+symbol instead of one line per date. */
export function HistoryIssueList({ groups, limit = 5 }: HistoryIssueListProps) {
  const { t, tRef } = useI18n();
  return (
    <>
      <ul className="performance-issue-list">
        {groups.slice(0, limit).map((group) => (
          <li key={`${group.kind}:${group.symbol ?? ""}`}>
            <strong>
              {group.kind === "OPTION_MARK" ? t("options.history.markMissing") : t(`issues.kind.${group.kind}`)}
              {group.symbol ? ` · ${group.symbol}` : ""}
            </strong>
            {" — "}
            {group.dateCount === 1
              ? t("issues.onDate", { date: group.firstDate })
              : t("issues.dateRange", { count: group.dateCount, start: group.firstDate, end: group.lastDate })}
            {group.kind !== "SECURITY_PROFILE" && <span className="performance-issue-detail">{group.detail ? tRef(group.detail) : group.message}</span>}
            {group.kind === "SECURITY_PROFILE" && (
              <>
                {" · "}
                <a href="#security-profiles">{t("issues.openProfiles")}</a>
              </>
            )}
          </li>
        ))}
      </ul>
      {groups.length > limit && <p>{t("issues.more", { count: groups.length - limit })}</p>}
    </>
  );
}
