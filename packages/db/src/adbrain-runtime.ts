/**
 * Cerebro de anuncios over the database.
 *
 * The product is the Director's chosen product (latest DirectorPlan) with its latest evaluation input; price and profit
 * per unit before ads come from the plan's unit economics (the profit is the most a customer can cost). start() stores
 * round 1 (`planAdRound`: 50 hooks × 3 bodies × 3 calls = 450 ads). upload() reads the ad platform's export (CSV from
 * Meta Ads Manager or TikTok Ads Manager: the ad name carries its code, e.g. H07-M2-C1), analyses the round and stores
 * the winners and the control. next() prepares the following round from the analysis. loadDemo() fills a round with the
 * SANDBOX demonstration results (never in LIVE). It plans and reads: it never records, publishes or pays for an ad.
 */
import { parseCsv, parseNumber } from "@evolvix/connectors";
import type { CandidateInput } from "@evolvix/gatekeeper";
import {
  AD_BRAIN_POLICY, adResultsFromRows, analyzeAdRound, nextAdRound, planAdRound, sandboxAdResults,
  type AdAnalysis, type AdBrainInput, type AdBrainPolicy, type AdResult, type AdRoundPlan, type ProjectPlan,
} from "@evolvix/ops";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";

type Env = Record<string, string | undefined>;

export interface AdBrainRoundView {
  id: string;
  productId: string;
  productName: string;
  round: number;
  status: "PLANNED" | "ANALYZED";
  mode: string;
  plan: AdRoundPlan;
  results: { rows: AdResult[]; errors: string[] } | null;
  analysis: AdAnalysis | null;
  controlAdId: string | null;
  resultsSource: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export class AdBrainError extends Error {}

export function createAdBrainRuntime(opts: { db?: PrismaClient; env?: Env; policy?: AdBrainPolicy } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const policy = opts.policy ?? AD_BRAIN_POLICY;
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";

  const view = (r: { id: string; productId: string; productName: string; round: number; status: string; mode: string; plan: Prisma.JsonValue; results: Prisma.JsonValue; analysis: Prisma.JsonValue; controlAdId: string | null; resultsSource: string | null; createdBy: string; createdAt: Date; updatedAt: Date }): AdBrainRoundView => ({
    ...r, status: r.status as AdBrainRoundView["status"], plan: r.plan as unknown as AdRoundPlan,
    results: (r.results ?? null) as AdBrainRoundView["results"], analysis: (r.analysis ?? null) as AdAnalysis | null,
  });

  /** What the brain needs about the Director's product, or why it is missing. */
  async function product(): Promise<{ input: AdBrainInput; planId: string } | { input: null; reason: string }> {
    const last = await db.directorPlan.findFirst({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true, plan: true } });
    const chosen = (last?.plan as unknown as { chosen: ProjectPlan | null } | undefined)?.chosen ?? null;
    if (!last || !chosen) return { input: null, reason: "El Director aún no ha elegido producto: el cerebro de anuncios trabaja sobre el producto de la primera inversión." };
    const ev = await db.gatekeeperEvaluation.findFirst({ where: { productId: chosen.productId }, orderBy: [{ evaluatedAt: "desc" }, { id: "desc" }], select: { input: true } });
    if (!ev?.input) return { input: null, reason: `«${chosen.name}» no tiene evaluación guardada.` };
    return {
      planId: last.id,
      input: { productId: chosen.productId, product: chosen.name, candidate: ev.input as unknown as CandidateInput, price: chosen.unit.price, profitPerUnit: chosen.unit.netProfit, currency: chosen.currency },
    };
  }

  async function rounds(productId: string) {
    const rows = await db.adBrainRound.findMany({ where: { productId }, orderBy: { round: "desc" } });
    return rows.map(view);
  }

  async function get(id: string) {
    const r = await db.adBrainRound.findUnique({ where: { id } });
    if (!r) throw new AdBrainError("Esa ronda no existe.");
    return view(r);
  }

