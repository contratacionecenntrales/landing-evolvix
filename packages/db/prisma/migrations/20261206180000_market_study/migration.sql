-- NOTE: Prisma does not model the HNSW index (MemoryEntry_embedding_hnsw) nor the partial unique
-- index Alert_active_key; `migrate diff` proposes dropping HNSW — removed here on purpose.

-- AlterEnum
ALTER TYPE "OpsJobKind" ADD VALUE IF NOT EXISTS 'MARKET_STUDY';

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "referenceAsin" TEXT;

-- CreateTable
CREATE TABLE "MarketStudy" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "opsRunId" TEXT,
    "asin" TEXT NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "evaluationId" TEXT,
    "listed" INTEGER NOT NULL,
    "viable" INTEGER NOT NULL,
    "bestMarketplace" "Marketplace",
    "images" JSONB NOT NULL,
    "rows" JSONB NOT NULL,
    "summary" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketStudy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarketStudy_productId_generatedAt_idx" ON "MarketStudy"("productId", "generatedAt");

-- AddForeignKey
ALTER TABLE "MarketStudy" ADD CONSTRAINT "MarketStudy_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketStudy" ADD CONSTRAINT "MarketStudy_opsRunId_fkey" FOREIGN KEY ("opsRunId") REFERENCES "OpsRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

