-- CreateEnum
CREATE TYPE "SwarmMissionStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "SwarmTaskStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "AgentHierarchy" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "reportsTo" TEXT,
    "scope" TEXT[],
    "swarm" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentHierarchy_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "SwarmMission" (
    "id" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "niche" TEXT NOT NULL,
    "keywords" TEXT[],
    "markets" TEXT[],
    "projectId" TEXT,
    "plan" JSONB NOT NULL,
    "status" "SwarmMissionStatus" NOT NULL DEFAULT 'QUEUED',
    "mode" TEXT NOT NULL DEFAULT 'SANDBOX',
    "policyVersion" TEXT NOT NULL,
    "runner" TEXT NOT NULL DEFAULT 'web',
    "review" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "SwarmMission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SwarmTask" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "agentKey" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "parentTaskId" TEXT,
    "status" "SwarmTaskStatus" NOT NULL DEFAULT 'QUEUED',
    "progress" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "message" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "SwarmTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SwarmEvent" (
    "id" BIGSERIAL NOT NULL,
    "missionId" TEXT NOT NULL,
    "taskId" TEXT,
    "agentKey" TEXT,
    "type" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "SwarmEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntelligenceReport" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "agentKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "inputHash" TEXT NOT NULL,
    "itemCount" INTEGER NOT NULL,
    "findingCount" INTEGER NOT NULL,
    "report" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IntelligenceReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManagerBrief" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "managerKey" TEXT NOT NULL,
    "headline" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "inputHash" TEXT NOT NULL,
    "brief" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ManagerBrief_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentHierarchy_level_idx" ON "AgentHierarchy"("level");

-- CreateIndex
CREATE INDEX "SwarmMission_createdAt_idx" ON "SwarmMission"("createdAt");

-- CreateIndex
CREATE INDEX "SwarmTask_missionId_idx" ON "SwarmTask"("missionId");

-- CreateIndex
CREATE UNIQUE INDEX "SwarmTask_missionId_agentKey_key" ON "SwarmTask"("missionId", "agentKey");

-- CreateIndex
CREATE INDEX "SwarmEvent_missionId_id_idx" ON "SwarmEvent"("missionId", "id");

-- CreateIndex
CREATE INDEX "IntelligenceReport_missionId_idx" ON "IntelligenceReport"("missionId");

-- CreateIndex
CREATE INDEX "IntelligenceReport_kind_createdAt_idx" ON "IntelligenceReport"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "ManagerBrief_missionId_idx" ON "ManagerBrief"("missionId");

-- CreateIndex
CREATE INDEX "ManagerBrief_createdAt_idx" ON "ManagerBrief"("createdAt");

-- AddForeignKey
ALTER TABLE "AgentHierarchy" ADD CONSTRAINT "AgentHierarchy_reportsTo_fkey" FOREIGN KEY ("reportsTo") REFERENCES "AgentHierarchy"("key") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SwarmMission" ADD CONSTRAINT "SwarmMission_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ResearchProject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SwarmTask" ADD CONSTRAINT "SwarmTask_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "SwarmMission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SwarmTask" ADD CONSTRAINT "SwarmTask_parentTaskId_fkey" FOREIGN KEY ("parentTaskId") REFERENCES "SwarmTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SwarmEvent" ADD CONSTRAINT "SwarmEvent_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "SwarmMission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntelligenceReport" ADD CONSTRAINT "IntelligenceReport_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "SwarmMission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntelligenceReport" ADD CONSTRAINT "IntelligenceReport_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "SwarmTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagerBrief" ADD CONSTRAINT "ManagerBrief_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "SwarmMission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagerBrief" ADD CONSTRAINT "ManagerBrief_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "SwarmTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

