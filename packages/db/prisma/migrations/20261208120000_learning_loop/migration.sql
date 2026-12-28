-- CreateTable
CREATE TABLE "LaunchOutcome" (
    "id" TEXT NOT NULL,
    "productId" TEXT,
    "evaluationId" TEXT,
    "candidateId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "marketplace" TEXT NOT NULL,
    "launchedAt" TIMESTAMP(3) NOT NULL,
    "observedDays" INTEGER NOT NULL,
    "unitsSold" DOUBLE PRECISION NOT NULL,
    "avgSellingPrice" DOUBLE PRECISION NOT NULL,
    "netMargin" DOUBLE PRECISION NOT NULL,
    "tacos" DOUBLE PRECISION NOT NULL,
    "roi" DOUBLE PRECISION,
    "acos" DOUBLE PRECISION,
    "rating" DOUBLE PRECISION,
    "returnRate" DOUBLE PRECISION,
    "landedCostPerUnit" DOUBLE PRECISION,
    "discontinued" BOOLEAN NOT NULL DEFAULT false,
    "input" JSONB NOT NULL,
    "policyVersion" TEXT,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LaunchOutcome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalibrationRun" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "basePolicyVersion" TEXT NOT NULL,
    "calibrationPolicyVersion" TEXT NOT NULL,
    "proposedVersion" TEXT,
    "inputHash" TEXT NOT NULL,
    "launches" INTEGER NOT NULL,
    "mature" INTEGER NOT NULL,
    "result" JSONB NOT NULL,
    "shadow" JSONB,
    "decisionNote" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalibrationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PolicyActivation" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "baseVersion" TEXT NOT NULL,
    "policy" JSONB NOT NULL,
    "calibrationRunId" TEXT,
    "note" TEXT NOT NULL,
    "activatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PolicyActivation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LaunchOutcome_productId_idx" ON "LaunchOutcome"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "LaunchOutcome_candidateId_marketplace_key" ON "LaunchOutcome"("candidateId", "marketplace");

-- CreateIndex
CREATE INDEX "CalibrationRun_createdAt_idx" ON "CalibrationRun"("createdAt");

-- CreateIndex
CREATE INDEX "PolicyActivation_activatedAt_idx" ON "PolicyActivation"("activatedAt");

-- AddForeignKey
ALTER TABLE "LaunchOutcome" ADD CONSTRAINT "LaunchOutcome_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyActivation" ADD CONSTRAINT "PolicyActivation_calibrationRunId_fkey" FOREIGN KEY ("calibrationRunId") REFERENCES "CalibrationRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

