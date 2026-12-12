-- CreateEnum
CREATE TYPE "FeeSourceKind" AS ENUM ('SP_API_FEES_ESTIMATE', 'TIKTOK_SETTLEMENTS', 'TIKTOK_RATE_CARD', 'WALMART_RATE_CARD');

-- CreateEnum
CREATE TYPE "OpsJobKind" AS ENUM ('MARKETPLACE_SYNC', 'DAILY_BRIEFING');

-- CreateEnum
CREATE TYPE "OpsRunStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('CRITICAL', 'WARNING', 'INFO');

-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');


-- AlterTable
ALTER TABLE "MarketSnapshot" ADD COLUMN     "opsRunId" TEXT;

-- CreateTable
CREATE TABLE "OpsRun" (
    "id" TEXT NOT NULL,
    "kind" "OpsJobKind" NOT NULL,
    "trigger" TEXT NOT NULL,
    "status" "OpsRunStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "stats" JSONB,
    "error" TEXT,

    CONSTRAINT "OpsRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeeQuote" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "opsRunId" TEXT,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "source" "FeeSourceKind" NOT NULL,
    "sourceLabel" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "asOf" TEXT NOT NULL,
    "estimated" BOOLEAN NOT NULL,
    "mode" TEXT NOT NULL,
    "price" DECIMAL(14,4) NOT NULL,
    "currency" "CurrencyCode" NOT NULL,
    "referralFee" DECIMAL(14,4) NOT NULL,
    "referralRate" DECIMAL(12,10) NOT NULL,
    "fulfillmentFee" DECIMAL(14,4),
    "otherFees" DECIMAL(14,4) NOT NULL,
    "totalFees" DECIMAL(14,4) NOT NULL,
    "details" JSONB NOT NULL,

    CONSTRAINT "FeeQuote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "severity" "AlertSeverity" NOT NULL,
    "status" "AlertStatus" NOT NULL DEFAULT 'OPEN',
    "stateful" BOOLEAN NOT NULL,
    "productId" TEXT NOT NULL,
    "listingId" TEXT,
    "marketplace" "Marketplace",
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "occurrences" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "opsRunId" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "acknowledgedBy" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedBy" TEXT,
    "resolution" TEXT,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BriefingRecord" (
    "id" TEXT NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL,
    "trigger" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "alerts" JSONB NOT NULL,
    "delivery" JSONB NOT NULL,
    "opsRunId" TEXT,

    CONSTRAINT "BriefingRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OpsRun_kind_startedAt_idx" ON "OpsRun"("kind", "startedAt");

-- CreateIndex
CREATE INDEX "FeeQuote_listingId_observedAt_idx" ON "FeeQuote"("listingId", "observedAt");

-- CreateIndex
CREATE INDEX "Alert_status_severity_lastSeenAt_idx" ON "Alert"("status", "severity", "lastSeenAt");

-- CreateIndex
CREATE INDEX "Alert_key_status_idx" ON "Alert"("key", "status");

-- CreateIndex
CREATE INDEX "Alert_productId_status_idx" ON "Alert"("productId", "status");

-- CreateIndex
CREATE INDEX "BriefingRecord_generatedAt_idx" ON "BriefingRecord"("generatedAt");

-- AddForeignKey
ALTER TABLE "MarketSnapshot" ADD CONSTRAINT "MarketSnapshot_opsRunId_fkey" FOREIGN KEY ("opsRunId") REFERENCES "OpsRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeQuote" ADD CONSTRAINT "FeeQuote_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "MarketListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeQuote" ADD CONSTRAINT "FeeQuote_opsRunId_fkey" FOREIGN KEY ("opsRunId") REFERENCES "OpsRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_opsRunId_fkey" FOREIGN KEY ("opsRunId") REFERENCES "OpsRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BriefingRecord" ADD CONSTRAINT "BriefingRecord_opsRunId_fkey" FOREIGN KEY ("opsRunId") REFERENCES "OpsRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- At most one active (OPEN or ACKNOWLEDGED) alert per key. Prisma cannot model partial indexes:
-- keep this statement out of any DROP that a future `migrate diff` proposes.
CREATE UNIQUE INDEX "Alert_active_key" ON "Alert"("key") WHERE "status" IN ('OPEN', 'ACKNOWLEDGED');
