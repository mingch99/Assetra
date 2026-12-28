-- CreateTable
CREATE TABLE "SymbolProfile" (
    "symbol" TEXT NOT NULL,
    "sector" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SymbolProfile_pkey" PRIMARY KEY ("symbol")
);

