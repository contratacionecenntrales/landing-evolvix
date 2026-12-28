/**
 * Catalog scanner over the database: `start` records the scan (RUNNING) and sweeps the marketplaces by keyword — detached in
 * the web process, awaited in the CLI — writing the progress after each sweep; then `analyzeCatalog` (pure) analyses every
 * product one by one and each one is stored as a `CatalogProduct` with its full analysis. Read-only towards the pipeline:
 * no evaluations, no stages, no alerts.
 */
import {
  analyzeCatalog, CATALOG_MARKETPLACES, CATALOG_POLICY, createIntelligenceConnectors, scanMarketplaces,
  type CatalogAnalysis, type CatalogMarketplace, type CatalogProduct, type CatalogSweep,
} from "@evolvix/intelligence";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";

type Env = Record<string, string | undefined>;

export class CatalogScanInputError extends Error {}

export interface CatalogScanRow {
  id: string; status: string; mode: string; trigger: string; keywords: string[]; marketplaces: CatalogMarketplace[];
  policyVersion: string; inputHash: string | null; done: number; total: number; sweeps: CatalogSweep[];
  summary: Omit<CatalogAnalysis, "products"> | null; error: string | null; createdBy: string | null; createdAt: Date; finishedAt: Date | null;
}

const MAX_KEYWORDS = 10;
/** Scans that have run longer than this are reported as lost (the process that ran them is gone). */
const LOST_MS = 60 * 60_000;

export function parseKeywords(raw: string): string[] {
  const kws = [...new Set(raw.split(/[\n,;]+/).map((k) => k.trim().toLowerCase().replace(/\s+/g, " ")).filter((k) => k.length >= 2))];
  if (!kws.length) throw new CatalogScanInputError("Escribe al menos una palabra clave (por ejemplo «pet accessories»).");
  if (kws.length > MAX_KEYWORDS) throw new CatalogScanInputError(`Como mucho ${MAX_KEYWORDS} palabras clave por barrido.`);
  return kws;
}

export function createCatalogRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; marketClock?: () => Date; runner?: "web" | "cli" } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const mode: "LIVE" | "SANDBOX" = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";

  const toRow = (r: Prisma.CatalogScanGetPayload<object>): CatalogScanRow => {
    const lost = r.status === "RUNNING" && clock().getTime() - r.createdAt.getTime() > LOST_MS;
    return {
      ...r, marketplaces: r.marketplaces as CatalogMarketplace[], sweeps: (r.sweeps ?? []) as unknown as CatalogSweep[],
      summary: (r.summary ?? null) as unknown as CatalogScanRow["summary"],
      status: lost ? "FAILED" : r.status, error: lost ? "El barrido no terminó (el proceso se detuvo): lánzalo otra vez." : r.error,
    };
  };

  async function execute(id: string, keywords: string[], marketplaces: CatalogMarketplace[]) {
    try {
      const connectors = createIntelligenceConnectors(env, { clock: opts.marketClock ?? clock });
      const scan = await scanMarketplaces(connectors.forRun(() => {}), keywords, marketplaces, async (_s, done) => {
        await db.catalogScan.update({ where: { id }, data: { done } }).catch(() => undefined);
      });
      const analysis = analyzeCatalog(scan);
      const { products, ...summary } = analysis;
      await db.$transaction([
        db.catalogProduct.createMany({
          data: products.map((p, i) => ({
            scanId: id, key: p.key, title: p.title.slice(0, 300), verdict: p.verdict, score: p.score, margin: p.economics.margin,
            marketplaces: p.marketplaces, imageUrl: p.imageUrl, data: p as unknown as Prisma.InputJsonValue, rank: i + 1,
          })),
        }),
        db.catalogScan.update({
          where: { id },
          data: {
            status: scan.sweeps.every((s) => s.status === "OK") ? "SUCCEEDED" : scan.sweeps.some((s) => s.status === "OK") ? "PARTIAL" : "FAILED",
            done: scan.sweeps.length, inputHash: analysis.inputHash, sweeps: scan.sweeps as unknown as Prisma.InputJsonValue,
            summary: summary as unknown as Prisma.InputJsonValue, finishedAt: clock(),
            error: scan.sweeps.some((s) => s.status === "OK") ? null : "Ningún marketplace respondió: revisa las conexiones.",
          },
        }),
      ]);
    } catch (e) {
      await db.catalogScan.update({ where: { id }, data: { status: "FAILED", finishedAt: clock(), error: (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 300) } });
    }
  }

  return {
    mode,
    /** Creates the scan and sweeps: detached (web) or awaited (CLI). */
    async start(input: { keywords: string[]; marketplaces?: CatalogMarketplace[]; trigger?: string; createdBy?: string | null }) {
      const keywords = input.keywords;
      const marketplaces = CATALOG_MARKETPLACES.filter((m) => (input.marketplaces ?? CATALOG_MARKETPLACES).includes(m));
      if (!marketplaces.length) throw new CatalogScanInputError("Marca al menos un marketplace.");
      const row = await db.catalogScan.create({
        data: { mode, trigger: input.trigger ?? "manual", keywords, marketplaces, policyVersion: CATALOG_POLICY.version,
          total: keywords.length * marketplaces.length, createdBy: input.createdBy ?? null, createdAt: clock() },
      });
      const run = execute(row.id, keywords, marketplaces);
      if (opts.runner === "cli") await run; else void run;
      return { scanId: row.id };
    },

    async latest(): Promise<CatalogScanRow | null> {
      const r = await db.catalogScan.findFirst({ orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
      return r ? toRow(r) : null;
    },

    async history(take = 10): Promise<CatalogScanRow[]> {
      return (await db.catalogScan.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take })).map(toRow);
    },

    async scan(id: string): Promise<CatalogScanRow | null> {
      const r = await db.catalogScan.findUnique({ where: { id } });
      return r ? toRow(r) : null;
    },

    /** Products of a scan in rank order, optionally filtered (verdict, marketplace, text). */
    async products(scanId: string, f: { verdict?: string; marketplace?: string; q?: string } = {}) {
      const rows = await db.catalogProduct.findMany({
        where: {
          scanId,
          ...(f.verdict ? { verdict: f.verdict } : {}),
          ...(f.marketplace ? { marketplaces: { has: f.marketplace } } : {}),
          ...(f.q ? { title: { contains: f.q, mode: "insensitive" as const } } : {}),
        },
        orderBy: { rank: "asc" },
      });
      return rows.map((r) => ({ id: r.id, rank: r.rank, product: r.data as unknown as CatalogProduct }));
    },

    async product(id: string) {
      const r = await db.catalogProduct.findUnique({ where: { id }, include: { scan: true } });
      return r ? { id: r.id, rank: r.rank, scan: toRow(r.scan), product: r.data as unknown as CatalogProduct } : null;
    },
  };
}
