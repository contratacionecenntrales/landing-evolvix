import { getPrisma } from "./client.js";
import { AgentRunsRepo } from "./agent-runs.js";
import { DatasetsRepo } from "./datasets.js";
import { DecisionsRepo } from "./decisions.js";
import { JarvisDataRepo } from "./jarvis-data.js";
import { MemoryRepo } from "./memory.js";
import { ImportsRepo } from "./imports.js";
import { ProjectsRepo } from "./projects.js";
import { OpsRepo } from "./ops.js";
import { SwarmRepo } from "./swarm.js";
import { PortfolioRepo } from "./portfolio.js";
import { EvaluationsRepo as Evals } from "./evaluations.js";

export { getPrisma, pooled, PrismaClient } from "./client.js";
export { ProjectsRepo, type CreateProjectInput } from "./projects.js";
export { ImportsRepo, REPORT_SOURCE, reportOfSource, type ActiveRows } from "./imports.js";
export { EvaluationsRepo, type SaveEvaluationInput } from "./evaluations.js";
export { AgentRunsRepo, RunNotQueuedError } from "./agent-runs.js";
export { DatasetsRepo } from "./datasets.js";
export { DecisionsRepo, type CeoDecision, type DecideInput } from "./decisions.js";
export { JarvisDataRepo } from "./jarvis-data.js";
export { MemoryRepo } from "./memory.js";
export { OpsRepo } from "./ops.js";
export { SwarmRepo } from "./swarm.js";
export { PortfolioRepo, type PortfolioSource, type CreatePortfolioRun, type BulkError } from "./portfolio.js";
export type { Marketplace, Verdict, PipelineStage, DataSource, AgentKind, AlertStatus, AlertSeverity } from "@prisma/client";

/** Repositories bound to one Prisma client (dependency injection point). */
export function createRepos(db = getPrisma()) {
  const imports = new ImportsRepo(db);
  const datasets = new DatasetsRepo(db);
  const evaluations = new Evals(db);
  return {
    projects: new ProjectsRepo(db), imports, evaluations, agentRuns: new AgentRunsRepo(db), ops: new OpsRepo(db, evaluations),
    datasets, decisions: new DecisionsRepo(db), swarm: new SwarmRepo(db, imports), portfolio: new PortfolioRepo(db), memory: new MemoryRepo(db), jarvisData: new JarvisDataRepo(db, imports, datasets),
  };
}
export type Repos = ReturnType<typeof createRepos>;
export { createOpsRuntime, type OpsRuntime } from "./ops-runtime.js";
export { createSwarmRuntime, type SwarmRuntime } from "./swarm-runtime.js";
export { createPortfolioRuntime, type PortfolioRuntime } from "./portfolio-runtime.js";
export { createAgentRuntime, type AgentRuntimeHandle, type AgentRunRequest, type DispatchMode } from "./agent-runtime.js";
export { createGoLiveRuntime, findMigrationsDir, type GoLiveRuntime } from "./golive-runtime.js";
export { createConnectionsRuntime, type ConnectionsRuntime, type ReadinessRun, type ReadinessRunOptions } from "./connections-runtime.js";
export { createLearningRuntime, activeGatekeeperPolicy, LaunchNotRecordedError, type LearningRuntime, type ActivePolicy, type RecordLaunchInput, type ReadingConfirmation, type LearningNotice } from "./learning.js";
export { createImprovementRuntime, type ImprovementRuntime, type ImprovementAuditResult } from "./improvement-runtime.js";
export { createAutopilotRuntime, CODE_AGENT_CRON, type AutopilotRuntime, type AutopilotCycleResult, type ActionResult } from "./autopilot-runtime.js";
export * from "./winners-runtime.js";
export * from "./director-runtime.js";
export * from "./heads-runtime.js";
export { createMissionRuntime, type MissionRuntime } from "./mission-runtime.js";
export * from "./expansion-runtime.js";
export { createHeartbeatRuntime, type HeartbeatRuntime } from "./heartbeat-runtime.js";
export { createSpendRuntime, startOfLocalDay, type SpendRuntime } from "./spend-runtime.js";
export { createReviewMiningRuntime, competitorAsins, reviewCountry, type ReviewMiningResult, type ReviewMiningRuntime } from "./reviews-runtime.js";
export { createDemandRuntime, type DemandRuntime, type ProductDemand } from "./demand-runtime.js";
export { createCompetitorWatchRuntime, type CompetitorWatchRuntime } from "./competitors-runtime.js";
export { createAccessRuntime, hashPassword, verifyPassword, summarizeArgs, ROLES, ROLE_LABEL, MIN_USER_PASSWORD, USER_AREAS, normalizeAreas, type UserArea, type AccessRuntime, type AuditInput, type Role } from "./access-runtime.js";
export { createMarketsRuntime, type MarketsRuntime } from "./markets-runtime.js";
export { createLiveRuntime, type LiveRuntime } from "./live-runtime.js";
export * from "./outreach-runtime.js";
export * from "./brain-runtime.js";
export * from "./catalog-runtime.js";
export { createSellerIntelRuntime, toSellerRow, type SellerIntelRuntime } from "./sellers-runtime.js";
export { AdBrainError, createAdBrainRuntime, type AdBrainRoundView, type AdBrainRuntime } from "./adbrain-runtime.js";
export * from "./vault-runtime.js";
export * from "./maintenance-runtime.js";
