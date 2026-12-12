-- CreateTable
CREATE TABLE "ReadinessCheck" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "production" BOOLEAN NOT NULL,
    "summary" TEXT NOT NULL,
    "sample" TEXT,
    "findings" JSONB NOT NULL DEFAULT '[]',
    "observedFields" JSONB NOT NULL DEFAULT '[]',
    "calls" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER,
    "policyVersion" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReadinessCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReadinessCheck_key_checkedAt_idx" ON "ReadinessCheck"("key", "checkedAt");

