-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "vector";

-- CreateEnum
CREATE TYPE "Marketplace" AS ENUM ('AMAZON_US', 'AMAZON_UK', 'AMAZON_DE', 'AMAZON_FR', 'AMAZON_IT', 'AMAZON_ES', 'TIKTOK_US', 'TIKTOK_UK', 'TIKTOK_DE', 'TIKTOK_FR', 'TIKTOK_IT', 'TIKTOK_ES', 'WALMART_US');

-- CreateEnum
CREATE TYPE "Region" AS ENUM ('US', 'EU', 'UK');

-- CreateEnum
CREATE TYPE "CurrencyCode" AS ENUM ('USD', 'EUR', 'GBP', 'CNY');

-- CreateEnum
CREATE TYPE "PipelineStage" AS ENUM ('DISCOVERED', 'SCREENING', 'REVIEW', 'APPROVED', 'SOURCING', 'COMPLIANCE', 'LISTING', 'LAUNCHED', 'REJECTED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "Verdict" AS ENUM ('PASS', 'REVIEW', 'REJECT');

-- CreateEnum
CREATE TYPE "Incoterm" AS ENUM ('EXW', 'FOB', 'DDP');

-- CreateEnum
CREATE TYPE "FreightMode" AS ENUM ('SEA_LCL', 'SEA_FCL', 'AIR', 'EXPRESS');

-- CreateEnum
CREATE TYPE "CertificationStatus" AS ENUM ('OBTAINED', 'FEASIBLE', 'NOT_FEASIBLE');

-- CreateEnum
CREATE TYPE "DataSource" AS ENUM ('HELIUM10_BLACKBOX', 'HELIUM10_CEREBRO', 'HELIUM10_MAGNET', 'HELIUM10_XRAY', 'HELIUM10_API', 'AMAZON_SPAPI', 'TIKTOK_SHOP_API', 'TIKTOK_CREATIVE_CENTER', 'WALMART_API', 'SCRAPER', 'MANUAL', 'SANDBOX');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "AgentKind" AS ENUM ('JARVIS', 'HUNTER', 'SOURCING', 'COMPLIANCE', 'LISTING', 'MEDIA_BUYER', 'CFO');

-- CreateEnum
CREATE TYPE "AgentRunStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DecisionType" AS ENUM ('APPROVE', 'REJECT', 'HOLD', 'OVERRIDE_POLICY');

-- CreateEnum
CREATE TYPE "MemoryKind" AS ENUM ('DECISION', 'RISK_CRITERIA', 'PRODUCT_NOTE', 'SUPPLIER_NOTE', 'MARKET_INSIGHT', 'CONVERSATION');

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "stage" "PipelineStage" NOT NULL DEFAULT 'DISCOVERED',
    "primaryMarketplace" "Marketplace" NOT NULL,
    "lengthCm" DECIMAL(10,2) NOT NULL,
    "widthCm" DECIMAL(10,2) NOT NULL,
    "heightCm" DECIMAL(10,2) NOT NULL,
    "weightKg" DECIMAL(10,3) NOT NULL,
    "attributes" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketListing" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "marketplace" "Marketplace" NOT NULL,
    "externalId" TEXT,
    "sellingPrice" DECIMAL(14,4) NOT NULL,
    "currency" "CurrencyCode" NOT NULL,
    "dutyRate" DECIMAL(9,6) NOT NULL,
    "additionalTariffRate" DECIMAL(9,6) NOT NULL DEFAULT 0,
    "returnRate" DECIMAL(9,6) NOT NULL,
    "unsellableReturnShare" DECIMAL(9,6) NOT NULL,
    "avgMonthsInStorage" DECIMAL(6,2) NOT NULL,
    "referralRate" DECIMAL(9,6),
    "fulfillmentFee" DECIMAL(14,4),
    "vatRate" DECIMAL(9,6),
    "storageCostPerUnitMonth" DECIMAL(14,4),
    "inboundFeePerUnit" DECIMAL(14,4),
    "returnProcessingFee" DECIMAL(14,4),
    "affiliateCommissionRate" DECIMAL(9,6),
    "affiliateOrderShare" DECIMAL(9,6),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketListing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketSnapshot" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "source" "DataSource" NOT NULL,
    "bsr" INTEGER,
    "price" DECIMAL(14,4),
    "unitsSoldMonth" INTEGER,
    "revenueMonth" DECIMAL(14,2),
    "reviews" INTEGER,
    "rating" DECIMAL(3,2),
    "sellerCount" INTEGER,
    "payload" JSONB,
    "importId" TEXT,

    CONSTRAINT "MarketSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KeywordMetric" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "marketplace" "Marketplace" NOT NULL,
    "keyword" TEXT NOT NULL,
    "searchVolume" INTEGER NOT NULL,
    "cpc" DECIMAL(10,4),
    "extra" JSONB,
    "source" "DataSource" NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "importId" TEXT,

    CONSTRAINT "KeywordMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReviewInsight" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "theme" TEXT NOT NULL,
    "shareOfNegativeReviews" DECIMAL(9,6) NOT NULL,
    "solvable" BOOLEAN NOT NULL,
    "fixCostPerUnit" DECIMAL(14,4) NOT NULL,
    "sampleQuotes" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewInsight_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "country" CHAR(2) NOT NULL,
    "contact" JSONB,
    "rating" DECIMAL(3,2),
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierQuote" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "unitCost" DECIMAL(14,4) NOT NULL,
    "currency" "CurrencyCode" NOT NULL,
    "incoterm" "Incoterm" NOT NULL,
    "moq" INTEGER NOT NULL,
    "unitsPerShipment" INTEGER NOT NULL,
    "manufacturingDays" INTEGER NOT NULL,
    "prepCostPerUnit" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "freightMode" "FreightMode",
    "freightRatePerCbm" DECIMAL(14,4),
    "freightRatePerKg" DECIMAL(14,4),
    "freightCurrency" "CurrencyCode",
    "freightFixedPerShipment" DECIMAL(14,4),
    "insuranceRate" DECIMAL(9,6),
    "transitDays" INTEGER,
    "validUntil" TIMESTAMP(3),
    "selected" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierQuote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComplianceRequirement" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "region" "Region" NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "authority" TEXT NOT NULL,
    "status" "CertificationStatus" NOT NULL DEFAULT 'FEASIBLE',
    "evidence" JSONB,
    "dueDate" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ComplianceRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GatekeeperEvaluation" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "inputHash" CHAR(64) NOT NULL,
    "evaluatedAt" TIMESTAMP(3) NOT NULL,
    "totalScore" DECIMAL(6,2) NOT NULL,
    "verdict" "Verdict" NOT NULL,
    "verdictReasons" TEXT[],
    "input" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "triggeredBy" TEXT,

    CONSTRAINT "GatekeeperEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetricScore" (
    "id" TEXT NOT NULL,
    "evaluationId" TEXT NOT NULL,
    "metricId" TEXT NOT NULL,
    "weight" DECIMAL(6,2) NOT NULL,
    "score" DECIMAL(9,6) NOT NULL,
    "points" DECIMAL(6,2) NOT NULL,
    "dataComplete" BOOLEAN NOT NULL,
    "components" JSONB NOT NULL,
    "observed" JSONB NOT NULL,
    "explanation" TEXT NOT NULL,

    CONSTRAINT "MetricScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataImport" (
    "id" TEXT NOT NULL,
    "source" "DataSource" NOT NULL,
    "marketplace" "Marketplace",
    "fileName" TEXT,
    "fileSha256" CHAR(64),
    "status" "ImportStatus" NOT NULL DEFAULT 'PENDING',
    "rowsTotal" INTEGER NOT NULL DEFAULT 0,
    "rowsOk" INTEGER NOT NULL DEFAULT 0,
    "rowsRejected" INTEGER NOT NULL DEFAULT 0,
    "errors" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "DataImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL,
    "agent" "AgentKind" NOT NULL,
    "parentRunId" TEXT,
    "productId" TEXT,
    "status" "AgentRunStatus" NOT NULL DEFAULT 'QUEUED',
    "task" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "output" JSONB,
    "error" TEXT,
    "tokensIn" INTEGER,
    "tokensOut" INTEGER,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "AgentRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentMessage" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "toolName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Decision" (
    "id" TEXT NOT NULL,
    "productId" TEXT,
    "type" "DecisionType" NOT NULL,
    "rationale" TEXT NOT NULL,
    "evaluationId" TEXT,
    "decidedBy" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Decision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemoryEntry" (
    "id" TEXT NOT NULL,
    "kind" "MemoryKind" NOT NULL,
    "productId" TEXT,
    "content" TEXT NOT NULL,
    "metadata" JSONB,
    "embedding" vector(1536),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemoryEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Product_stage_idx" ON "Product"("stage");

-- CreateIndex
CREATE INDEX "MarketListing_marketplace_externalId_idx" ON "MarketListing"("marketplace", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketListing_productId_marketplace_key" ON "MarketListing"("productId", "marketplace");

-- CreateIndex
CREATE INDEX "MarketSnapshot_listingId_observedAt_idx" ON "MarketSnapshot"("listingId", "observedAt");

-- CreateIndex
CREATE INDEX "KeywordMetric_marketplace_keyword_idx" ON "KeywordMetric"("marketplace", "keyword");

-- CreateIndex
CREATE UNIQUE INDEX "KeywordMetric_productId_marketplace_keyword_observedAt_key" ON "KeywordMetric"("productId", "marketplace", "keyword", "observedAt");

-- CreateIndex
CREATE INDEX "SupplierQuote_productId_selected_idx" ON "SupplierQuote"("productId", "selected");

-- CreateIndex
CREATE UNIQUE INDEX "ComplianceRequirement_productId_region_code_key" ON "ComplianceRequirement"("productId", "region", "code");

-- CreateIndex
CREATE INDEX "GatekeeperEvaluation_productId_evaluatedAt_idx" ON "GatekeeperEvaluation"("productId", "evaluatedAt");

-- CreateIndex
CREATE INDEX "GatekeeperEvaluation_verdict_totalScore_idx" ON "GatekeeperEvaluation"("verdict", "totalScore");

-- CreateIndex
CREATE INDEX "GatekeeperEvaluation_inputHash_idx" ON "GatekeeperEvaluation"("inputHash");

-- CreateIndex
CREATE UNIQUE INDEX "MetricScore_evaluationId_metricId_key" ON "MetricScore"("evaluationId", "metricId");

-- CreateIndex
CREATE INDEX "AgentRun_agent_status_idx" ON "AgentRun"("agent", "status");

-- CreateIndex
CREATE INDEX "AgentRun_productId_idx" ON "AgentRun"("productId");

-- CreateIndex
CREATE INDEX "AgentMessage_runId_createdAt_idx" ON "AgentMessage"("runId", "createdAt");

-- CreateIndex
CREATE INDEX "Decision_productId_decidedAt_idx" ON "Decision"("productId", "decidedAt");

-- CreateIndex
CREATE INDEX "MemoryEntry_kind_idx" ON "MemoryEntry"("kind");

-- AddForeignKey
ALTER TABLE "MarketListing" ADD CONSTRAINT "MarketListing_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketSnapshot" ADD CONSTRAINT "MarketSnapshot_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "MarketListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketSnapshot" ADD CONSTRAINT "MarketSnapshot_importId_fkey" FOREIGN KEY ("importId") REFERENCES "DataImport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeywordMetric" ADD CONSTRAINT "KeywordMetric_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeywordMetric" ADD CONSTRAINT "KeywordMetric_importId_fkey" FOREIGN KEY ("importId") REFERENCES "DataImport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReviewInsight" ADD CONSTRAINT "ReviewInsight_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierQuote" ADD CONSTRAINT "SupplierQuote_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierQuote" ADD CONSTRAINT "SupplierQuote_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComplianceRequirement" ADD CONSTRAINT "ComplianceRequirement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GatekeeperEvaluation" ADD CONSTRAINT "GatekeeperEvaluation_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetricScore" ADD CONSTRAINT "MetricScore_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "GatekeeperEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_parentRunId_fkey" FOREIGN KEY ("parentRunId") REFERENCES "AgentRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMessage" ADD CONSTRAINT "AgentMessage_runId_fkey" FOREIGN KEY ("runId") REFERENCES "AgentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemoryEntry" ADD CONSTRAINT "MemoryEntry_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
