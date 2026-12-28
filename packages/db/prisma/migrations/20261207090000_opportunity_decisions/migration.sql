-- CreateEnum
CREATE TYPE "OpportunityAction" AS ENUM ('APPROVE', 'MORE_DATA', 'DISCARD');

-- CreateTable
CREATE TABLE "OpportunityDecision" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "opportunityKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "action" "OpportunityAction" NOT NULL,
    "proposedAction" TEXT,
    "score" DOUBLE PRECISION NOT NULL,
    "note" TEXT,
    "projectId" TEXT,
    "decidedBy" TEXT NOT NULL DEFAULT 'CEO',
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpportunityDecision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OpportunityDecision_opportunityKey_decidedAt_idx" ON "OpportunityDecision"("opportunityKey", "decidedAt");

-- CreateIndex
CREATE INDEX "OpportunityDecision_missionId_idx" ON "OpportunityDecision"("missionId");

-- AddForeignKey
ALTER TABLE "OpportunityDecision" ADD CONSTRAINT "OpportunityDecision_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "SwarmMission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityDecision" ADD CONSTRAINT "OpportunityDecision_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ResearchProject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

