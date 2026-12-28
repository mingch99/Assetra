import { useMemo, useState } from "react";
import { sumAssetMarketValue } from "@/lib/asset-categories";
import { useI18n } from "@/lib/i18n/LanguageProvider";
import type { Asset } from "@/types/asset";
import type { QuoteMap } from "@/lib/api/quotes";

type PortfolioCardProps = {
  assets: Asset[];
  quotes: QuoteMap;
};

type StackedBarSegment = {
  label: string;
  percentage: number;
  colorClassName: string;
  amount: number;
};

function StackedBar({
  title,
  segments,
}: {
  title: string;
  segments: StackedBarSegment[];
}) {
  const [hoveredSegment, setHoveredSegment] = useState<{
    label: string;
    amount: number;
    percentage: number;
    x: number;
    y: number;
  } | null>(null);
  const normalizedSegments = segments.map((segment) => ({
    ...segment,
    percentage: Math.max(0, Math.min(segment.percentage, 100)),
  }));

  return (
    <div>
      <p className="mb-2 text-sm text-[var(--muted)]">{title}</p>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--surface)]">
        {normalizedSegments.map((segment) => (
          <div
            key={segment.label}
            className={`${segment.colorClassName} cursor-pointer`}
            style={{ width: `${segment.percentage}%` }}
            onMouseEnter={(event) =>
              setHoveredSegment({
                label: segment.label,
                amount: segment.amount,
                percentage: segment.percentage,
                x: event.clientX,
                y: event.clientY,
              })
            }
            onMouseMove={(event) =>
              setHoveredSegment((previous) =>
                previous
                  ? { ...previous, x: event.clientX, y: event.clientY }
                  : {
                      label: segment.label,
                      amount: segment.amount,
                      percentage: segment.percentage,
                      x: event.clientX,
                      y: event.clientY,
                    }
              )
            }
            onMouseLeave={() => setHoveredSegment(null)}
          />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        {normalizedSegments.map((segment) => (
          <div
            key={segment.label}
            className="flex cursor-default items-center gap-1.5 text-xs"
            onMouseEnter={(event) =>
              setHoveredSegment({
                label: segment.label,
                amount: segment.amount,
                percentage: segment.percentage,
                x: event.clientX,
                y: event.clientY,
              })
            }
            onMouseMove={(event) =>
              setHoveredSegment((previous) =>
                previous
                  ? { ...previous, x: event.clientX, y: event.clientY }
                  : {
                      label: segment.label,
                      amount: segment.amount,
                      percentage: segment.percentage,
                      x: event.clientX,
                      y: event.clientY,
                    }
              )
            }
            onMouseLeave={() => setHoveredSegment(null)}
          >
            <span
              className={`inline-block h-2 w-2 rounded-full ${segment.colorClassName}`}
            />
            <span className="text-[var(--muted)]">{segment.label}</span>
            <span className="text-[var(--foreground)]">
              {segment.percentage.toFixed(1)}%
            </span>
          </div>
        ))}
      </div>
      {hoveredSegment && (
        <div
          className="pointer-events-none fixed z-50 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--foreground)] shadow-lg"
          style={{
            left: hoveredSegment.x + 12,
            top: hoveredSegment.y + 12,
          }}
        >
          {hoveredSegment.label}: $
          {hoveredSegment.amount.toLocaleString(undefined, {
            maximumFractionDigits: 2,
          })}{" "}
          ({hoveredSegment.percentage.toFixed(1)}%)
        </div>
      )}
    </div>
  );
}

export default function PortfolioCard({
  assets,
  quotes,
}: PortfolioCardProps) {
  const { t } = useI18n();
  const pricedAssets = useMemo(
    () =>
      assets.map((asset) => {
        const live = quotes[asset.symbol.trim().toUpperCase()];
        return live ? { ...asset, currentPrice: live.price } : asset;
      }),
    [assets, quotes]
  );

  const totalAssets = sumAssetMarketValue(pricedAssets);

  const costAssets = pricedAssets.filter((asset) => asset.type !== "Crypto");
  const totalCost = costAssets.reduce(
    (sum, asset) => sum + asset.avgCost * asset.quantity,
    0
  );
  const costMarketValue = costAssets.reduce(
    (sum, asset) =>
      sum +
      (asset.currentPrice > 0 ? asset.currentPrice : asset.avgCost) *
        asset.quantity,
    0
  );
  const unrealizedPnL = costMarketValue - totalCost;
  const unrealizedReturnPct =
    totalCost === 0 ? 0 : (unrealizedPnL / totalCost) * 100;

  const dailyPnL = pricedAssets.reduce((sum, asset) => {
    const changePct = quotes[asset.symbol.trim().toUpperCase()]?.changePct;
    if (typeof changePct !== "number" || asset.currentPrice <= 0) return sum;
    const prevClose = asset.currentPrice / (1 + changePct / 100);
    return sum + asset.quantity * (asset.currentPrice - prevClose);
  }, 0);
  const dailyReturnPct =
    totalAssets === 0 ? 0 : (dailyPnL / totalAssets) * 100;

  const stockValue = sumAssetMarketValue(pricedAssets, "Stock");
  const etfValue = sumAssetMarketValue(pricedAssets, "ETF");
  const cryptoValue = sumAssetMarketValue(pricedAssets, "Crypto");
  const pct = (amount: number) =>
    totalAssets === 0 ? 0 : (amount / totalAssets) * 100;

  return (
    <section className="mb-8 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-md">
      <h2 className="mb-6 text-2xl font-semibold text-[var(--accent)]">
        {t("summaryTitle")}
      </h2>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
          <h3 className="text-sm text-[var(--muted)]">{t("totalAssetsValue")}</h3>
          <p className="mt-2 text-3xl font-bold text-[var(--accent)]">
            $
            {totalAssets.toLocaleString(undefined, {
              maximumFractionDigits: 2,
            })}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
          <h3 className="text-sm text-[var(--muted)]">{t("dailyPnl")}</h3>
          <p
            className={`mt-2 text-3xl font-bold ${
              dailyPnL >= 0 ? "text-green-500" : "text-red-400"
            }`}
          >
            {dailyPnL >= 0 ? "+" : "-"}$
            {Math.abs(dailyPnL).toLocaleString(undefined, {
              maximumFractionDigits: 2,
            })}
          </p>
          <p
            className={`mt-1 text-sm font-semibold ${
              dailyReturnPct >= 0 ? "text-green-500" : "text-red-400"
            }`}
          >
            {dailyReturnPct >= 0 ? "+" : "-"}
            {Math.abs(dailyReturnPct).toFixed(2)}%
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
          <h3 className="text-sm text-[var(--muted)]">{t("unrealizedPnl")}</h3>
          <p
            className={`mt-2 text-3xl font-bold ${
              unrealizedPnL >= 0 ? "text-green-500" : "text-red-400"
            }`}
          >
            {unrealizedPnL >= 0 ? "+" : "-"}$
            {Math.abs(unrealizedPnL).toLocaleString(undefined, {
              maximumFractionDigits: 2,
            })}
          </p>
          <p
            className={`mt-1 text-sm font-semibold ${
              unrealizedReturnPct >= 0 ? "text-green-500" : "text-red-400"
            }`}
          >
            {unrealizedReturnPct >= 0 ? "+" : "-"}
            {Math.abs(unrealizedReturnPct).toFixed(2)}%
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
        <div className="space-y-4">
          <StackedBar
            title={t("assetAllocation")}
            segments={[
              {
                label: t("stock"),
                percentage: pct(stockValue),
                colorClassName: "bg-yellow-300",
                amount: stockValue,
              },
              {
                label: t("etf"),
                percentage: pct(etfValue),
                colorClassName: "bg-yellow-400",
                amount: etfValue,
              },
              {
                label: t("crypto"),
                percentage: pct(cryptoValue),
                colorClassName: "bg-yellow-500",
                amount: cryptoValue,
              },
            ]}
          />
        </div>
      </div>
    </section>
  );
}