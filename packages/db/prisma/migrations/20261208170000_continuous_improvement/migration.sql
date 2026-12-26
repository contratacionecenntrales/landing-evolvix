-- CreateTable
CREATE TABLE "ImprovementRun" (
    "id" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "found" INTEGER NOT NULL DEFAULT 0,
    "created" INTEGER NOT NULL DEFAULT 0,
    "reopened" INTEGER NOT NULL DEFAULT 0,
    "resolved" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "ImprovementRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImprovementFinding" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "priority" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "recommendation" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "href" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "occurrences" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "policyVersion" TEXT NOT NULL,

    CONSTRAINT "ImprovementFinding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ImprovementRun_startedAt_idx" ON "ImprovementRun"("startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ImprovementFinding_key_key" ON "ImprovementFinding"("key");

-- CreateIndex
CREATE INDEX "ImprovementFinding_status_priority_idx" ON "ImprovementFinding"("status", "priority");
