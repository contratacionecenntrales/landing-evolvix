import { Prisma, type AlertStatus, type PipelineStage, type PrismaClient } from "@prisma/client";
import type { CandidateInput, GatekeeperResult, MarketplaceId } from "@evolvix/gatekeeper";
import type { Briefing } from "@evolvix/jarvis";
import type { FeeQuote, ListingRef, MarketObservation } from "@evolvix/marketplaces";
import {
  OPS_POLICY, type DetectedAlert, type LatestEvaluation, type OpsJobKind, type OpsRunStatus, type OpsStore, type StoredAlert,
} from "@evolvix/ops";
import type { EvaluationsRepo } from "./evaluations.js";

const API_SOURCES = ["AMAZON_SPAPI", "TIKTOK_SHOP_API", "WALMART_API"] as const;
const ACTIVE: AlertStatus[] = ["OPEN", "ACKNOWLEDGED"];
const json = (v: unknown) => v as Prisma.InputJsonValue;
const n = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));

/** Postgres implementation of the operations port + the queries of the Operations/Alerts screens. */
export class OpsRepo implements OpsStore {
  constructor(private readonly db: PrismaClient, private readonly evaluations: EvaluationsRepo) {}

  // ─── OpsStore ───────────────────────────────────────────────────────────────
  async startRun(kind: OpsJobKind, trigger: string, startedAt: Date) {
    return this.db.opsRun.create({ data: { kind, trigger, startedAt }, select: { id: true } });
  }

  async finishRun(id: string, status: OpsRunStatus, finishedAt: Date, stats: Record<string, unknown>, error?: string) {
    await this.db.opsRun.update({ where: { id }, data: { status, finishedAt, stats: json(stats), error: error ?? null } });
  }

  async listingsToSync(productIds?: string[]): Promise<ListingRef[]> {
    const rows = await this.db.marketListing.findMany({
      where: {
        externalId: { not: null },
        product: { stage: { notIn: [...OPS_POLICY.sync.excludeStages] as PipelineStage[] } },
        ...(productIds ? { productId: { in: productIds } } : {}),
      },
      include: { product: true },
      orderBy: [{ productId: "asc" }, { marketplace: "asc" }],
    });
    return rows.map((l) => ({
      listingId: l.id, productId: l.productId, productName: l.product.name, marketplace: l.marketplace as MarketplaceId,
      externalId: l.externalId!, sellingPrice: Number(l.sellingPrice), categoryPath: l.product.category,
      dimensions: {
        lengthCm: Number(l.product.lengthCm), widthCm: Number(l.product.widthCm), heightCm: Number(l.product.heightCm), weightKg: Number(l.product.weightKg),
      },
    }));
  }

  async lastObservation(listingId: string): Promise<MarketObservation | null> {
    const s = await this.db.marketSnapshot.findFirst({
      where: { listingId, source: { in: [...API_SOURCES] }, opsRunId: { not: null } }, orderBy: { observedAt: "desc" },
    });
    return s ? (s.payload as unknown as MarketObservation) : null;
  }

  async saveObservation(listingId: string, obs: MarketObservation, runId: string) {
    await this.db.marketSnapshot.create({
      data: {
        listingId, observedAt: new Date(obs.observedAt), source: obs.source, bsr: obs.bsr ?? null, price: obs.price ?? null,
        reviews: obs.reviews ?? null, rating: obs.rating ?? null, sellerCount: obs.offerCount ?? null, payload: json(obs), opsRunId: runId,
      },
    });
  }

  async lastFeeQuote(listingId: string): Promise<FeeQuote | null> {
    const q = await this.db.feeQuote.findFirst({ where: { listingId }, orderBy: { observedAt: "desc" }, include: { listing: { select: { marketplace: true } } } });
    if (!q) return null;
    return {
      marketplace: q.listing.marketplace as MarketplaceId, externalId: (q.details as { externalId?: string } | null)?.externalId ?? "",
      price: Number(q.price), currency: q.currency, referralFee: Number(q.referralFee), referralRate: Number(q.referralRate),
      fulfillmentFee: n(q.fulfillmentFee), otherFees: Number(q.otherFees), totalFees: Number(q.totalFees), source: q.source,
      sourceLabel: q.sourceLabel, version: q.version, asOf: q.asOf, estimated: q.estimated, mode: q.mode as FeeQuote["mode"],
      details: ((q.details as { items?: FeeQuote["details"] }).items) ?? [],
    };
  }

