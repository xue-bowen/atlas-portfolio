import type { CnyPerformancePoint } from "../domain/calculateCnyPerformanceSeries";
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
const cny = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" });
const compactCny = new Intl.NumberFormat("zh-CN", {
  style: "currency",
  currency: "CNY",
  notation: "compact",
  maximumFractionDigits: 1,
});

interface CnyNavChartProps {
  points: readonly CnyPerformancePoint[];
  /** Hide the net-contribution line when the series does not start at the first ledger date. */
  showContributions?: boolean;
}

export function CnyNavChart({ points, showContributions = true }: CnyNavChartProps) {
  if (points.length < 2) return null;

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

  return (
    <figure className="performance-twr-chart performance-nav-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`CNY portfolio value${showContributions ? " and cumulative net contributions" : ""} from ${firstDate} to ${lastDate}. Ending value ${cny.format(lastPoint.navCny)}${showContributions ? `; ending net contributions ${cny.format(lastPoint.cumulativeNetContributionsCny)}` : ""}.`}
      >
        {niceTicks(domain).map((tick) => (
          <g key={`y-${tick}`} className="performance-chart-grid">
            <line x1={left} y1={y(tick)} x2={width - right} y2={y(tick)} />
            <text x={left - 8} y={y(tick) + 4} textAnchor="end">{compactCny.format(tick)}</text>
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
            <title>{`${point.date}: NAV ${cny.format(point.navCny)}${showContributions ? `; net contributions ${cny.format(point.cumulativeNetContributionsCny)}` : ""}`}</title>
          </circle>
        ))}
        <text className="performance-chart-extreme" x={x(range.max.date)} y={y(range.max.navCny) - 8} textAnchor="middle">
          {`max ${compactCny.format(range.max.navCny)}`}
        </text>
        {range.min.date !== range.max.date && (
          <text className="performance-chart-extreme" x={x(range.min.date)} y={y(range.min.navCny) + 16} textAnchor="middle">
            {`min ${compactCny.format(range.min.navCny)}`}
          </text>
        )}
        <text className="performance-chart-last" x={width - right + 6} y={y(lastPoint.navCny) + 4} textAnchor="start">
          {compactCny.format(lastPoint.navCny)}
        </text>
        <text x={left} y={height - 6} textAnchor="start">{firstDate}</text>
        <text x={width - right} y={height - 6} textAnchor="end">{lastDate}</text>
      </svg>
      <figcaption>
        <span className="performance-chart-legend"><span className="performance-chart-legend-nav" /> Portfolio value</span>
        {showContributions && (
          <span className="performance-chart-legend"><span className="performance-chart-legend-contributions" /> Net contributions</span>
        )}
        <span className="performance-chart-note">
          {firstDate} to {lastDate} · Ending value {cny.format(lastPoint.navCny)}
          {showContributions && ` · Net contributions ${cny.format(lastPoint.cumulativeNetContributionsCny)}`}
        </span>
        <span className="performance-chart-note">
          {showContributions
            ? "CNY amounts at completed closes; deposits and withdrawals change value, so this line is not an investment return."
            : "Net contributions are hidden because this range starts after the first ledger date."}
        </span>
      </figcaption>
    </figure>
  );
}
