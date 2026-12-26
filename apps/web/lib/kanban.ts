import type { JarvisProposal, Opportunity } from "@evolvix/intelligence";
import type { Column, KanbanCard } from "@/app/jarvis/kanban";

/** Swarm opportunity as the board query returns it (Prisma-free shape, for testing). */
export interface BoardRow {
  missionId: string;
  opportunity: Opportunity;
  proposal: JarvisProposal | null;
  decision: { action: Column; decidedAt: string; project: { id: string; name: string } | null } | null;
}
export interface PendingRow {
  product: { productId: string; name: string; latest: { evaluationId: string; verdict: string; totalScore: number } | null };
  proposal: { type: "APPROVE" | "REJECT" | "HOLD"; rationale: string; runId: string } | null;
}

const FROM_JARVIS: Record<JarvisProposal["action"], Column> = { VALIDATE: "APPROVE", MORE_DATA: "MORE_DATA", DISCARD: "DISCARD" };
const FROM_DECISION: Record<"APPROVE" | "REJECT" | "HOLD", Column> = { APPROVE: "APPROVE", HOLD: "MORE_DATA", REJECT: "DISCARD" };
const CONFIDENCE = { HIGH: "alta", MEDIUM: "media", LOW: "baja" } as const;
const pct = (x: number) => `${Math.round(x * 100)} %`;

/**
 * Kanban Aprobar / Más datos / Descartar: a card sits in the column of the CEO's decision, or else of
 * Jarvis' proposal (opportunities: VALIDATE → Aprobar; products: HOLD → Más datos, REJECT → Descartar).
 * Undecided cards first, then by score.
 */
export function buildKanban(board: BoardRow[], pending: PendingRow[]): KanbanCard[] {
  const opp: KanbanCard[] = board.map(({ missionId, opportunity: o, proposal, decision }) => ({
    kind: "opportunity", id: `opp:${o.key}`, missionId, opportunityKey: o.key, name: o.name, imageUrl: o.imageUrl ?? null, score: o.score,
    confidence: CONFIDENCE[o.confidence], column: decision?.action ?? (proposal ? FROM_JARVIS[proposal.action] : "MORE_DATA"),
    proposal: proposal ? { action: FROM_JARVIS[proposal.action], reason: proposal.reason } : null,
    decision: decision ? { action: decision.action, decidedAt: decision.decidedAt, projectId: decision.project?.id ?? null, projectName: decision.project?.name ?? null } : null,
    signals: [
      o.tiktok ? `TikTok ${Math.round(o.tiktok.dailySales)}/día` : null,
      o.ads ? `Meta ${o.ads.winners} ganadores` : null,
      o.arbitrage && o.arbitrage.direction !== "NONE" ? `Brecha ${o.arbitrage.direction === "US_TO_EU" ? "US→EU" : "EU→US"} ${pct(o.arbitrage.gapScore)}` : null,
      o.factory ? `FOB $${o.factory.unitCostUsd.toFixed(2)}` : null,
      o.conflicts.length ? `${o.conflicts.length} conflicto(s)` : null,
    ].filter((x): x is string => x !== null),
  }));
  const products: KanbanCard[] = pending.filter((p) => p.product.latest).map(({ product: p, proposal }) => ({
    kind: "product", id: `prod:${p.productId}`, productId: p.productId, evaluationId: p.latest!.evaluationId, name: p.name,
    verdict: p.latest!.verdict, score: p.latest!.totalScore, column: proposal ? FROM_DECISION[proposal.type] : "MORE_DATA",
    proposal: proposal ? { action: FROM_DECISION[proposal.type], rationale: proposal.rationale, runId: proposal.runId } : null,
  }));
  const rank = (c: KanbanCard) => (c.kind === "opportunity" && c.decision ? 1 : 0);
  const score = (c: KanbanCard) => (c.kind === "opportunity" ? c.score * 100 : c.score);
  return [...opp, ...products].sort((a, b) => rank(a) - rank(b) || score(b) - score(a) || a.id.localeCompare(b.id));
}
