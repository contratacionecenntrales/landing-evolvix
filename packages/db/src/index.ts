import { getPrisma } from "./client.js";
import { AgentRunsRepo } from "./agent-runs.js";
import { EvaluationsRepo } from "./evaluations.js";
import { ImportsRepo } from "./imports.js";
import { ProjectsRepo } from "./projects.js";

export { getPrisma, PrismaClient } from "./client.js";
export { ProjectsRepo, type CreateProjectInput } from "./projects.js";
export { ImportsRepo, REPORT_SOURCE, reportOfSource, type ActiveRows } from "./imports.js";
export { EvaluationsRepo, type SaveEvaluationInput } from "./evaluations.js";
export { AgentRunsRepo } from "./agent-runs.js";
export type { Marketplace, Verdict, PipelineStage, DataSource, AgentKind } from "@prisma/client";

/** Repositories bound to one Prisma client (dependency injection point). */
export function createRepos(db = getPrisma()) {
  return { projects: new ProjectsRepo(db), imports: new ImportsRepo(db), evaluations: new EvaluationsRepo(db), agentRuns: new AgentRunsRepo(db) };
}
export type Repos = ReturnType<typeof createRepos>;