  /** Round 1 for the Director's product (if it already has rounds, the latest one is returned). */
  async function start(by: string) {
    const p = await product();
    if (!p.input) throw new AdBrainError(p.reason);
    const existing = (await rounds(p.input.productId))[0];
    if (existing) return existing;
    const plan = planAdRound(p.input, policy);
    const r = await db.adBrainRound.create({ data: {
      productId: p.input.productId, productName: p.input.product, round: 1, policyVersion: policy.version, status: "PLANNED", mode,
      plan: plan as unknown as Prisma.InputJsonValue, createdBy: by,
    } });
    return view(r);
  }

  async function analyse(id: string, results: AdResult[], errors: string[], source: string) {
    const round = await get(id);
    const analysis = analyzeAdRound(round.plan, results, policy);
    if (!analysis.matched) throw new AdBrainError(`Ninguna fila casa con los anuncios de la ronda ${round.round}. ${errors.slice(0, 3).join(" ")}`.trim());
    const r = await db.adBrainRound.update({ where: { id }, data: {
      status: "ANALYZED", results: { rows: results, errors } as unknown as Prisma.InputJsonValue, analysis: analysis as unknown as Prisma.InputJsonValue,
      controlAdId: analysis.control?.adId ?? null, resultsSource: source,
    } });
    return view(r);
  }

  /** Reads the ad platform's export (CSV) and analyses the round. Rows without the ad code are reported, never guessed. */
  async function upload(id: string, csv: string, fileName: string) {
    const table = parseCsv(csv);
    const rows = table.rows.map((cells) => Object.fromEntries(table.headers.map((h, i) => [h, cells[i] ?? ""])));
    const { results, errors } = adResultsFromRows(rows, (s) => parseNumber(s));
    if (!results.length) throw new AdBrainError(errors.length ? `El archivo no trae ninguna fila válida. ${errors.slice(0, 3).join(" ")}` : "El archivo está vacío.");
    return analyse(id, results, errors, fileName);
  }

  /** SANDBOX only: the demonstration results (fixed arithmetic on each ad's code). */
  async function loadDemo(id: string) {
    if (mode === "LIVE") throw new AdBrainError("Los resultados de demostración no existen en LIVE: sube el export de tu plataforma de anuncios.");
    const round = await get(id);
    return analyse(id, sandboxAdResults(round.plan), [], "DEMO");
  }

  /** The following round from the analysed one: the control against the winning hooks with another background and new hooks. */
  async function next(id: string, by: string) {
    const round = await get(id);
    if (round.status !== "ANALYZED" || !round.analysis) throw new AdBrainError("Primero sube los resultados de esta ronda.");
    const later = await db.adBrainRound.findFirst({ where: { productId: round.productId, round: { gt: round.round } }, orderBy: { round: "asc" } });
    if (later) return view(later);
    const p = await product();
    const input = p.input && p.input.productId === round.productId ? p.input : null;
    if (!input) throw new AdBrainError("El Director cambió de producto: la ronda siguiente se prepara para su producto actual (empieza en la ronda 1).");
    const plan = nextAdRound(input, round.plan, round.analysis, policy);
    const r = await db.adBrainRound.create({ data: {
      productId: round.productId, productName: round.productName, round: plan.round, policyVersion: policy.version, status: "PLANNED", mode,
      plan: plan as unknown as Prisma.InputJsonValue, createdBy: by,
    } });
    return view(r);
  }

  /** The room: the Director's product, its rounds (latest first) and the selected one. */
  async function overview(roundId?: string) {
    const p = await product();
    const list = p.input ? await rounds(p.input.productId) : [];
    const selected = roundId ? list.find((r) => r.id === roundId) ?? null : list[0] ?? null;
    return { mode, policy, input: p.input, reason: p.input ? null : p.reason, rounds: list, selected };
  }

  return { product, rounds, get, start, upload, loadDemo, next, overview };
}

export type AdBrainRuntime = ReturnType<typeof createAdBrainRuntime>;
