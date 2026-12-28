"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { useI18n } from "@/lib/i18n/LanguageProvider";
import type { MessageKey } from "@/lib/i18n/messages/en";
import type { Backtest, BacktestPoint } from "@/lib/market/backtest";

type BacktestChartProps = {
  backtest: Backtest | null;
  isLoading?: boolean;
};

const HEIGHT = 280;
const MARGIN = { top: 12, right: 12, bottom: 28, left: 48 };
const TOOLTIP_WIDTH = 216;
const PORTFOLIO_COLOR = "var(--chart-portfolio)";
const BENCHMARK_COLOR = "var(--chart-benchmark)";

const EMPTY_TEXT: Record<Exclude<Backtest["status"], "ok">, MessageKey> = {
  no_holdings: "backtestNoHoldings",
  no_benchmark: "backtestNoBenchmark",
  no_history: "backtestNoHistory",
};

function formatSigned(value: number, digits = 1): string {
  const text = (value * 100).toFixed(digits);
  if (Number(text) === 0) return (0).toFixed(digits);
  return value > 0 ? `+${text}` : text;
}

function formatPct(value: number): string {
  return `${formatSigned(value)}%`;
}

/** Round steps (1, 2, 5 × 10ⁿ) that cover the range in about five lines. */
function yTicks(min: number, max: number): number[] {
  const rough = (max - min) / 4 || 0.01;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step =
    ([1, 2, 5, 10].find((factor) => factor * magnitude >= rough) ?? 10) *
    magnitude;
  const first = Math.floor(min / step);
  const last = Math.ceil(max / step);
  return Array.from(
    { length: last - first + 1 },
    (_, index) => (first + index) * step
  );
}

/** Index of the first trading day of each month. */
function monthStarts(points: BacktestPoint[]): number[] {
  return points.flatMap((point, index) =>
    index > 0 && point.date.slice(0, 7) !== points[index - 1].date.slice(0, 7)
      ? [index]
      : []
  );
}

function LineKey({ color }: { color: string }) {
  return (
    <span
      aria-hidden
      className="inline-block h-0.5 w-4 shrink-0 rounded-full"
      style={{ background: color }}
    />
  );
}

export default function BacktestChart({
  backtest,
  isLoading = false,
}: BacktestChartProps) {
  const { t } = useI18n();
  const points = backtest?.points ?? [];

  let message: string | null = null;
  if (!backtest) message = t(isLoading ? "backtestLoading" : "backtestFailed");
  else if (backtest.status !== "ok") message = t(EMPTY_TEXT[backtest.status]);

  return (
    <section className="mb-8 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-md">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-2xl font-semibold text-[var(--accent)]">
          {t("backtestTitle")}
        </h2>
        {points.length > 0 && (
          <p className="text-xs text-[var(--muted)]">
            {t("backtestPeriod", {
              start: points[0].date,
              end: points[points.length - 1].date,
            })}
          </p>
        )}
      </div>

      {message || !backtest ? (
        <p className="mt-4 text-sm text-[var(--muted)]">{message}</p>
      ) : (
        <BacktestResult backtest={backtest} />
      )}
    </section>
  );
}

