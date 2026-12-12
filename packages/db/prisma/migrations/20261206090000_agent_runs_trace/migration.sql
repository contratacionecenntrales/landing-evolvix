-- AlterTable
ALTER TABLE "AgentRun" ADD COLUMN     "evaluationId" TEXT,
ADD COLUMN     "mode" TEXT NOT NULL DEFAULT 'SANDBOX',
ADD COLUMN     "model" TEXT,
ADD COLUMN     "policyVersion" TEXT,
ADD COLUMN     "projectId" TEXT;

-- CreateIndex
CREATE INDEX "AgentRun_projectId_startedAt_idx" ON "AgentRun"("projectId", "startedAt");

-- CreateIndex
CREATE INDEX "AgentRun_parentRunId_idx" ON "AgentRun"("parentRunId");

-- AddForeignKey
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ResearchProject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

