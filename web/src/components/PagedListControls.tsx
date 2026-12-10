import type { MessageKey } from "../i18n/messages";
import { useI18n } from "../i18n/useI18n";
import { DEFAULT_PAGE_SIZE, type PagedWindowAction } from "./pagedWindow";

interface PagedListFooterProps {
  shown: number;
  total: number;
  /** A message with `{shown}` and `{total}`, e.g. "Showing {shown} of {total} transactions". */
  summaryKey: MessageKey;
  pageSize?: number;
  onChange: (action: PagedWindowAction) => void;
}

export function PagedListFooter({
  shown,
  total,
  summaryKey,
  pageSize = DEFAULT_PAGE_SIZE,
  onChange,
}: PagedListFooterProps) {
  const { t } = useI18n();
  if (total <= pageSize) return null;
  const remaining = total - shown;
  return (
    <div className="paged-list-footer">
      <span aria-live="polite">
        {t(summaryKey, { shown, total })}
      </span>
      {remaining > 0 && (
        <>
          <button type="button" onClick={() => onChange("MORE")}>
            {t("paged.showMore", { count: Math.min(pageSize, remaining) })}
          </button>
          <button type="button" onClick={() => onChange("ALL")}>
            {t("paged.showAll")}
          </button>
        </>
      )}
      {shown > pageSize && (
        <button type="button" onClick={() => onChange("FEWER")}>
          {t("paged.showFewer")}
        </button>
      )}
    </div>
  );
}

interface MonthFilterProps {
  id: string;
  value: string;
  options: readonly { month: string; count: number }[];
  onChange: (month: string) => void;
}

export function MonthFilter({ id, value, options, onChange }: MonthFilterProps) {
  const { t } = useI18n();
  if (options.length < 2) return null;
  return (
    <label className="paged-list-filter" htmlFor={id}>
      {t("paged.month")}
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t("paged.allMonths")}</option>
        {options.map((option) => (
          <option key={option.month} value={option.month}>
            {option.month} ({option.count})
          </option>
        ))}
      </select>
    </label>
  );
}
