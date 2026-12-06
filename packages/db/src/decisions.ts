import type { PipelineStage, PrismaClient } from "@prisma/client";

export type CeoDecision = "APPROVE" | "REJECT" | "HOLD";

const STAGE_AFTER: Record<CeoDecision, PipelineStage> = { APPROVE: "APPROVED", REJECT: "REJECTED", HOLD: "REVIEW" };

export interface DecideInput {
  productId: string;
  evaluationId: string | null;
  type: CeoDecision;
  rationale: string;
  decidedBy: string;
  decidedAt: Date;
  jarvisRunId?: string | null;
}

/** CEO decisions: the record plus the pipeline stage change, in one transaction. */
export class DecisionsRepo {
  constructor(private readonly db: PrismaClient) {}

  decide(d: DecideInput) {
    return this.db.$transaction(async (tx) => {
      const product = await tx.product.findUniqueOrThrow({ where: { id: d.productId }, select: { id: true, name: true, stage: true } });
      const stageAfter = STAGE_AFTER[d.type];
      await tx.product.update({ where: { id: d.productId }, data: { stage: stageAfter } });
      const decision = await tx.decision.create({
        data: {
          productId: d.productId, evaluationId: d.evaluationId, type: d.type, rationale: d.rationale, decidedBy: d.decidedBy,
          decidedAt: d.decidedAt, jarvisRunId: d.jarvisRunId ?? null, stageBefore: product.stage, stageAfter,
        },
      });
      return { decision, productName: product.name };
    });
  }

  list(opts: { productId?: string; limit?: number } = {}) {
    return this.db.decision.findMany({
      where: opts.productId ? { productId: opts.productId } : {},
      orderBy: { decidedAt: "desc" },
      take: opts.limit ?? 20,
      include: { product: { select: { name: true } } },
    });
  }
}
