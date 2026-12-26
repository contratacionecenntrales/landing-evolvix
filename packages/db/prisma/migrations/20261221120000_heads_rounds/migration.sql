-- CreateTable
CREATE TABLE "HeadsRound" (
    "id" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "round" JSONB NOT NULL,
    "products" INTEGER NOT NULL,
    "yes" INTEGER NOT NULL,
    "no" INTEGER NOT NULL,
    "doubt" INTEGER NOT NULL,
    "changes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HeadsRound_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HeadsRound_createdAt_idx" ON "HeadsRound"("createdAt");