  async saveFeeQuote(listingId: string, q: FeeQuote, runId: string) {
    await this.db.feeQuote.create({
      data: {
        listingId, opsRunId: runId, observedAt: new Date(), source: q.source, sourceLabel: q.sourceLabel, version: q.version,
        asOf: q.asOf, estimated: q.estimated, mode: q.mode, price: q.price, currency: q.currency as Prisma.FeeQuoteCreateInput["currency"],
        referralFee: q.referralFee, referralRate: q.referralRate, fulfillmentFee: q.fulfillmentFee, otherFees: q.otherFees,
        totalFees: q.totalFees, details: json({ externalId: q.externalId, items: q.details }),
      },
    });
  }

  async latestEvaluation(productId: string): Promise<LatestEvaluation | null> {
    const e = await this.db.gatekeeperEvaluation.findFirst({
      where: { productId }, orderBy: { evaluatedAt: "desc" }, include: { product: { select: { name: true } } },
    });
    if (!e) return null;
    return {
      evaluationId: e.id, productId, productName: e.product.name,
      input: e.input as unknown as CandidateInput, result: e.result as unknown as GatekeeperResult,
    };
  }

  async saveEvaluation(productId: string, input: CandidateInput, result: GatekeeperResult, triggeredBy: string) {
    const e = await this.evaluations.save({ input, result, productId, triggeredBy, keepStage: true });
    return { id: e.id };
  }

  async openAlerts(): Promise<StoredAlert[]> {
    const rows = await this.db.alert.findMany({ where: { status: { in: ACTIVE } }, orderBy: { firstSeenAt: "asc" } });
    return rows.map((a) => ({
      id: a.id, key: a.key, kind: a.kind, stateful: a.stateful, productId: a.productId, listingId: a.listingId,
      severity: a.severity, title: a.title, firstSeenAt: a.firstSeenAt.toISOString(),
    }));
  }

  /**
   * One active alert per key. Seen again: refresh it; an acknowledged EVENT alert that happens
   * again is a new occurrence and re-opens (an acknowledged state alert stays acknowledged).
   */
  async upsertAlert(a: DetectedAlert, at: Date, runId: string) {
    return this.db.$transaction(async (tx) => {
      const active = await tx.alert.findFirst({ where: { key: a.key, status: { in: ACTIVE } } });
      if (active) {
        await tx.alert.update({
          where: { id: active.id },
          data: {
            severity: a.severity, title: a.title, body: a.body, data: json(a.data), lastSeenAt: at, opsRunId: runId,
            occurrences: { increment: 1 },
            ...(!a.stateful && active.status === "ACKNOWLEDGED" ? { status: "OPEN", acknowledgedAt: null, acknowledgedBy: null } : {}),
          },
        });
        return { id: active.id, created: false };
      }
      const created = await tx.alert.create({
        data: {
          key: a.key, kind: a.kind, severity: a.severity, stateful: a.stateful, productId: a.productId, listingId: a.listingId,
          marketplace: a.marketplace, title: a.title, body: a.body, data: json(a.data), firstSeenAt: at, lastSeenAt: at, opsRunId: runId,
        },
        select: { id: true },
      });
      return { id: created.id, created: true };
    });
  }

  async resolveAlerts(ids: string[], at: Date, reason: string) {
    if (!ids.length) return 0;
    const r = await this.db.alert.updateMany({
      where: { id: { in: ids }, status: { in: ACTIVE } }, data: { status: "RESOLVED", resolvedAt: at, resolvedBy: "system", resolution: reason },
    });
    return r.count;
  }

