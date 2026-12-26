/**
 * Mejora 4 · Second demand source over the database: the niche's Xray rows (BSR + monthly sales) fit the curve, the
 * product's latest SP-API BSR in the Xray's marketplace gives today's estimate, the evaluation's Helium 10 demand is the
 * reference. Read-only: it never creates evaluations, alerts or stage changes.
 */
import { DEMAND_POLICY, demandSecondOpinion, type DemandCheck, type DemandPolicy } from "@evolvix/ops";
import type { CandidateInput } from "@evolvix/gatekeeper";
import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";
import { ImportsRepo } from "./imports.js";

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export interface ProductDemand extends DemandCheck { productId: string; name: string; marketplace: string | null; policyVersion: string }

export function createDemandRuntime(opts: { db?: PrismaClient; clock?: () => Date; policy?: DemandPolicy } = {}) {
  const db = opts.db ?? getPrisma();
  const clock = opts.clock ?? (() => new Date());
  const policy = opts.policy ?? DEMAND_POLICY;
  const imports = new ImportsRepo(db);

  async function forProduct(productId: string): Promise<ProductDemand | null> {
    const p = await db.product.findUnique({
      where: { id: productId },
      select: {
        id: true, name: true, projectId: true, primaryMarketplace: true,
        project: { select: { marketplace: true } },
        evaluations: { orderBy: [{ evaluatedAt: "desc" }, { id: "desc" }], take: 1, select: { input: true } },
      },
    });
    if (!p) return null;
    // the Xray describes the niche's marketplace (Helium 10 = Amazon); the BSR must come from the same one
    const marketplace = [p.project?.marketplace, p.primaryMarketplace].find((m) => typeof m === "string" && m.startsWith("AMAZON_")) ?? null;
    const xray = p.projectId ? (await imports.activeRows(p.projectId)).XRAY ?? [] : [];
    const points = xray.map((r) => ({ bsr: n(r.data.bsr) ?? 0, units: n(r.data.monthlySales) ?? 0 }));
    const input = p.evaluations[0]?.input as unknown as CandidateInput | undefined;
    const snap = marketplace ? await db.marketSnapshot.findFirst({
      where: { source: "AMAZON_SPAPI", bsr: { not: null }, listing: { productId, marketplace: marketplace as never } },
      orderBy: [{ observedAt: "desc" }, { id: "desc" }], select: { bsr: true, observedAt: true },
    }) : null;
    const check = demandSecondOpinion({
      helium10Units: input?.signals.monthlyUnits ?? null, bsr: snap?.bsr ?? null, bsrObservedAt: snap?.observedAt.toISOString() ?? null,
      now: clock().toISOString(), points,
    }, policy);
    return { ...check, productId: p.id, name: p.name, marketplace, policyVersion: policy.version };
  }

  /** Every active product with a niche (best first: divergent, consistent, then what is missing). */
  async function overview(): Promise<ProductDemand[]> {
    const products = await db.product.findMany({ where: { stage: { notIn: ["REJECTED", "ARCHIVED"] }, projectId: { not: null } }, select: { id: true }, orderBy: { name: "asc" } });
    const order = { DIVERGENT: 0, CONSISTENT: 1, NO_BSR: 2, NO_CURVE: 3, NO_HELIUM10: 4 } as const;
    const all = (await Promise.all(products.map((x) => forProduct(x.id)))).filter((x): x is ProductDemand => x !== null);
    return all.sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
  }

  return { forProduct, overview, policy };
}
export type DemandRuntime = ReturnType<typeof createDemandRuntime>;
