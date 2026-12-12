import type { CnyPerformancePoint } from "../domain/calculateCnyPerformanceSeries";
import { useI18n } from "../i18n/useI18n";
import {
  extremes,
  linearScale,
  monthLabel,
  monthTicks,
  niceTicks,
  paddedDomain,
  timeScale,
} from "./chartScale";

const width = 640;
const height = 260;
const left = 64;
const right = 64;
const top = 20;
const bottom = 44;

interface CnyNavChartProps {
  points: readonly CnyPerformancePoint[];
  /** Hide the net-contribution line when the series does not start at the first ledger date. */
  showContributions?: boolean;
}

export function CnyNavChart({ points, showContributions = true }: CnyNavChartProps) {
  const { t, fmt } = useI18n();
  if (points.length < 2) return null;

  const cny = (value: number) => fmt.money(value, "CNY");
  const compactCny = (value: number) => fmt.compactMoney(value, "CNY");

  const firstDate = points[0].date;
  const lastPoint = points.at(-1)!;
  const lastDate = lastPoint.date;
  const values = points.flatMap((point) =>
    showContributions ? [point.navCny, point.cumulativeNetContributionsCny] : [point.navCny],
  );
  const domain = paddedDomain(values, [0]);
  const x = timeScale(firstDate, lastDate, left, width - right);
  const y = linearScale(domain, top, height - bottom);
  const line = (value: (point: CnyPerformancePoint) => number) =>
    points.map((point) => `${x(point.date).toFixed(2)},${y(value(point)).toFixed(2)}`).join(" ");
  const range = extremes(points, (point) => point.navCny)!;
  const pointRadius = points.length > 60 ? 1.75 : 3;
  // Keep extreme labels inside the plot and clear of the x axis.
  const labelX = (date: string) => Math.min(Math.max(x(date), left + 28), width - right - 28);
  const belowOrAbove = (pointY: number) => (pointY + 16 > height - bottom - 4 ? pointY - 8 : pointY + 16);

  return (
    <figure className="performance-twr-chart performance-nav-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={t(showContributions ? "chart.nav.ariaWithContributions" : "chart.nav.aria", {
          start: firstDate,
          end: lastDate,
          value: cny(lastPoint.navCny),
          contributions: cny(lastPoint.cumulativeNetContributionsCny),
        })}
      >
        {niceTicks(domain).map((tick) => (
          <g key={`y-${tick}`} className="performance-chart-grid">
            <line x1={left} y1={y(tick)} x2={width - right} y2={y(tick)} />
            <text x={left - 8} y={y(tick) + 4} textAnchor="end">{compactCny(tick)}</text>
          </g>
        ))}
        {monthTicks(firstDate, lastDate).map((date) => (
          <g key={`x-${date}`} className="performance-chart-month">
            <line x1={x(date)} y1={height - bottom} x2={x(date)} y2={height - bottom + 5} />
            <text x={x(date)} y={height - bottom + 17} textAnchor="middle">{monthLabel(date)}</text>
          </g>
        ))}
        <line className="performance-chart-axis" x1={left} y1={height - bottom} x2={width - right} y2={height - bottom} />
        <polyline className="performance-chart-line" points={line((point) => point.navCny)} />
        {showContributions && (
          <polyline className="performance-chart-contributions" points={line((point) => point.cumulativeNetContributionsCny)} />
        )}
        {points.map((point) => (
          <circle key={point.date} className="performance-chart-point" cx={x(point.date)} cy={y(point.navCny)} r={pointRadius}>
            <title>
              {t(showContributions ? "chart.nav.pointWithContributions" : "chart.nav.point", {
                date: point.date,
                value: cny(point.navCny),
                contributions: cny(point.cumulativeNetContributionsCny),
              })}
            </title>
          </circle>
        ))}
        {range.max.date !== lastDate && (
          <text className="performance-chart-extreme" x={labelX(range.max.date)} y={y(range.max.navCny) - 8} textAnchor="middle">
            {t("chart.max", { value: compactCny(range.max.navCny) })}
          </text>
        )}
        {range.min.date !== range.max.date && range.min.date !== lastDate && (
          <text className="performance-chart-extreme" x={labelX(range.min.date)} y={belowOrAbove(y(range.min.navCny))} textAnchor="middle">
            {t("chart.min", { value: compactCny(range.min.navCny) })}
          </text>
        )}
        <text className="performance-chart-last" x={width - right + 6} y={y(lastPoint.navCny) + 4} textAnchor="start">
          {compactCny(lastPoint.navCny)}
        </text>
        <text x={left} y={height - 6} textAnchor="start">{firstDate}</text>
        <text x={width - right} y={height - 6} textAnchor="end">{lastDate}</text>
      </svg>
      <figcaption>
        <span className="performance-chart-legend"><span className="performance-chart-legend-nav" /> {t("chart.nav.legendValue")}</span>
        {showContributions && (
          <span className="performance-chart-legend"><span className="performance-chart-legend-contributions" /> {t("chart.nav.legendContributions")}</span>
        )}
        <span className="performance-chart-note">
          {t(showContributions ? "chart.nav.summaryWithContributions" : "chart.nav.summary", {
            start: firstDate,
            end: lastDate,
            value: cny(lastPoint.navCny),
            contributions: cny(lastPoint.cumulativeNetContributionsCny),
          })}
        </span>
        <details className="disclosure disclosure-inline">
          <summary>{t("disclosure.chart")}</summary>
          <span className="performance-chart-note">
            {t(showContributions ? "chart.nav.note" : "chart.nav.contributionsHidden")}
          </span>
        </details>
      </figcaption>
    </figure>
  );
}
