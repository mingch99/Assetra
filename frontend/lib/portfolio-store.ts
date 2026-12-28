import { prisma } from "@/lib/prisma";

export type PortfolioState = {
  cashAmount: number;
};

type ParseResult =
  | { ok: true; data: PortfolioState }
  | { ok: false; message: string };

function toNonNegativeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

export async function getPortfolioState(userId: string): Promise<PortfolioState> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      cashAmount: true,
    },
  });

  return {
    cashAmount: user?.cashAmount ?? 0,
  };
}

export async function updatePortfolioState(
  userId: string,
  input: PortfolioState
): Promise<PortfolioState> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      cashAmount: input.cashAmount,
    },
  });
  return getPortfolioState(userId);
}

export function parsePortfolioPayload(payload: unknown): ParseResult {
  if (!payload || typeof payload !== "object") {
    return { ok: false, message: "Invalid request body." };
  }

  const candidate = payload as Record<string, unknown>;
  const cashAmount = toNonNegativeNumber(candidate.cashAmount);

  if (cashAmount === null) {
    return { ok: false, message: "cashAmount must be a number >= 0." };
  }

  return { ok: true, data: { cashAmount } };
}
