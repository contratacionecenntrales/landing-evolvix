-- CreateTable
CREATE TABLE "ConnectionCheck" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "ok" BOOLEAN,
    "mode" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "latencyMs" INTEGER,
    "checks" JSONB NOT NULL DEFAULT '[]',
    "trigger" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConnectionCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConnectionCheck_key_checkedAt_idx" ON "ConnectionCheck"("key", "checkedAt");
