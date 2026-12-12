-- CreateTable
CREATE TABLE "BrainCycle" (
    "id" TEXT NOT NULL,
    "autopilotCycleId" TEXT,
    "mode" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "progress" DOUBLE PRECISION NOT NULL,
    "constraint" TEXT,
    "krs" JSONB NOT NULL,
    "orders" JSONB NOT NULL,
    "executed" JSONB NOT NULL DEFAULT '[]',
    "learning" JSONB NOT NULL,
    "thoughts" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrainCycle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BrainCycle_createdAt_idx" ON "BrainCycle"("createdAt");
