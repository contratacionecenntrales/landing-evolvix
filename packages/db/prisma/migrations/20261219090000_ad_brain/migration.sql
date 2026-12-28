-- CreateTable
CREATE TABLE "AdBrainRound" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "plan" JSONB NOT NULL,
    "results" JSONB,
    "analysis" JSONB,
    "controlAdId" TEXT,
    "resultsSource" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdBrainRound_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdBrainRound_createdAt_idx" ON "AdBrainRound"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AdBrainRound_productId_round_key" ON "AdBrainRound"("productId", "round");
