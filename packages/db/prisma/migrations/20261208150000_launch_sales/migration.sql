-- AlterEnum
ALTER TYPE "OpsJobKind" ADD VALUE 'LAUNCH_SALES';


-- CreateTable
CREATE TABLE "LaunchTracking" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "marketplace" "Marketplace" NOT NULL,
    "externalId" TEXT NOT NULL,
    "launchedAt" TIMESTAMP(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LaunchTracking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesReading" (
    "id" TEXT NOT NULL,
    "trackingId" TEXT NOT NULL,
    "opsRunId" TEXT,
    "readAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "source" TEXT,
    "periodFrom" TIMESTAMP(3) NOT NULL,
    "periodTo" TIMESTAMP(3) NOT NULL,
    "observedDays" INTEGER NOT NULL,
    "mature" BOOLEAN NOT NULL,
    "units" DOUBLE PRECISION,
    "orders" DOUBLE PRECISION,
    "grossRevenue" DOUBLE PRECISION,
    "currency" TEXT NOT NULL,
    "avgSellingPrice" DOUBLE PRECISION,
    "netMargin" DOUBLE PRECISION,
    "roi" DOUBLE PRECISION,
    "evaluationId" TEXT,
    "payload" JSONB NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "tacos" DOUBLE PRECISION,
    "outcomeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesReading_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LaunchTracking_productId_marketplace_key" ON "LaunchTracking"("productId", "marketplace");

-- CreateIndex
CREATE INDEX "SalesReading_trackingId_readAt_idx" ON "SalesReading"("trackingId", "readAt");

-- AddForeignKey
ALTER TABLE "LaunchTracking" ADD CONSTRAINT "LaunchTracking_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReading" ADD CONSTRAINT "SalesReading_trackingId_fkey" FOREIGN KEY ("trackingId") REFERENCES "LaunchTracking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesReading" ADD CONSTRAINT "SalesReading_opsRunId_fkey" FOREIGN KEY ("opsRunId") REFERENCES "OpsRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

