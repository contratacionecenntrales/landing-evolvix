-- CreateTable
CREATE TABLE "AutopilotSetting" (
    "id" TEXT NOT NULL DEFAULT 'autopilot',
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "themes" TEXT[],
    "note" TEXT,
    "changedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutopilotSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutopilotCycle" (
    "id" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "plan" JSONB NOT NULL,
    "results" JSONB NOT NULL DEFAULT '[]',
    "missions" INTEGER NOT NULL DEFAULT 0,
    "reevaluations" INTEGER NOT NULL DEFAULT 0,
    "reviews" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "reportDate" TEXT,
    "report" JSONB,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "AutopilotCycle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AutopilotCycle_startedAt_idx" ON "AutopilotCycle"("startedAt");

-- CreateIndex
CREATE INDEX "AutopilotCycle_reportDate_idx" ON "AutopilotCycle"("reportDate");

