-- CreateTable
CREATE TABLE "WinnersReport" (
    "id" TEXT NOT NULL,
    "reportDate" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "gatekeeperPolicyVersion" TEXT NOT NULL,
    "picks" JSONB NOT NULL,
    "brands" JSONB NOT NULL,
    "stats" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WinnersReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WinnersReport_reportDate_key" ON "WinnersReport"("reportDate");

