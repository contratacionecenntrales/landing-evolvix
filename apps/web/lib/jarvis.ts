import "server-only";
import { monotonicClock } from "@evolvix/agents";
import {
  awaitsDecision, buildBriefing, createEmbedder, createJarvisLlms, DECISION_LABEL, fmt, JarvisCore, JarvisMemory,
  type DecisionType, type JarvisTurnInput,
} from "@evolvix/jarvis";
import type { GatekeeperPolicy } from "@evolvix/gatekeeper";
import { getRepos } from "./niche";
import { getSwarm, missionPort } from "./swarm";
import { getAgentDispatch } from "./agents";

/** Jarvis bound to the database (traces, pgvector memory, pipeline) and the configured mode. */
export function getJarvis(gatekeeper?: GatekeeperPolicy) {
  const repos = getRepos();
  const { jarvis, agents } = createJarvisLlms(process.env);
  return new JarvisCore({
    llm: jarvis, agentLlm: agents, store: repos.agentRuns, data: repos.jarvisData, memory: getMemory(),
    clock: monotonicClock(() => new Date()), missions: missionPort(),
    // F10·E2: the policy in force (code policy or the calibrated version the CEO accepted)
    ...(gatekeeper ? { gatekeeper } : {}),
    // F9: with Redis the delegated agents run in `pnpm worker` (the turn waits and streams their progress);
    // without it they run in this process, as before.
    agentDispatch: getAgentDispatch().mode === "queued" ? getAgentDispatch().jarvisDispatch : null,
  });
}

export function getMemory() {
  return new JarvisMemory(createEmbedder(process.env), getRepos().memory);
}

export const CONVERSATION_ID = /^conv_[a-z0-9-]{8,64}$/;

/** Previous turns of a conversation as model history (successful turns only). */
export async function conversationHistory(conversationId: string): Promise<NonNullable<JarvisTurnInput["history"]>> {
  const turns = await getRepos().agentRuns.conversation(conversationId);
  return turns.filter((t) => t.status === "SUCCEEDED" && t.answer).flatMap((t) => [
    { role: "user" as const, text: t.message },
    { role: "assistant" as const, text: t.answer },
  ]);
}

/** Everything the Command Center shows besides the chat. */
export async function commandCenter(now: Date) {
  const repos = getRepos();
  const since = new Date(now.getTime() - 24 * 3_600_000);
  const [pipeline, runs, proposals, memories, decisions, conversations, marketAlerts] = await Promise.all([
    repos.jarvisData.pipeline(), repos.jarvisData.recentRuns(since), repos.agentRuns.latestProposals(),
    repos.memory.recent({ limit: 8 }), repos.decisions.list({ limit: 50 }), repos.agentRuns.conversations(8),
    repos.jarvisData.marketAlerts(),
  ]);
  const briefing = buildBriefing(pipeline, runs, now);
  const pending = pipeline.filter(awaitsDecision)
    .sort((a, b) => (b.latest?.totalScore ?? 0) - (a.latest?.totalScore ?? 0))
    .map((p) => ({ product: p, proposal: p.latest ? proposals.get(p.latest.evaluationId) ?? null : null }));
  const focusOptions = pipeline
    .filter((p) => p.latest && p.stage !== "ARCHIVED")
    .map((p) => ({ evaluationId: p.latest!.evaluationId, label: `${p.name} · ${fmt.num(p.latest!.totalScore, 1)} ${p.latest!.verdict}` }));
  const decidedByEvaluation: Record<string, string> = {};
  for (const d of decisions) if (d.evaluationId && !decidedByEvaluation[d.evaluationId]) decidedByEvaluation[d.evaluationId] = d.type;
  const swarm = await swarmOverview();
  return { briefing, pending, memories, decisions: decisions.slice(0, 6), decidedByEvaluation, conversations, focusOptions, marketAlerts, ...swarm };
}

/** Level 2 summaries, the swarm's latest mission (live panel) and the opportunity Kanban. Never breaks the page. */
async function swarmOverview() {
  try {
    const { repo } = getSwarm();
    const [managers, board, latestId] = await Promise.all([repo.managerSummaries(), repo.opportunityBoard(), repo.latestMissionId()]);
    const latest = latestId ? await repo.missionView(latestId) : null;
    return {
      managers, board, swarmError: null as string | null,
      latestMission: latest ? { id: latest.mission.id, query: latest.mission.plan.query, status: latest.mission.status, events: latest.events } : null,
    };
  } catch (e) {
    return { managers: { market: null, supply: [], growth: [] }, board: [], latestMission: null, swarmError: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * The CEO's decision: Decision row + pipeline stage change (one transaction), then a DECISION
 * memory so Jarvis recalls it in later conversations.
 */
export async function recordDecision(input: {
  productId: string; evaluationId: string | null; type: DecisionType; rationale: string; jarvisRunId: string | null; decidedAt: Date; decidedBy?: string;
}) {
  const { decision, productName } = await getRepos().decisions.decide({ ...input, decidedBy: input.decidedBy ?? "CEO" });
  await getMemory().remember({
    kind: "DECISION", productId: input.productId, sourceKey: `decision:${decision.id}`, createdAt: input.decidedAt,
    content: `${fmt.isoDate(input.decidedAt)} · Decisión del CEO sobre ${productName}: ${DECISION_LABEL[input.type]}. ${input.rationale}`,
    metadata: { decisionId: decision.id, evaluationId: input.evaluationId, jarvisRunId: input.jarvisRunId },
  });
  return { decision, productName };
}