  async saveBriefing(record: { runId: string; generatedAt: Date; trigger: string; briefing: Briefing; alerts: unknown[]; delivery: Record<string, unknown> }) {
    return this.db.briefingRecord.create({
      data: {
        generatedAt: record.generatedAt, trigger: record.trigger, content: json(record.briefing), alerts: json(record.alerts),
        delivery: json(record.delivery), opsRunId: record.runId,
      },
      select: { id: true },
    });
  }

  // ─── Screens ───────────────────────────────────────────────────────────────
  alerts(filter: { status?: AlertStatus[]; limit?: number } = {}) {
    return this.db.alert.findMany({
      where: filter.status ? { status: { in: filter.status } } : {},
      orderBy: [{ status: "asc" }, { severity: "asc" }, { lastSeenAt: "desc" }],
      take: filter.limit ?? 200,
      include: { product: { select: { id: true, name: true, stage: true, evaluations: { orderBy: { evaluatedAt: "desc" }, take: 1, select: { id: true } } } } },
    });
  }

  async alertCounts() {
    const rows = await this.db.alert.groupBy({ by: ["status", "severity"], _count: { _all: true } });
    const out = { open: 0, acknowledged: 0, critical: 0 };
    for (const r of rows) {
      if (r.status === "OPEN") out.open += r._count._all;
      if (r.status === "ACKNOWLEDGED") out.acknowledged += r._count._all;
      if (r.status !== "RESOLVED" && r.severity === "CRITICAL") out.critical += r._count._all;
    }
    return out;
  }

  /** CEO actions. Acknowledge keeps the alert active (state alerts still auto-close); resolve closes it. */
  async setAlertStatus(id: string, status: "ACKNOWLEDGED" | "RESOLVED", by: string, at: Date, resolution?: string) {
    const data = status === "ACKNOWLEDGED"
      ? { status, acknowledgedAt: at, acknowledgedBy: by }
      : { status, resolvedAt: at, resolvedBy: by, resolution: resolution ?? "cerrada por el CEO" };
    const r = await this.db.alert.updateMany({ where: { id, status: { in: ACTIVE } }, data });
    return r.count === 1;
  }

  runs(limit = 20) {
    return this.db.opsRun.findMany({ orderBy: { startedAt: "desc" }, take: limit });
  }

  latestBriefing() {
    return this.db.briefingRecord.findFirst({ orderBy: { generatedAt: "desc" } });
  }

  /** Every synced listing with its latest observation and fee quote. */
  async listingsOverview() {
    const listings = await this.db.marketListing.findMany({
      where: { externalId: { not: null } },
      include: {
        product: { select: { id: true, name: true, stage: true } },
        snapshots: { where: { opsRunId: { not: null } }, orderBy: { observedAt: "desc" }, take: 2 },
        feeQuotes: { orderBy: { observedAt: "desc" }, take: 1 },
      },
      orderBy: [{ product: { name: "asc" } }, { marketplace: "asc" }],
    });
    return listings.map((l) => {
      const [last, prev] = l.snapshots;
      const fee = l.feeQuotes[0];
      return {
        listingId: l.id, productId: l.productId, productName: l.product.name, stage: l.product.stage, marketplace: l.marketplace,
        externalId: l.externalId!, sellingPrice: Number(l.sellingPrice), currency: l.currency,
        observation: (last?.payload ?? null) as MarketObservation | null,
        previousPrice: prev?.price ? Number(prev.price) : null,
        fee: fee ? {
          source: fee.source, sourceLabel: fee.sourceLabel, estimated: fee.estimated, referralFee: Number(fee.referralFee),
          referralRate: Number(fee.referralRate), fulfillmentFee: n(fee.fulfillmentFee), totalFees: Number(fee.totalFees), asOf: fee.asOf,
        } : null,
      };
    });
  }

  /** Assign the marketplace id (ASIN / TikTok product / Walmart item) of a listing. */
  async setExternalId(productId: string, marketplace: MarketplaceId, externalId: string | null) {
    return this.db.marketListing.update({
      where: { productId_marketplace: { productId, marketplace } }, data: { externalId },
    });
  }
}
