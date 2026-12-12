-- CreateTable
CREATE TABLE "DirectorPlan" (
    "id" TEXT NOT NULL,
    "planDate" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "gatekeeperPolicyVersion" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "productEur" DOUBLE PRECISION NOT NULL,
    "ppcCapEur" DOUBLE PRECISION,
    "includeLaunchExtras" BOOLEAN NOT NULL DEFAULT true,
    "productId" TEXT,
    "plan" JSONB NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DirectorPlan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DirectorPlan_createdAt_idx" ON "DirectorPlan"("createdAt");
