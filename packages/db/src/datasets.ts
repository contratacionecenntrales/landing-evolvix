import type { Prisma, PrismaClient } from "@prisma/client";
import type { ReviewInput, SupplierQuoteInput } from "@evolvix/agents";
import { canonicalJson, sha256 } from "@evolvix/gatekeeper";

/** Snapshots of agent input data per product (latest of each kind is active). */
export class DatasetsRepo {
  constructor(private readonly db: PrismaClient) {}

  /** Store a snapshot unless it is identical to the active one. */
  async save(productId: string, kind: "COMPETITOR_REVIEWS" | "SUPPLIER_QUOTES", rows: ReviewInput[] | SupplierQuoteInput[]) {
    const contentHash = sha256(canonicalJson(rows));
    const latest = await this.latest(productId, kind);
    if (latest?.contentHash === contentHash) return { id: latest.id, created: false };
    const r = await this.db.productDataset.create({
      data: { productId, kind, rows: rows as unknown as Prisma.InputJsonValue, rowCount: rows.length, contentHash },
      select: { id: true },
    });
    return { id: r.id, created: true };
  }

  latest(productId: string, kind: "COMPETITOR_REVIEWS" | "SUPPLIER_QUOTES") {
    return this.db.productDataset.findFirst({ where: { productId, kind }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  }

  async active(productId: string): Promise<{ reviews: ReviewInput[]; quotes: SupplierQuoteInput[] }> {
    const [r, q] = await Promise.all([this.latest(productId, "COMPETITOR_REVIEWS"), this.latest(productId, "SUPPLIER_QUOTES")]);
    return { reviews: (r?.rows ?? []) as unknown as ReviewInput[], quotes: (q?.rows ?? []) as unknown as SupplierQuoteInput[] };
  }
}
