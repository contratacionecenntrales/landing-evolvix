import { candidateSchema, type CandidateInput } from "@evolvix/gatekeeper";
import type { ParsedRow } from "@evolvix/connectors";
import { z } from "zod";

/**
 * The data an agent works on. Tools read it by reference so the model never has to copy a
 * full candidate into a tool call: it only passes scenario parameters (price, cost, shocks…).
 * `asOf` is injected (never read from the clock inside the core).
 */
export const reviewSchema = z.object({
  rating: z.number().min(1).max(5),
  title: z.string().optional(),
  text: z.string(),
});
export type ReviewInput = z.infer<typeof reviewSchema>;

export const supplierQuoteSchema = z.object({
  supplier: z.string().min(1),
  /** FOB/EXW/DDP price per unit in USD. */
  unitCost: z.number().positive(),
  incoterm: z.enum(["FOB", "EXW", "DDP"]),
  moq: z.number().int().positive(),
  manufacturingDays: z.number().nonnegative(),
  /** Door-to-door days when the quote is DDP. */
  ddpTransitDays: z.number().nonnegative().optional(),
  /** Region a DDP price delivers to (it includes that region's duties); defaults to the primary marketplace's region. */
  ddpRegion: z.enum(["US", "EU", "UK"]).optional(),
  notes: z.string().optional(),
});
export type SupplierQuoteInput = z.infer<typeof supplierQuoteSchema>;

export const keywordInsightSchema = z.object({
  keyword: z.string().min(1),
  searchVolume: z.number().nonnegative(),
  cpc: z.number().nonnegative(),
  competingProducts: z.number().nonnegative().optional(),
  cpr: z.number().nonnegative().optional(),
  titleDensity: z.number().nonnegative().optional(),
  organicRank: z.number().nonnegative().optional(),
  sources: z.array(z.enum(["CEREBRO", "MAGNET"])),
});
export type KeywordInsight = z.infer<typeof keywordInsightSchema>;

export const agentContextSchema = z.object({
  asOf: z.iso.datetime(),
  candidate: candidateSchema.optional(),
  keywords: z.array(keywordInsightSchema).optional(),
  reviews: z.array(reviewSchema).optional(),
  quotes: z.array(supplierQuoteSchema).optional(),
  projectId: z.string().optional(),
  productId: z.string().optional(),
  evaluationId: z.string().optional(),
});
export interface AgentContext {
  asOf: string;
  candidate?: CandidateInput;
  keywords?: KeywordInsight[];
  reviews?: ReviewInput[];
  quotes?: SupplierQuoteInput[];
  projectId?: string;
  productId?: string;
  evaluationId?: string;
}

/**
 * Merge Cerebro + Magnet rows into keyword insights (richer than the Gatekeeper's
 * KeywordSignal: competition, CPR, title density, our organic rank).
 * Cerebro values win over Magnet when both report the same metric.
 */
export function keywordInsightsFromRows(cerebro: ParsedRow[] = [], magnet: ParsedRow[] = []): KeywordInsight[] {
  const out = new Map<string, KeywordInsight>();
  const add = (row: ParsedRow, source: "CEREBRO" | "MAGNET") => {
    const d = row.data;
    const keyword = String(d.keyword ?? "").trim();
    if (!keyword) return;
    const key = keyword.toLowerCase();
    const prev = out.get(key);
    const k: KeywordInsight = prev ?? { keyword, searchVolume: 0, cpc: 0, sources: [] };
    k.searchVolume = Math.max(k.searchVolume, num(d.searchVolume) ?? 0);
    const prefer = source === "CEREBRO" || !prev;
    const set = <K extends "cpc" | "competingProducts" | "cpr" | "titleDensity" | "organicRank">(field: K, v: number | undefined) => {
      if (v === undefined || (field === "cpc" && v === 0)) return;
      if (prefer || k[field] === undefined || k[field] === 0) (k as Record<K, number>)[field] = v;
    };
    set("cpc", num(d.suggestedBid));
    set("competingProducts", num(d.competingProducts));
    set("cpr", num(d.cpr));
    set("titleDensity", num(d.titleDensity));
    set("organicRank", num(d.organicRank));
    if (!k.sources.includes(source)) k.sources.push(source);
    out.set(key, k);
  };
  cerebro.forEach((r) => add(r, "CEREBRO"));
  magnet.forEach((r) => add(r, "MAGNET"));
  return [...out.values()].sort((a, b) => b.searchVolume - a.searchVolume || a.keyword.localeCompare(b.keyword));
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** Parse "rating; text" lines (one review per line). */
export function parseReviewLines(text: string): { reviews: ReviewInput[]; errors: string[] } {
  const reviews: ReviewInput[] = [];
  const errors: string[] = [];
  text.split("\n").map((l) => l.trim()).filter(Boolean).forEach((line, i) => {
    const sep = line.indexOf(";");
    const rating = Number(line.slice(0, sep).trim().replace(",", "."));
    const body = line.slice(sep + 1).trim();
    if (sep < 0 || !Number.isFinite(rating) || rating < 1 || rating > 5 || !body) {
      errors.push(`Reseña línea ${i + 1}: formato "estrellas; texto"`);
      return;
    }
    reviews.push({ rating, text: body });
  });
  return { reviews, errors };
}

/** Parse "proveedor; coste USD; FOB|EXW|DDP; MOQ; días fabricación[; días tránsito DDP]" lines. */
export function parseQuoteLines(text: string): { quotes: SupplierQuoteInput[]; errors: string[] } {
  const quotes: SupplierQuoteInput[] = [];
  const errors: string[] = [];
  text.split("\n").map((l) => l.trim()).filter(Boolean).forEach((line, i) => {
    const [supplier, cost, inc, moq, mfg, ddp] = line.split(";").map((p) => p.trim());
    const parsed = supplierQuoteSchema.safeParse({
      supplier, unitCost: Number((cost ?? "").replace(",", ".")), incoterm: (inc ?? "").toUpperCase(),
      moq: Number(moq), manufacturingDays: Number(mfg),
      ...(ddp ? { ddpTransitDays: Number(ddp) } : {}),
    });
    if (!parsed.success || (parsed.data.incoterm === "DDP" && parsed.data.ddpTransitDays === undefined)) {
      errors.push(`Cotización línea ${i + 1}: formato "proveedor; coste; FOB|EXW|DDP; MOQ; días fabricación[; días tránsito DDP]"`);
      return;
    }
    quotes.push(parsed.data);
  });
  return { quotes, errors };
}
