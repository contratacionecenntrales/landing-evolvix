-- CreateTable
CREATE TABLE "PortfolioRun" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "fileName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "mode" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "policyVersion" TEXT,
    "gatekeeperPolicyVersion" TEXT,
    "evaluatedAt" TIMESTAMP(3),
    "inputHash" TEXT,
    "submitted" INTEGER NOT NULL DEFAULT 0,
    "valid" INTEGER NOT NULL DEFAULT 0,
    "finalists" INTEGER NOT NULL DEFAULT 0,
    "parseErrors" JSONB NOT NULL,
    "candidates" JSONB NOT NULL,
    "result" JSONB,
    "previousRunId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "PortfolioRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PortfolioRun_createdAt_idx" ON "PortfolioRun"("createdAt");

-- AddForeignKey
ALTER TABLE "PortfolioRun" ADD CONSTRAINT "PortfolioRun_previousRunId_fkey" FOREIGN KEY ("previousRunId") REFERENCES "PortfolioRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

