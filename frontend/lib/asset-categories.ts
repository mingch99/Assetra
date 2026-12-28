import type { Asset, AssetGroup } from "@/types/asset";

export function getEffectivePrice(asset: {
  currentPrice: number;
  avgCost: number;
}) {
  return asset.currentPrice > 0 ? asset.currentPrice : asset.avgCost;
}

export function getMarketValue(asset: {
  currentPrice: number;
  avgCost: number;
  quantity: number;
}) {
  return getEffectivePrice(asset) * asset.quantity;
}

export function sumAssetMarketValue(assets: Asset[], type?: Asset["type"]) {
  return assets
    .filter((asset) => (type ? asset.type === type : true))
    .reduce((sum, asset) => sum + getMarketValue(asset), 0);
}

export function getGroupMarketValue(assets: Asset[], groupId: string) {
  return assets
    .filter((asset) => asset.groupId === groupId)
    .reduce((sum, asset) => sum + getMarketValue(asset), 0);
}

/**
 * Build allocation slices for a subset of assets:
 * - assets in a group → one slice per group name (group total of those assets)
 * - ungrouped → one slice per asset
 */
export function buildGroupedAllocationItems(
  assets: Asset[],
  groups: AssetGroup[]
): Array<{ label: string; value: number }> {
  const groupNameById = new Map(groups.map((group) => [group.id, group.name]));
  const groupedTotals = new Map<string, number>();
  const ungrouped: Array<{ label: string; value: number }> = [];

  for (const asset of assets) {
    const value = getMarketValue(asset);
    if (asset.groupId) {
      const key = asset.groupId;
      groupedTotals.set(key, (groupedTotals.get(key) ?? 0) + value);
      continue;
    }

    ungrouped.push({ label: asset.symbol, value });
  }

  return [
    ...[...groupedTotals.entries()].map(([groupId, value]) => ({
      label: groupNameById.get(groupId) ?? "Group",
      value,
    })),
    ...ungrouped,
  ];
}
