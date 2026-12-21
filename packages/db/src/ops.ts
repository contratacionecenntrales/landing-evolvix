import { Prisma, type AlertStatus, type Marketplace, type PipelineStage, type PrismaClient } from "@prisma/client";
import type { CandidateInput, GatekeeperResult, MarketplaceId } from "@evolvix/gatekeeper";
import type { Briefing } from "@evolvix/jarvis";
import type { FeeQuote, ListingRef, MarketObservation } from "@evolvix/marketplaces";
import {
  OPS_POLICY, type DetectedAlert, type LatestEvaluation, type MarketStudyResult, type OpsJobKind, type OpsRunStatus, type OpsStore,
  type StoredAlert, type StudyTarget,
} from "@evolvix/ops";
import type { EvaluationsRepo } from "./evaluations.js";

const API_SOURCES = ["AMAZON_SPAPI", "TIKTOK_SHOP_API", "WALMART_API"] as const;
const ACTIVE: AlertStatus[] = ["OPEN", "ACKNOWLEDGED"];
const json = (v: unknown) => v as Prisma.InputJsonValue;
const n = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));

/** Postgres implementation of the operations port + the queries of the Operations/Alerts screens. */
/** Mercados: an alert belongs to a market by its own marketplace or, when it has none, by its product's main one. */
function alertsInMarket(marketplaces?: Marketplace[] | null): Prisma.AlertWhereInput {
  if (!marketplaces) return {};
  return { OR: [{ marketplace: { in: marketplaces } }, { marketplace: null, product: { primaryMarketplace: { in: marketplaces } } }] };
}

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

  async studyTargets(productIds?: string[]): Promise<StudyTarget[]> {
    const products = await this.db.product.findMany({
      where: {
        stage: { notIn: [...OPS_POLICY.study.excludeStages] as PipelineStage[] },
        ...(productIds ? { id: { in: productIds } } : {}),
      },
      select: { id: true, name: true, referenceAsin: true, listings: { where: { externalId: { not: null } }, select: { marketplace: true, externalId: true } } },
      orderBy: { createdAt: "asc" },
    });
    const out: StudyTarget[] = [];
    for (const p of products) {
      const amazon = p.listings.filter((l) => l.marketplace.startsWith("AMAZON_"))
        .sort((a, b) => Number(b.marketplace === "AMAZON_US") - Number(a.marketplace === "AMAZON_US"));
      const asin = p.referenceAsin ?? amazon[0]?.externalId ?? null;
      if (asin) out.push({ productId: p.id, productName: p.name, asin });
    }
    return out;
  }

  async saveMarketStudy(runId: string, study: MarketStudyResult) {
    return this.db.marketStudy.create({
      data: {
        productId: study.productId, opsRunId: runId, asin: study.asin, generatedAt: new Date(study.generatedAt), policyVersion: study.version,
        evaluationId: study.evaluationId, listed: study.summary.listed, viable: study.summary.viable,
        bestMarketplace: study.summary.best?.marketplace ?? null,
        images: json(study.images), rows: json(study.rows), summary: json({ ...study.summary, modes: study.modes }),
      },
      select: { id: true },
    });
  }

  // ─── Screens ───────────────────────────────────────────────────────────────
  /** Every product with its latest market study (null when it has none yet) — the /productos grid. */
  async productsWithStudies() {
    const products = await this.db.product.findMany({
      where: { stage: { not: "ARCHIVED" } },
      select: {
        id: true, name: true, category: true, stage: true, primaryMarketplace: true, referenceAsin: true, projectId: true,
        listings: { where: { externalId: { not: null }, marketplace: { in: ["AMAZON_US", "AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES", "AMAZON_PT"] } }, select: { marketplace: true, externalId: true } },
        marketStudies: { orderBy: [{ generatedAt: "desc" }, { createdAt: "desc" }], take: 1 },
      },
      orderBy: { createdAt: "desc" },
    });
    return products.map((p) => {
      const st = p.marketStudies[0];
      const listingAsin = [...p.listings].sort((a, b) => Number(b.marketplace === "AMAZON_US") - Number(a.marketplace === "AMAZON_US"))[0]?.externalId ?? null;
      return {
        id: p.id, name: p.name, category: p.category, stage: p.stage, primaryMarketplace: p.primaryMarketplace, projectId: p.projectId,
        asin: p.referenceAsin ?? listingAsin,
        study: st ? {
          id: st.id, asin: st.asin, generatedAt: st.generatedAt, listed: st.listed, viable: st.viable, bestMarketplace: st.bestMarketplace,
          images: st.images as unknown as MarketStudyResult["images"], rows: st.rows as unknown as MarketStudyResult["rows"],
          summary: st.summary as unknown as MarketStudyResult["summary"] & { modes: string[] },
        } : null,
      };
    });
  }

  /** A product's latest market study and the dates of the previous ones. */
  async productStudy(productId: string) {
    const product = await this.db.product.findUnique({
      where: { id: productId },
      select: { id: true, name: true, category: true, stage: true, primaryMarketplace: true, referenceAsin: true, projectId: true,
        listings: { where: { externalId: { not: null } }, select: { marketplace: true, externalId: true } } },
    });
    if (!product) return null;
    const studies = await this.db.marketStudy.findMany({ where: { productId }, orderBy: [{ generatedAt: "desc" }, { createdAt: "desc" }], take: 10 });
    const latest = studies[0];
    const evaluation = await this.db.gatekeeperEvaluation.findFirst({ where: { productId }, orderBy: { evaluatedAt: "desc" }, select: { id: true, verdict: true, totalScore: true } });
    const amazon = product.listings.filter((l) => l.marketplace.startsWith("AMAZON_"))
      .sort((a, b) => Number(b.marketplace === "AMAZON_US") - Number(a.marketplace === "AMAZON_US"));
    return {
      product: { ...product, asin: product.referenceAsin ?? amazon[0]?.externalId ?? null },
      evaluation: evaluation ? { id: evaluation.id, verdict: evaluation.verdict, totalScore: Number(evaluation.totalScore) } : null,
      study: latest ? {
        id: latest.id, asin: latest.asin, generatedAt: latest.generatedAt, policyVersion: latest.policyVersion, evaluationId: latest.evaluationId,
        images: latest.images as unknown as MarketStudyResult["images"], rows: latest.rows as unknown as MarketStudyResult["rows"],
        summary: latest.summary as unknown as MarketStudyResult["summary"] & { modes: string[] },
      } : null,
      history: studies.map((s) => ({ id: s.id, generatedAt: s.generatedAt, listed: s.listed, viable: s.viable, bestMarketplace: s.bestMarketplace })),
    };
  }

  async setReferenceAsin(productId: string, asin: string | null) {
    return this.db.product.update({ where: { id: productId }, data: { referenceAsin: asin }, select: { id: true, referenceAsin: true } });
  }

  /** `marketplaces` (Mercados): the alert's marketplace, or the product's main one when the alert has none. */
  alerts(filter: { status?: AlertStatus[]; limit?: number; marketplaces?: Marketplace[] | null } = {}) {
    const where: Prisma.AlertWhereInput = { ...(filter.status ? { status: { in: filter.status } } : {}), ...alertsInMarket(filter.marketplaces) };
    return this.db.alert.findMany({
      where,
      orderBy: [{ status: "asc" }, { severity: "asc" }, { lastSeenAt: "desc" }],
      take: filter.limit ?? 200,
      include: { product: { select: { id: true, name: true, stage: true, primaryMarketplace: true, evaluations: { orderBy: { evaluatedAt: "desc" }, take: 1, select: { id: true } } } } },
    });
  }

  /** Sidebar counter; `marketplaces` limits it to the market chosen in the switcher (null = every market). */
  async alertCounts(marketplaces?: Marketplace[] | null) {
    const rows = await this.db.alert.groupBy({ by: ["status", "severity"], where: alertsInMarket(marketplaces), _count: { _all: true } });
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
    return this.db.briefingRecord.findFirst({ orderBy: [{ generatedAt: "desc" }, { id: "desc" }] });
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
