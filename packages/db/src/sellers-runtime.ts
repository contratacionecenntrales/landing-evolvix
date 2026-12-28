/**
 * Analista de vendedores over the database.
 *
 * facts(): every niche with Xray uploads (superseded ones included: each upload is a dated photo of page 1), the Meta ads and
 * TikTok Shop products the swarm read in the last `windowDays`, and the products of the latest finished catalog scan. The pure
 * `sellerIntel` turns them into seller profiles, lessons, niche competition and the contested products. One SellerIntelReport
 * per local date (Europe/Madrid); recomputing the same day replaces it. It reads and reports: nothing else changes.
 */
import { AUTOPILOT_POLICY, localClock, SELLER_POLICY, sellerIntel, sellerLines, type SellerAdInput, type SellerCatalogInput, type SellerIntelInput,
  type SellerIntelReport, type SellerListingRow, type SellerNicheInput, type SellerPolicy, type SellerShopInput } from "@evolvix/ops";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";

type Env = Record<string, string | undefined>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const header = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Columns read from the original cells when an older upload was stored before the field was mapped. */
const RAW_FALLBACK: Record<"createdAt" | "sellerAgeMonths" | "reviewVelocity", string[]> = {
  createdAt: ["creationdate", "datefirstavailable", "dateavailable", "listingcreated"],
  sellerAgeMonths: ["selleragemo", "selleragemonths", "sellerage"],
  reviewVelocity: ["reviewvelocity", "reviewsvelocity", "reviewspermonth"],
};
function fromRaw(raw: unknown, key: keyof typeof RAW_FALLBACK): string | null {
  if (!raw || typeof raw !== "object") return null;
  for (const [h, v] of Object.entries(raw as Record<string, unknown>)) if (RAW_FALLBACK[key].includes(header(h))) return str(v);
  return null;
}
const intOf = (s: string | null) => {
  if (!s) return null;
  const n = Number(s.replace(/[,\s]/g, ""));
  return Number.isFinite(n) ? Math.round(n) : null;
};

export function toSellerRow(data: unknown, raw: unknown): SellerListingRow | null {
  const d = (data ?? {}) as Record<string, unknown>;
  const asin = str(d.asin);
  if (!asin) return null;
  return {
    asin, title: str(d.title), brand: str(d.brand), seller: str(d.seller), sellerCountry: str(d.sellerCountry), fulfillment: str(d.fulfillment),
    price: num(d.price), monthlySales: num(d.monthlySales), monthlyRevenue: num(d.monthlyRevenue), bsr: num(d.bsr), reviews: num(d.reviews), rating: num(d.rating),
    reviewVelocity: num(d.reviewVelocity) ?? intOf(fromRaw(raw, "reviewVelocity")), activeSellers: num(d.activeSellers), salesTrend90d: num(d.salesTrend90d),
    createdAt: str(d.createdAt) ?? fromRaw(raw, "createdAt"), sellerAgeMonths: num(d.sellerAgeMonths) ?? intOf(fromRaw(raw, "sellerAgeMonths")),
    sponsored: d.sponsored === true,
  };
}

