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
  basis: { verdict: string; score: number; agents: Array<{ agent: DepartmentAgent; runId: string; recommendation: string | null }> };
}

/**
 * Deterministic proposal rule (SANDBOX, and the reference the LIVE model is told to follow):
 * Gatekeeper REJECT or any agent NO_GO → REJECT; Gatekeeper PASS and every agent GO/INFO →
 * APPROVE; anything else (REVIEW verdict, an agent asking for review, a failed agent) → HOLD.
 */
export function proposeDecision(e: EvaluationSummary, outcomes: DelegatedOutcome[]): { type: DecisionType; rationale: string } {
  const noGo = outcomes.filter((o) => o.recommendation === "NO_GO");
  const review = outcomes.filter((o) => o.recommendation === "REVIEW");
  const failed = outcomes.filter((o) => o.status === "FAILED");
  const score = `${num(e.totalScore, 1)}/100`;
  if (e.verdict === "REJECT" || noGo.length) {
    const why = [
      ...(e.verdict === "REJECT" ? [`Gatekeeper REJECT (${score})${e.knockouts.length ? `: ${e.knockouts.join("; ")}` : ""}`] : []),
      ...noGo.map((o) => `${AGENT_NAME[o.agent]} desaconseja: ${trimDot(o.summary ?? "")}`.trim()),
    ];
    return { type: "REJECT", rationale: why.join(" · ") };
  }
  if (e.verdict === "PASS" && !review.length && !failed.length) {
    return { type: "APPROVE", rationale: `Gatekeeper PASS (${score}) y ${outcomes.length ? "todos los agentes consultados dan luz verde" : "sin objeciones"}.` };
  }
  const names = (xs: DelegatedOutcome[]) => xs.map((o) => AGENT_NAME[o.agent]).join(", ");
  const why = [
    e.verdict === "REVIEW" ? `Gatekeeper REVIEW (${score}): ${e.verdictReasons.slice(0, 2).map(trimDot).join("; ")}` : `Gatekeeper ${e.verdict} (${score})`,
    ...(review.length ? [`piden revisión: ${names(review)} (condiciones en sus informes)`] : []),
    ...(failed.length ? [`sin informe: ${names(failed)}`] : []),
  ];
  return { type: "HOLD", rationale: why.join(" · ") };
}

const trimDot = (t: string) => t.trim().replace(/[.\s]+$/, "");