function BacktestResult({ backtest }: { backtest: Backtest }) {
  const { t } = useI18n();
  const { points, benchmarkSymbol, excludedSymbols } = backtest;
  const last = points[points.length - 1];
  const difference = last.portfolio - last.benchmark;
  const portfolioName = t("backtestPortfolio");
  const benchmarkName = t("backtestBenchmark", { symbol: benchmarkSymbol });
  const points100 = formatSigned(difference).replace(/^[+-]/, "");
  const verdict =
    Number(points100) === 0
      ? t("backtestEven")
      : t(difference > 0 ? "backtestAhead" : "backtestBehind", {
          points: points100,
        });

  return (
    <>
      <p className="mt-1 text-sm text-[var(--muted)]">
        {t("backtestAssumption")}
      </p>

      <p className="mt-4 text-xl font-semibold">{verdict}</p>
      <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-3">
        {[
          [portfolioName, last.portfolio, PORTFOLIO_COLOR] as const,
          [benchmarkName, last.benchmark, BENCHMARK_COLOR] as const,
        ].map(([name, value, color]) => (
          <div key={name}>
            <dt className="flex items-center gap-2 text-sm text-[var(--muted)]">
              <LineKey color={color} />
              {name}
            </dt>
            <dd className="mt-1 text-2xl font-bold">{formatPct(value)}</dd>
          </div>
        ))}
      </dl>

      <Plot
        points={points}
        portfolioName={portfolioName}
        benchmarkName={benchmarkName}
        summary={`${t("backtestTitle")}. ${verdict}`}
      />

      {excludedSymbols.length > 0 && (
        <p className="mt-3 text-xs text-[var(--muted)]">
          {t("backtestExcluded", { symbols: excludedSymbols.join(", ") })}
        </p>
      )}

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-[var(--muted)]">
          {t("backtestShowTable")}
        </summary>
        <div className="mt-2 max-h-72 overflow-y-auto">
          <table className="w-full text-left tabular-nums">
            <thead className="sticky top-0 bg-[var(--surface)]">
              <tr>
                <th className="py-2 font-medium">{t("backtestDate")}</th>
                <th className="py-2 text-right font-medium">{portfolioName}</th>
                <th className="py-2 pr-3 text-right font-medium">
                  {benchmarkName}
                </th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((point) => (
                <tr key={point.date} className="border-t border-[var(--border)]">
                  <td className="py-1.5">{point.date}</td>
                  <td className="py-1.5 text-right">
                    {formatPct(point.portfolio)}
                  </td>
                  <td className="py-1.5 pr-3 text-right">
                    {formatPct(point.benchmark)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

function Plot({
  points,
  portfolioName,
  benchmarkName,
  summary,
}: {
  points: BacktestPoint[];
  portfolioName: string;
  benchmarkName: string;
  summary: string;
}) {
  const { locale } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  // Drawn at real pixel size, so text and lines keep their size on every screen.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width)
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const lastIndex = points.length - 1;
  const values = points.flatMap((p) => [p.portfolio, p.benchmark]);
  const ticks = yTicks(Math.min(...values), Math.max(...values));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const plotWidth = Math.max(width - MARGIN.left - MARGIN.right, 1);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (index: number) => MARGIN.left + (index / lastIndex) * plotWidth;
  const y = (value: number) =>
    MARGIN.top + ((yMax - value) / (yMax - yMin)) * plotHeight;
  const path = (key: "portfolio" | "benchmark") =>
    points
      .map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`)
      .join("");

  const months = monthStarts(points);
  const monthStep = Math.ceil(months.length / Math.max(plotWidth / 72, 1));
  const monthFormat = new Intl.DateTimeFormat(locale === "zh" ? "zh-TW" : "en-US", {
    year: "2-digit",
    month: "short",
    timeZone: "UTC",
  });

  // A shorter series can arrive while a day near the end is selected.
  const active =
    activeIndex === null ? null : Math.min(activeIndex, lastIndex);

  function handlePointer(event: PointerEvent<SVGSVGElement>) {
    const left = event.currentTarget.getBoundingClientRect().left;
    const ratio = (event.clientX - left - MARGIN.left) / plotWidth;
    setActiveIndex(
      Math.round(Math.min(Math.max(ratio, 0), 1) * lastIndex)
    );
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const from = active ?? lastIndex;
    const target = {
      ArrowLeft: from - 1,
      ArrowRight: from + 1,
      PageUp: from - 21,
      PageDown: from + 21,
      Home: 0,
      End: lastIndex,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    setActiveIndex(Math.min(Math.max(target, 0), lastIndex));
  }

  const describe = (index: number) =>
    `${points[index].date}: ${portfolioName} ${formatPct(points[index].portfolio)}, ${benchmarkName} ${formatPct(points[index].benchmark)}`;

  return (
    <div
      ref={containerRef}
      className="relative mt-4 rounded-md focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      style={{ height: HEIGHT }}
      tabIndex={0}
      role="slider"
      aria-label={summary}
      aria-valuemin={0}
      aria-valuemax={lastIndex}
      aria-valuenow={active ?? lastIndex}
      aria-valuetext={describe(active ?? lastIndex)}
      onKeyDown={handleKey}
      onFocus={() => setActiveIndex((index) => index ?? lastIndex)}
      onBlur={() => setActiveIndex(null)}
    >
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          aria-hidden
          className="block touch-pan-y"
          onPointerDown={handlePointer}
          onPointerMove={handlePointer}
          onPointerLeave={() => setActiveIndex(null)}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(tick)}
                y2={y(tick)}
                stroke={
                  Math.abs(tick) < 1e-9 ? "var(--chart-zero)" : "var(--border)"
                }
              />
              <text
                x={MARGIN.left - 8}
                y={y(tick)}
                dy="0.32em"
                textAnchor="end"
                className="fill-[var(--muted)] text-xs tabular-nums"
              >
                {Number((tick * 100).toFixed(1))}%
              </text>
            </g>
          ))}
          {months
            .filter((_, index) => index % monthStep === 0)
            .filter((index) => x(index) < width - 32)
            .map((index) => (
              <text
                key={index}
                x={x(index)}
                y={HEIGHT - 8}
                textAnchor="middle"
                className="fill-[var(--muted)] text-xs"
              >
                {monthFormat.format(new Date(points[index].date))}
              </text>
            ))}

          {active !== null && (
            <line
              x1={x(active)}
              x2={x(active)}
              y1={MARGIN.top}
              y2={HEIGHT - MARGIN.bottom}
              stroke="var(--chart-zero)"
            />
          )}
          {(
            [
              ["benchmark", BENCHMARK_COLOR],
              ["portfolio", PORTFOLIO_COLOR],
            ] as const
          ).map(([key, color]) => (
            <g key={key}>
              <path
                d={path(key)}
                fill="none"
                stroke={color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <circle
                cx={x(active ?? lastIndex)}
                cy={y(points[active ?? lastIndex][key])}
                r={4}
                fill={color}
                stroke="var(--surface)"
                strokeWidth={2}
              />
            </g>
          ))}
        </svg>
      )}

      {active !== null && width > 0 && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs shadow-lg"
          style={{
            width: TOOLTIP_WIDTH,
            // Beside the crosshair, on whichever side has room.
            left:
              x(active) + 12 + TOOLTIP_WIDTH <= width
                ? x(active) + 12
                : Math.max(x(active) - 12 - TOOLTIP_WIDTH, 0),
          }}
        >
          <p>{points[active].date}</p>
          {[
            [portfolioName, points[active].portfolio, PORTFOLIO_COLOR] as const,
            [benchmarkName, points[active].benchmark, BENCHMARK_COLOR] as const,
          ].map(([name, value, color]) => (
            <p key={name} className="mt-1 flex items-center gap-2">
              <LineKey color={color} />
              <span className="text-sm font-semibold tabular-nums">
                {formatPct(value)}
              </span>
              <span className="truncate">{name}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
