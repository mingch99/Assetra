import type { AssetSource, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { holdingKey, type HoldingRow } from "@/lib/holdings-csv";
import type { AssetType, NewAsset } from "@/types/asset";
import { maybePurgeSymbolMarketData } from "@/lib/market/symbol-lifecycle";

type AssetUpdateInput = {
  name: string;
  symbol: string;
  type: AssetType;
  quantity: number;
  avgCost: number;
  currentPrice: number;
  groupId?: string | null;
};

function isManualCreatableType(value: unknown): value is AssetType {
  return value === "Stock" || value === "ETF";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function parseGroupId(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return undefined;
}

function validateAssetPayload(payload: unknown): {
  ok: boolean;
  message?: string;
  data?: NewAsset;
} {
  if (!payload || typeof payload !== "object") {
    return { ok: false, message: "Invalid request body." };
  }

  const candidate = payload as Record<string, unknown>;
  const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
  const symbol =
    typeof candidate.symbol === "string"
      ? candidate.symbol.trim().toUpperCase()
      : "";
  const type = candidate.type;
  const quantity = candidate.quantity;
  const avgCost = candidate.avgCost;
  const currentPrice = candidate.currentPrice;
  const groupId = parseGroupId(candidate.groupId);

  if (!name) return { ok: false, message: "name is required." };
  if (!symbol) return { ok: false, message: "symbol is required." };
  if (!isManualCreatableType(type)) {
    return { ok: false, message: "type must be Stock or ETF." };
  }
  if (!isFiniteNumber(quantity) || quantity <= 0) {
    return { ok: false, message: "quantity must be a number greater than 0." };
  }
  if (!isFiniteNumber(avgCost) || avgCost < 0) {
    return { ok: false, message: "avgCost must be a number >= 0." };
  }
  if (!isFiniteNumber(currentPrice) || currentPrice < 0) {
    return { ok: false, message: "currentPrice must be a number >= 0." };
  }
  if (candidate.groupId !== undefined && groupId === undefined) {
    return { ok: false, message: "groupId must be a string or null." };
  }

  return {
    ok: true,
    data: {
      name,
      symbol,
      type,
      quantity,
      avgCost,
      currentPrice,
      groupId: groupId ?? null,
    },
  };
}

const assetInclude = {
  group: { select: { id: true, name: true } },
} as const;

export async function listAssets(userId: string) {
  return prisma.asset.findMany({
    where: { userId },
    include: assetInclude,
    orderBy: { createdAt: "asc" },
  });
}

export function getAssetById(id: string, userId: string) {
  return prisma.asset.findFirst({
    where: { id, userId },
    include: assetInclude,
  });
}

export class DuplicateHoldingError extends Error {
  constructor(symbol: string) {
    super(`${symbol} is already in this group. Edit that holding instead.`);
  }
}

/** A user holds a symbol once per group; no group counts as a group of its own. */
async function assertNotHeld(
  tx: Prisma.TransactionClient,
  userId: string,
  symbol: string,
  groupId: string | null
) {
  const existing = await tx.asset.findFirst({
    where: { userId, symbol, groupId },
    select: { id: true },
  });
  if (existing) throw new DuplicateHoldingError(symbol);
}

async function assertOwnedGroup(
  userId: string,
  groupId: string | null | undefined,
  db: Prisma.TransactionClient = prisma
) {
  if (!groupId) return;
  const group = await db.assetGroup.findFirst({
    where: { id: groupId, userId },
  });
  if (!group) {
    throw new Error("Group not found.");
  }
}

/**
 * Make adds and moves for one user run one at a time. "Check, then write" is not safe
 * by itself: a double click could pass the check twice. The lock ends with the transaction.
 */
async function lockHoldings(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
}

function toAssetData(input: NewAsset, userId: string, source: AssetSource) {
  return {
    name: input.name,
    symbol: input.symbol,
    type: input.type,
    quantity: input.quantity,
    avgCost: input.avgCost,
    currentPrice: input.currentPrice,
    groupId: input.groupId ?? null,
    source,
    userId,
  };
}

// Price history and features for new symbols come from the daily job in mle/ (ADR 0003).
export async function createAsset(input: NewAsset, userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockHoldings(tx, userId);
    await assertOwnedGroup(userId, input.groupId, tx);
    await assertNotHeld(tx, userId, input.symbol, input.groupId ?? null);

    return tx.asset.create({
      data: toAssetData(input, userId, "MANUAL"),
      include: assetInclude,
    });
  });
}

/**
 * Add validated CSV rows in one transaction. Holdings that already exist are skipped and
 * reported, never overwritten, so importing the same file twice changes nothing.
 */
export async function importAssets(rows: HoldingRow[], userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockHoldings(tx, userId);

    const held = await tx.asset.findMany({
      where: { userId },
      select: { symbol: true, group: { select: { name: true } } },
    });
    const heldKeys = new Set(
      held.map((asset) => holdingKey(asset.symbol, asset.group?.name ?? null))
    );
    const isHeld = (row: HoldingRow) =>
      heldKeys.has(holdingKey(row.symbol, row.group));
    const newRows = rows.filter((row) => !isHeld(row));

    const groups = await tx.assetGroup.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
    });
    // Group names are not unique; the oldest one wins.
    const groupIds = new Map<string, string>();
    for (const group of groups) {
      const key = group.name.toLowerCase();
      if (!groupIds.has(key)) groupIds.set(key, group.id);
    }
    for (const { group: name } of newRows) {
      if (!name || groupIds.has(name.toLowerCase())) continue;
      const created = await tx.assetGroup.create({ data: { name, userId } });
      groupIds.set(name.toLowerCase(), created.id);
    }

    await tx.asset.createMany({
      data: newRows.map(({ group, ...row }) =>
        toAssetData(
          {
            ...row,
            currentPrice: 0, // Same as the form: live quotes fill it in.
            groupId: group ? groupIds.get(group.toLowerCase()) : null,
          },
          userId,
          "CSV"
        )
      ),
    });

    return {
      imported: newRows.length,
      skipped: rows
        .filter(isHeld)
        .map(({ symbol, group }) => ({ symbol, group })),
    };
  });
}

export async function updateAsset(
  id: string,
  input: AssetUpdateInput,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    await lockHoldings(tx, userId);
    const existing = await tx.asset.findFirst({ where: { id, userId } });
    if (!existing) return null;

    const nextGroupId =
      input.groupId === undefined ? existing.groupId : input.groupId;
    await assertOwnedGroup(userId, nextGroupId, tx);

    // Only a move can collide. Deleting a group can leave the same symbol ungrouped twice,
    // and those rows must stay editable.
    if (input.symbol !== existing.symbol || nextGroupId !== existing.groupId) {
      await assertNotHeld(tx, userId, input.symbol, nextGroupId);
    }

    return tx.asset.update({
      where: { id },
      data: {
        name: input.name,
        symbol: input.symbol,
        type: input.type,
        quantity: input.quantity,
        avgCost: input.avgCost,
        currentPrice: input.currentPrice,
        groupId: nextGroupId,
      },
      include: assetInclude,
    });
  });
}

export async function deleteAsset(id: string, userId: string) {
  const existing = await getAssetById(id, userId);
  if (!existing) return false;

  const result = await prisma.asset.deleteMany({
    where: { id, userId },
  });
  if (result.count > 0) {
    await maybePurgeSymbolMarketData(existing.symbol);
  }
  return result.count > 0;
}

export function parseAssetPayload(payload: unknown) {
  return validateAssetPayload(payload);
}
