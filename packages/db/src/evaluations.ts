import type { PipelineStage, Prisma, PrismaClient } from "@prisma/client";
import { MARKETPLACE_PROFILES, type CandidateInput, type GatekeeperResult } from "@evolvix/gatekeeper";

const STAGE_BY_VERDICT: Record<GatekeeperResult["verdict"], PipelineStage> = {
  PASS: "REVIEW", // awaiting CEO approval
  REVIEW: "REVIEW",
  REJECT: "REJECTED",
};

export interface SaveEvaluationInput {
  input: CandidateInput;
  result: GatekeeperResult;
  projectId?: string;
  /** Re-evaluate an existing product instead of creating one. */
  productId?: string;
  triggeredBy?: string;
  /** Re-evaluation (e.g. fresh fees): do not move the product through the pipeline. */
  keepStage?: boolean;
}

export class EvaluationsRepo {
  constructor(private readonly db: PrismaClient) {}

  /** Persist the full auditable evaluation (input snapshot, result, per-metric rows). */
  save({ input, result, projectId, productId, triggeredBy, keepStage }: SaveEvaluationInput) {
    const p = input.product;
    return this.db.$transaction(async (tx) => {
      const productData = {
        name: p.name, category: p.category, primaryMarketplace: input.primaryMarketplace,
        lengthCm: p.dimensions.lengthCm, widthCm: p.dimensions.widthCm, heightCm: p.dimensions.heightCm,
        weightKg: p.dimensions.weightKg, attributes: p.attributes as unknown as Prisma.InputJsonValue,
        ...(keepStage && productId ? {} : { stage: STAGE_BY_VERDICT[result.verdict] }),
      };
      const product = productId
        ? await tx.product.update({ where: { id: productId }, data: productData })
        : await tx.product.create({ data: { ...productData, projectId: projectId ?? null } });

      for (const m of input.markets) {
        const data = {
          sellingPrice: m.sellingPrice, currency: MARKETPLACE_PROFILES[m.marketplace].currency,
          dutyRate: m.dutyRate, additionalTariffRate: m.additionalTariffRate, returnRate: m.returnRate,
          unsellableReturnShare: m.unsellableReturnShare, avgMonthsInStorage: m.avgMonthsInStorage,
          referralRate: m.referralRate ?? null, fulfillmentFee: m.fulfillmentFee ?? null, vatRate: m.vatRate ?? null,
          storageCostPerUnitMonth: m.storageCostPerUnitMonth ?? null, inboundFeePerUnit: m.inboundFeePerUnit ?? null,
          returnProcessingFee: m.returnProcessingFee ?? null, affiliateCommissionRate: m.affiliateCommissionRate ?? null,
          affiliateOrderShare: m.affiliateOrderShare ?? null,
        };
        await tx.marketListing.upsert({
          where: { productId_marketplace: { productId: product.id, marketplace: m.marketplace } },
          create: { productId: product.id, marketplace: m.marketplace, ...data },
          update: data,
        });
      }

      return tx.gatekeeperEvaluation.create({
        data: {
          productId: product.id,
          policyVersion: result.policyVersion,
          inputHash: result.inputHash,
          evaluatedAt: new Date(result.evaluatedAt),
          totalScore: result.totalScore,
          verdict: result.verdict,
          verdictReasons: result.verdictReasons,
          input: input as unknown as Prisma.InputJsonValue,
          result: result as unknown as Prisma.InputJsonValue,
          triggeredBy: triggeredBy ?? null,
          metrics: {
            create: result.metrics.map((m) => ({
              metricId: m.id, weight: m.weight, score: m.score, points: m.points, dataComplete: m.dataComplete,
              components: m.components, observed: m.observed as Prisma.InputJsonValue, explanation: m.explanation,
            })),
          },
        },
        include: { product: true },
      });
    });
  }

  list(limit = 50) {
    return this.db.gatekeeperEvaluation.findMany({
      orderBy: [{ evaluatedAt: "desc" }, { id: "desc" }], // ties (same instant) → the newest row first
      take: limit,
      select: {
        id: true, totalScore: true, verdict: true, evaluatedAt: true, policyVersion: true,
        product: { select: { id: true, name: true, category: true, primaryMarketplace: true, stage: true, projectId: true } },
      },
    });
  }

  async get(id: string) {
    const e = await this.db.gatekeeperEvaluation.findUnique({ where: { id }, include: { product: true } });
    if (!e) return null;
    return { ...e, input: e.input as unknown as CandidateInput, result: e.result as unknown as GatekeeperResult };
  }
}
