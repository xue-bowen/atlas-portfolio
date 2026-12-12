import type { UsdTwrPoint } from "../domain/calculateUsdTwrSeries";
import { useI18n } from "../i18n/useI18n";
import {
  extremes,
  linearScale,
  monthLabel,
  monthTicks,
  niceTicks,
  paddedDomain,
  rebaseBenchmark,
  timeScale,
  type BenchmarkLine,
} from "./chartScale";

const width = 640;
const height = 260;
const left = 54;
const right = 56;
const top = 20;
const bottom = 44;


interface UsdTwrChartProps {
  points: readonly UsdTwrPoint[];
  benchmarks?: readonly BenchmarkLine[];
}

const benchmarkClass: Record<string, string> = {
  IVV: "performance-chart-benchmark-ivv",
  QQQ: "performance-chart-benchmark-qqq",
};

export function UsdTwrChart({ points, benchmarks = [] }: UsdTwrChartProps) {
  const { t } = useI18n();
  if (points.length < 2) return null;

  const firstDate = points[0].date;
  const lastPoint = points.at(-1)!;
  const lastDate = lastPoint.date;
  const lines = benchmarks
    .map((line) => ({ symbol: line.symbol, points: rebaseBenchmark(line) }))
    .filter((line) => line.points.length >= 2);
  const domain = paddedDomain(
    [...points.map((point) => point.growthIndex), ...lines.flatMap((line) => line.points.map((point) => point.index))],
    [100],
  );
  const x = timeScale(firstDate, lastDate, left, width - right);
  const y = linearScale(domain, top, height - bottom);
  const path = (values: readonly { date: string; value: number }[]) =>
    values.map((value) => `${x(value.date).toFixed(2)},${y(value.value).toFixed(2)}`).join(" ");
  const range = extremes(points, (point) => point.growthIndex)!;
  const pointRadius = points.length > 60 ? 1.75 : 3;
  // Keep extreme labels inside the plot and clear of the x axis.
  const labelX = (date: string) => Math.min(Math.max(x(date), left + 28), width - right - 28);
  const belowOrAbove = (pointY: number) => (pointY + 16 > height - bottom - 4 ? pointY - 8 : pointY + 16);

  return (
    <figure className="performance-twr-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={t("chart.twr.aria", { start: firstDate, end: lastDate, value: lastPoint.growthIndex.toFixed(2) })}
      >
        {niceTicks(domain).map((tick) => (
          <g key={`y-${tick}`} className="performance-chart-grid">
            <line x1={left} y1={y(tick)} x2={width - right} y2={y(tick)} />
            <text x={left - 8} y={y(tick) + 4} textAnchor="end">{tick}</text>
          </g>
        ))}
        {monthTicks(firstDate, lastDate).map((date) => (
          <g key={`x-${date}`} className="performance-chart-month">
            <line x1={x(date)} y1={height - bottom} x2={x(date)} y2={height - bottom + 5} />
            <text x={x(date)} y={height - bottom + 17} textAnchor="middle">{monthLabel(date)}</text>
          </g>
        ))}
        <line className="performance-chart-axis" x1={left} y1={height - bottom} x2={width - right} y2={height - bottom} />
        <line className="performance-chart-reference" x1={left} y1={y(100)} x2={width - right} y2={y(100)} />
        {lines.map((line) => (
          <polyline
            key={line.symbol}
            className={`performance-chart-benchmark ${benchmarkClass[line.symbol] ?? ""}`}
            points={path(line.points.map((point) => ({ date: point.date, value: point.index })))}
          />
        ))}
        <polyline
          className="performance-chart-line"
          points={path(points.map((point) => ({ date: point.date, value: point.growthIndex })))}
        />
        {points.map((point) => (
          <circle key={point.date} className="performance-chart-point" cx={x(point.date)} cy={y(point.growthIndex)} r={pointRadius}>
            <title>{`${point.date}: ${point.growthIndex.toFixed(2)}`}</title>
          </circle>
        ))}
        {range.max.date !== lastDate && (
          <text className="performance-chart-extreme" x={labelX(range.max.date)} y={y(range.max.growthIndex) - 8} textAnchor="middle">
            {t("chart.max", { value: range.max.growthIndex.toFixed(1) })}
          </text>
        )}
        {range.min.date !== range.max.date && range.min.date !== lastDate && (
          <text className="performance-chart-extreme" x={labelX(range.min.date)} y={belowOrAbove(y(range.min.growthIndex))} textAnchor="middle">
            {t("chart.min", { value: range.min.growthIndex.toFixed(1) })}
          </text>
        )}
        <text className="performance-chart-last" x={width - right + 6} y={y(lastPoint.growthIndex) + 4} textAnchor="start">
          {lastPoint.growthIndex.toFixed(1)}
        </text>
        <text x={left} y={height - 6} textAnchor="start">{firstDate}</text>
        <text x={width - right} y={height - 6} textAnchor="end">{lastDate}</text>
      </svg>
      <figcaption>
        <span className="performance-chart-legend"><span className="performance-chart-legend-nav" /> {t("chart.twr.legendPortfolio")}</span>
        {lines.map((line) => (
          <span key={line.symbol} className="performance-chart-legend">
            <span className={`performance-chart-legend-benchmark ${benchmarkClass[line.symbol] ?? ""}`} /> {t("chart.twr.legendBenchmark", { symbol: line.symbol })}
          </span>
        ))}
        <details className="disclosure disclosure-inline">
          <summary>{t("disclosure.chart")}</summary>
          <span className="performance-chart-note">
            {t("chart.twr.note")}
          </span>
        </details>
      </figcaption>
    </figure>
  );
}