export function createSellerIntelRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; policy?: SellerPolicy; windowDays?: number } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const policy = opts.policy ?? SELLER_POLICY;
  const windowDays = opts.windowDays ?? 60;
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";

  async function facts(): Promise<SellerIntelInput> {
    const now = clock();
    const since = new Date(now.getTime() - windowDays * 86_400_000);
    const imports = await db.dataImport.findMany({
      where: { source: "HELIUM10_XRAY", status: "SUCCEEDED", projectId: { not: null } },
      orderBy: [{ startedAt: "asc" }, { id: "asc" }],
      select: { id: true, projectId: true, startedAt: true, finishedAt: true, rows: { where: { valid: true }, orderBy: { line: "asc" }, select: { data: true, raw: true } } },
    });
    const projectIds = [...new Set(imports.map((i) => i.projectId!))];
    const projects = projectIds.length ? await db.researchProject.findMany({
      where: { id: { in: projectIds } }, select: { id: true, name: true, marketplace: true, products: { select: { id: true, name: true, stage: true } } },
    }) : [];
    const niches: SellerNicheInput[] = projects.map((p) => ({
      projectId: p.id, name: p.name, marketplace: (p.marketplace as string | null) ?? null,
      products: p.products.map((x) => ({ id: x.id, name: x.name, stage: x.stage as string })),
      snapshots: imports.filter((i) => i.projectId === p.id).map((i) => ({
        importId: i.id, at: (i.finishedAt ?? i.startedAt).toISOString(),
        rows: i.rows.map((r) => toSellerRow(r.data, r.raw)).filter((x): x is SellerListingRow => x !== null),
      })),
    })).sort((a, b) => a.name.localeCompare(b.name) || a.projectId.localeCompare(b.projectId));

    // the swarm's Meta ads and TikTok products (the newest copy of each item wins)
    const reports = await db.intelligenceReport.findMany({
      where: { kind: { in: ["META_ADS", "TIKTOK"] }, createdAt: { gte: since } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { kind: true, missionId: true, createdAt: true, report: true },
    });
    const ads = new Map<string, SellerAdInput>(), shops = new Map<string, SellerShopInput>();
    for (const rep of reports) {
      const body = rep.report as { items?: Array<Record<string, unknown>>; extra?: { ads?: Record<string, Record<string, unknown>> } };
      for (const it of body.items ?? []) {
        const id = str(it.id);
        if (!id) continue;
        if (rep.kind === "META_ADS") {
          const ins = body.extra?.ads?.[id] ?? {};
          ads.set(id, {
            id, pageName: str(it.pageName) ?? "", domain: str(ins.domain) ?? "", title: str(it.title) ?? "", days: num(ins.days) ?? 0, winner: ins.winner === true,
            variants: num(ins.variants) ?? 1, angles: Array.isArray(ins.angles) ? ins.angles.map(String) : [], offers: Array.isArray(ins.offers) ? ins.offers.map(String) : [],
            funnel: str(ins.funnel) ?? "", countries: Array.isArray(it.countries) ? it.countries.map(String) : [], missionId: rep.missionId, at: rep.createdAt.toISOString(),
          });
        } else {
          shops.set(id, {
            id, shopName: str(it.shopName) ?? "", title: str(it.title) ?? "", market: str(it.market) ?? "", price: num(it.price), sales7d: num(it.sales7d) ?? 0,
            salesPrev7d: num(it.salesPrev7d) ?? 0, creators: num(it.creators) ?? 0, videos: num(it.videos) ?? 0, commissionRate: num(it.commissionRate),
            missionId: rep.missionId, at: rep.createdAt.toISOString(),
          });
        }
      }
    }

    // the latest finished catalog scan
    const scan = await db.catalogScan.findFirst({ where: { status: "SUCCEEDED" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } });
    const products = scan ? await db.catalogProduct.findMany({ where: { scanId: scan.id }, orderBy: [{ rank: "asc" }, { id: "asc" }], select: { id: true, title: true, verdict: true, score: true, marketplaces: true, data: true } }) : [];
    const catalog: SellerCatalogInput[] = products.map((p) => {
      const d = p.data as { components?: { competition?: { score?: number | null; detail?: string } }; listings?: unknown[]; flags?: string[] };
      return { id: p.id, scanId: scan!.id, title: p.title, competition: d.components?.competition?.score ?? null, detail: d.components?.competition?.detail ?? "",
        marketplaces: p.marketplaces, listings: d.listings?.length ?? 0, amazonRetail: (d.flags ?? []).includes("AMAZON_RETAIL"), verdict: p.verdict, score: p.score };
    });

    return {
      now: now.toISOString(), niches,
      ads: [...ads.values()], shops: [...shops.values()], catalog,
      coverage: { meta: reports.some((r) => r.kind === "META_ADS"), tiktok: reports.some((r) => r.kind === "TIKTOK") },
    };
  }

  async function run(trigger: string): Promise<{ reportDate: string; report: SellerIntelReport; lines: string[] }> {
    const input = await facts();
    const report = sellerIntel(input, policy);
    const reportDate = localClock(input.now, AUTOPILOT_POLICY.timezone).date;
    const data = { trigger, mode, policyVersion: report.policyVersion, inputHash: report.inputHash, report: report as unknown as Prisma.InputJsonValue, summary: report.summary as unknown as Prisma.InputJsonValue };
    await db.sellerIntelReport.upsert({ where: { reportDate }, create: { reportDate, ...data }, update: data });
    return { reportDate, report, lines: sellerLines(report) };
  }

  async function latest(): Promise<{ reportDate: string; trigger: string; mode: string; updatedAt: Date; report: SellerIntelReport } | null> {
    const row = await db.sellerIntelReport.findFirst({ orderBy: { reportDate: "desc" } });
    return row ? { reportDate: row.reportDate, trigger: row.trigger, mode: row.mode, updatedAt: row.updatedAt, report: row.report as unknown as SellerIntelReport } : null;
  }

  async function history(limit = 14) {
    const rows = await db.sellerIntelReport.findMany({ orderBy: { reportDate: "desc" }, take: limit, select: { reportDate: true, summary: true, updatedAt: true } });
    return rows.map((r) => ({ reportDate: r.reportDate, updatedAt: r.updatedAt, summary: r.summary as unknown as SellerIntelReport["summary"] }));
  }

  return { facts, run, latest, history, policy };
}
export type SellerIntelRuntime = ReturnType<typeof createSellerIntelRuntime>;
