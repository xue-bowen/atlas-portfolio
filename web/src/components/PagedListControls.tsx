import { DEFAULT_PAGE_SIZE, type PagedWindowAction } from "./pagedWindow";

interface PagedListFooterProps {
  shown: number;
  total: number;
  itemLabel: string;
  pageSize?: number;
  onChange: (action: PagedWindowAction) => void;
}

export function PagedListFooter({
  shown,
  total,
  itemLabel,
  pageSize = DEFAULT_PAGE_SIZE,
  onChange,
}: PagedListFooterProps) {
  if (total <= pageSize) return null;
  const remaining = total - shown;
  return (
    <div className="paged-list-footer">
      <span aria-live="polite">
        Showing {shown} of {total} {itemLabel}
      </span>
      {remaining > 0 && (
        <>
          <button type="button" onClick={() => onChange("MORE")}>
            Show {Math.min(pageSize, remaining)} more
          </button>
          <button type="button" onClick={() => onChange("ALL")}>
            Show all
          </button>
        </>
      )}
      {shown > pageSize && (
        <button type="button" onClick={() => onChange("FEWER")}>
          Show fewer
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
  if (options.length < 2) return null;
  return (
    <label className="paged-list-filter" htmlFor={id}>
      Month
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">All months</option>
        {options.map((option) => (
          <option key={option.month} value={option.month}>
            {option.month} ({option.count})
          </option>
        ))}
      </select>
    </label>
  );
}
