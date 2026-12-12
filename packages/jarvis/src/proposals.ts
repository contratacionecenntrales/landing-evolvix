import type { AgentReport, DepartmentAgent } from "@evolvix/agents";
import type { DecisionType, EvaluationSummary } from "./data.js";
import { AGENT_NAME } from "./briefing.js";
import { num } from "./format.js";

export interface DelegatedOutcome {
  agent: DepartmentAgent;
  runId: string;
  status: "SUCCEEDED" | "FAILED";
  recommendation: AgentReport["recommendation"] | null;
  summary: string | null;
}

/** A recommendation for the CEO. Jarvis never decides: the CEO approves or rejects in the Command Center. */
export interface DecisionProposal {
  productId: string;
  productName: string;
  evaluationId: string;
  type: DecisionType;
  rationale: string;
  basis: {
    verdict: string; score: number; agents: Array<{ agent: DepartmentAgent; runId: string; recommendation: string | null }>;
    /** Head of Product & Supply Chain's verdict when Sourcing/CFO/Compliance took part. */
    supply?: { recommendation: "GO" | "NO_GO" | "REVIEW"; headline: string };
    /** Head of Growth & Launch's verdict when Listing/Media Buyer took part. */
    growth?: { recommendation: "GO" | "NO_GO" | "REVIEW"; headline: string };
  };
}

/** What the proposal rule needs from a Manager's brief. */
export interface BriefVerdict {
  managerKey: string;
  recommendation: "GO" | "NO_GO" | "REVIEW";
  headline: string;
  conflicts?: Array<{ title: string; effect: string }>;
}
const MANAGER_NAME: Record<string, string> = { HEAD_PRODUCT_SUPPLY: "Head of Product & Supply Chain", HEAD_GROWTH: "Head of Growth & Launch" };

/**
 * Deterministic proposal rule (SANDBOX, and the reference the LIVE model is told to follow):
 * Gatekeeper REJECT, any agent NO_GO or any Manager brief NO_GO → REJECT; Gatekeeper PASS, every agent
 * GO/INFO and every brief (if any) GO → APPROVE; anything else (REVIEW verdict, an agent asking for
 * review, a failed agent, Manager conditions to resolve) → HOLD.
 */
export function proposeDecision(
  e: EvaluationSummary, outcomes: DelegatedOutcome[], briefs: BriefVerdict[] = [],
): { type: DecisionType; rationale: string } {
  const noGo = outcomes.filter((o) => o.recommendation === "NO_GO");
  const review = outcomes.filter((o) => o.recommendation === "REVIEW");
  const failed = outcomes.filter((o) => o.status === "FAILED");
  const score = `${num(e.totalScore, 1)}/100`;
  const points = (b: BriefVerdict) => (b.conflicts ?? []).filter((c) => c.effect !== "NOTED").map((c) => c.title);
  const name = (b: BriefVerdict) => MANAGER_NAME[b.managerKey] ?? b.managerKey;
  const vetoes = briefs.filter((b) => b.recommendation === "NO_GO");
  if (e.verdict === "REJECT" || noGo.length || vetoes.length) {
    const why = [
      ...(e.verdict === "REJECT" ? [`Gatekeeper REJECT (${score})${e.knockouts.length ? `: ${e.knockouts.join("; ")}` : ""}`] : []),
      ...noGo.map((o) => `${AGENT_NAME[o.agent]} desaconseja: ${trimDot(o.summary ?? "")}`.trim()),
      ...(!noGo.length && e.verdict !== "REJECT" ? vetoes.map((b) => `${name(b)}: ${points(b).join("; ") || "veto"}`) : []),
    ];
    return { type: "REJECT", rationale: why.join(" · ") };
  }
  if (e.verdict === "PASS" && !review.length && !failed.length && briefs.every((b) => b.recommendation === "GO")) {
    return { type: "APPROVE", rationale: `Gatekeeper PASS (${score}) y ${outcomes.length ? "todos los agentes consultados dan luz verde" : "sin objeciones"}.` };
  }
  const names = (xs: DelegatedOutcome[]) => xs.map((o) => AGENT_NAME[o.agent]).join(", ");
  const why = [
    e.verdict === "REVIEW" ? `Gatekeeper REVIEW (${score}): ${e.verdictReasons.slice(0, 2).map(trimDot).join("; ")}` : `Gatekeeper ${e.verdict} (${score})`,
    ...(review.length ? [`piden revisión: ${names(review)} (condiciones en sus informes)`] : []),
    ...(failed.length ? [`sin informe: ${names(failed)}`] : []),
    ...briefs.filter((b) => b.recommendation === "REVIEW" && points(b).length).map((b) => `${name(b)} pide resolver: ${points(b).join("; ")}`),
  ];
  return { type: "HOLD", rationale: why.join(" · ") };
}

const trimDot = (t: string) => t.trim().replace(/[.\s]+$/, "");
