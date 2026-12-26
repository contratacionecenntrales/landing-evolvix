import {
  deriveComplianceRequirements, evaluateCandidate, MARKETPLACE_PROFILES, MARKETPLACES,
  type CandidateInput, type Channel, type DefectCluster, type Region,
} from "@evolvix/gatekeeper";
import { z } from "zod";
import type { KeywordInsight, ReviewInput } from "../context.js";
import type { AgentPolicy, ReviewTheme } from "../policy.js";
import { hasStem, normalizeText, r2, r4, tokens, utf8Bytes } from "../text.js";
import { scenarioEconomics } from "./finance.js";
import { defineTool, marketOf, profileOf, requireCandidate, ToolError, type ToolEnv } from "./types.js";

const marketplaceSchema = z.enum(MARKETPLACES);

// ─── analyze_reviews ─────────────────────────────────────────────────────────
export interface ThemeCluster {
  theme: string;
  label: string;
  mentions: number;
  shareOfNegativeReviews: number;
  avgRating: number;
  solvable: boolean;
  fixCostPerUnit: number;
  safety: boolean;
  quotes: string[];
}

/** Deterministic review mining: lexicon themes over negative reviews (rating ≤ threshold). */
export function analyzeReviews(reviews: readonly ReviewInput[], policy: AgentPolicy, maxThemes?: number) {
  const cfg = policy.reviews;
  const negatives = reviews.filter((r) => r.rating <= cfg.negativeMaxRating);
  const clusters: ThemeCluster[] = [];
  const matchedIdx = new Set<number>();
  for (const theme of cfg.themes) {
    const hits = negatives
      .map((r, i) => ({ r, i, text: normalizeText(`${r.title ?? ""} ${r.text}`) }))
      .filter(({ text }) => theme.stems.some((s) => hasStem(text, s)));
    if (hits.length === 0) continue;
    hits.forEach(({ i }) => matchedIdx.add(i));
    clusters.push(cluster(theme, hits.map((h) => h.r), negatives.length, cfg.quoteChars));
  }
  clusters.sort((a, b) => b.mentions - a.mentions || a.theme.localeCompare(b.theme));
  const top = clusters.slice(0, maxThemes ?? cfg.maxThemes);
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  const defectClusters: DefectCluster[] = top.filter((c) => !c.safety).map((c) => ({
    theme: c.label, shareOfNegativeReviews: c.shareOfNegativeReviews, solvable: c.solvable, fixCostPerUnit: c.fixCostPerUnit,
  }));
  return {
    totalReviews: reviews.length,
    negativeReviews: negatives.length,
    negativeShare: reviews.length ? r4(negatives.length / reviews.length) : 0,
    avgRating: r2(avg),
    unclassifiedNegatives: negatives.length - matchedIdx.size,
    clusters: top,
    safetyMentions: clusters.find((c) => c.safety)?.mentions ?? 0,
    defectClusters,
  };
}

function cluster(theme: ReviewTheme, hits: ReviewInput[], negatives: number, quoteChars: number): ThemeCluster {
  return {
    theme: theme.id, label: theme.label, mentions: hits.length,
    shareOfNegativeReviews: r4(hits.length / negatives),
    avgRating: r2(hits.reduce((s, r) => s + r.rating, 0) / hits.length),
    solvable: theme.solvable, fixCostPerUnit: theme.fixCostPerUnit, safety: theme.safety === true,
    quotes: hits.slice(0, 2).map((r) => (r.text.length > quoteChars ? `${r.text.slice(0, quoteChars - 1)}…` : r.text)),
  };
}

export const reviewsTool = defineTool({
  name: "analyze_reviews",
  description:
    "Review mining determinista de las reseñas de la competencia del contexto: agrupa las reseñas negativas (≤ 3★) por temas de defecto " +
    "(léxico ES/EN versionado), con menciones, % sobre negativas, rating medio, citas literales, si es solucionable y coste de referencia " +
    "del arreglo. Devuelve también `defectClusters` listos para la métrica 8 del Gatekeeper y las menciones de seguridad.",
  input: z.object({ maxThemes: z.number().int().min(1).max(12).optional() }),
  run({ maxThemes }, env) {
    const reviews = env.ctx.reviews ?? [];
    if (reviews.length === 0) throw new ToolError("No hay reseñas en el contexto.");
    return analyzeReviews(reviews, env.policy, maxThemes);
  },
});

// ─── run_gatekeeper ──────────────────────────────────────────────────────────
export const gatekeeperTool = defineTool({
  name: "run_gatekeeper",
  description:
    "Ejecuta el 12-Point Gatekeeper (puntuación /100, veredicto PASS/REVIEW/REJECT, knockouts, flags y desglose por métrica) sobre el " +
    "candidato del contexto. Escenarios: precio de venta o coste unitario alternativos en el marketplace principal, y " +
    "`useReviewAnalysis` para sustituir los defectos declarados por los obtenidos con analyze_reviews.",
  input: z.object({
    sellingPrice: z.number().positive().optional(),
    unitCost: z.number().positive().optional(),
    useReviewAnalysis: z.boolean().optional(),
  }),
  run({ sellingPrice, unitCost, useReviewAnalysis }, env) {
    const base = requireCandidate(env);
    const c: CandidateInput = structuredClone(base);
    const scenario: string[] = [];
    if (sellingPrice !== undefined) {
      marketOf(c, c.primaryMarketplace).sellingPrice = sellingPrice;
      scenario.push(`precio ${sellingPrice}`);
    }
    if (unitCost !== undefined) { c.sourcing.unitCost = unitCost; scenario.push(`coste ${unitCost}`); }
    if (useReviewAnalysis) {
      const reviews = env.ctx.reviews ?? [];
      if (reviews.length === 0) throw new ToolError("useReviewAnalysis requiere reseñas en el contexto.");
      c.reviews = { defectClusters: analyzeReviews(reviews, env.policy).defectClusters };
      scenario.push("defectos del review mining");
    }
    const r = evaluateCandidate(c, { evaluatedAt: env.ctx.asOf, policy: env.gatekeeper });
    return {
      scenario: scenario.length ? scenario : ["base"],
      policyVersion: r.policyVersion, inputHash: r.inputHash, evaluatedAt: r.evaluatedAt,
      totalScore: r.totalScore, verdict: r.verdict, verdictReasons: r.verdictReasons,
      knockouts: r.knockouts, flags: r.flags,
      metrics: r.metrics.map((m) => ({ id: m.id, label: m.label, weight: m.weight, score: r4(m.score), points: r2(m.points), dataComplete: m.dataComplete, explanation: m.explanation })),
    };
  },
});

// ─── find_keywords ───────────────────────────────────────────────────────────
export interface ScoredKeyword extends KeywordInsight {
  opportunity: number;
  costPerOrder: number | null;
  cprLaunchCost: number | null;
}

export function scoreKeywords(keywords: readonly KeywordInsight[], policy: AgentPolicy, cvr: number | undefined): ScoredKeyword[] {
  return keywords.map((k) => {
    // Demand discounted by competition: SV / log10(competing + 10). Unknown competition → policy default.
    const competing = k.competingProducts ?? policy.keywords.unknownCompetingProducts;
    const opportunity = k.searchVolume / Math.log10(competing + 10);
    const costPerOrder = cvr && cvr > 0 && k.cpc > 0 ? k.cpc / cvr : null;
    return {
      ...k, opportunity: r2(opportunity),
      costPerOrder: costPerOrder === null ? null : r2(costPerOrder),
      cprLaunchCost: costPerOrder !== null && k.cpr !== undefined ? r2(k.cpr * costPerOrder) : null,
    };
  }).sort((a, b) => b.opportunity - a.opportunity || b.searchVolume - a.searchVolume || a.keyword.localeCompare(b.keyword));
}

/** Backend search terms: tokens of the given keywords not already in `exclude`, deduped, within the byte limit. */
export function backendTerms(keywords: readonly string[], exclude: ReadonlySet<string>, maxBytes: number | null, stop: ReadonlySet<string>): string {
  const seen = new Set(exclude);
  const out: string[] = [];
  for (const kw of keywords) {
    for (const t of tokens(kw)) {
      if (seen.has(t) || stop.has(t)) continue;
      const next = [...out, t].join(" ");
      if (maxBytes !== null && utf8Bytes(next) > maxBytes) return out.join(" ");
      seen.add(t);
      out.push(t);
    }
  }
  return out.join(" ");
}

export const keywordsTool = defineTool({
  name: "find_keywords",
  description:
    "Keyword finder sobre Cerebro + Magnet del contexto: puntúa cada keyword por oportunidad (volumen / log10(productos competidores + 10)), " +
    "coste por pedido PPC (CPC / conversión) y coste del empuje CPR de 8 días; reparte en niveles para título, bullets y backend, y genera " +
    "los backend search terms sin repetir palabras del título y dentro del límite de bytes.",
  input: z.object({
    limit: z.number().int().min(1).max(100).default(25),
    minSearchVolume: z.number().nonnegative().default(0),
  }),
  run({ limit, minSearchVolume }, env) {
    const all = env.ctx.keywords ?? [];
    if (all.length === 0) throw new ToolError("No hay keywords (Cerebro/Magnet) en el contexto.");
    const c = env.ctx.candidate;
    const cvr = c?.signals.ppcConversionRate;
    const scored = scoreKeywords(all.filter((k) => k.searchVolume >= minSearchVolume), env.policy, cvr);
    const bySv = [...scored].sort((a, b) => b.searchVolume - a.searchVolume || a.keyword.localeCompare(b.keyword));
    const kp = env.policy.keywords;
    const title = bySv.slice(0, kp.titleKeywords).map((k) => k.keyword);
    const bullets = bySv.slice(kp.titleKeywords, kp.titleKeywords + kp.bulletKeywords).map((k) => k.keyword);
    const rest = bySv.slice(kp.titleKeywords + kp.bulletKeywords).map((k) => k.keyword);
    const stop = new Set(env.policy.stopWords);
    const channel: Channel = c ? profileOf(c.primaryMarketplace).channel : "AMAZON";
    const maxBytes = env.policy.listing[channel].backendMaxBytes;
    const backend = backendTerms([...bullets, ...rest], new Set(title.flatMap(tokens)), maxBytes, stop);
    return {
      total: all.length, considered: scored.length, ppcConversionRate: cvr ?? null,
      keywords: scored.slice(0, limit),
      tiers: { title, bullets, backend: rest.slice(0, 50) },
      backendSearchTerms: backend, backendBytes: utf8Bytes(backend), backendMaxBytes: maxBytes,
      totalSearchVolumeTop10: bySv.slice(0, 10).reduce((s, k) => s + k.searchVolume, 0),
    };
  },
});

// ─── lint_listing ────────────────────────────────────────────────────────────
export function lintListing(
  input: { marketplace: (typeof MARKETPLACES)[number]; title: string; bullets: string[]; description?: string | undefined; backendTerms?: string | undefined },
  keywords: readonly KeywordInsight[],
  policy: AgentPolicy,
) {
  const channel = MARKETPLACE_PROFILES[input.marketplace].channel;
  const rules = policy.listing[channel];
  const errors: string[] = [];
  const warnings: string[] = [];
  const title = input.title.trim();
  if (title.length > rules.titleMaxChars) errors.push(`Título de ${title.length} caracteres: máximo ${rules.titleMaxChars} en ${channel}.`);
  if (title.length < rules.titleMinRecommendedChars) warnings.push(`Título corto (${title.length} caracteres); recomendado ≥ ${rules.titleMinRecommendedChars}.`);
  const forbidden = [...rules.forbiddenTitleChars].filter((ch) => title.includes(ch));
  if (forbidden.length) errors.push(`Caracteres no permitidos en el título: ${forbidden.join(" ")}`);
  const stop = new Set(policy.stopWords);
  if (rules.maxWordRepeats !== null) {
    const counts = new Map<string, number>();
    for (const t of tokens(title)) if (!stop.has(t)) counts.set(t, (counts.get(t) ?? 0) + 1);
    const repeated = [...counts].filter(([, n]) => n > rules.maxWordRepeats!).map(([w, n]) => `${w}×${n}`);
    if (repeated.length) errors.push(`Palabras repetidas más de ${rules.maxWordRepeats} veces en el título: ${repeated.join(", ")}.`);
  }
  if (input.bullets.length < rules.bulletsRecommended) warnings.push(`${input.bullets.length} bullets; recomendados ${rules.bulletsRecommended}.`);
  input.bullets.forEach((b, i) => { if (b.length > rules.bulletMaxChars) warnings.push(`Bullet ${i + 1}: ${b.length} caracteres (máx. recomendado ${rules.bulletMaxChars}).`); });

  const fullText = normalizeText([title, ...input.bullets, input.description ?? ""].join(" \n "));
  const claims = policy.claims.flatMap((rule) => {
    const m = new RegExp(rule.pattern, "i").exec(fullText);
    return m ? [{ id: rule.id, match: m[0], severity: rule.severity, reason: rule.reason }] : [];
  });
  for (const c of claims) (c.severity === "ERROR" ? errors : warnings).push(`Claim «${c.match}»: ${c.reason}`);

  let backendBytes: number | null = null;
  if (input.backendTerms !== undefined) {
    backendBytes = utf8Bytes(input.backendTerms);
    if (rules.backendMaxBytes !== null && backendBytes > rules.backendMaxBytes) errors.push(`Backend search terms: ${backendBytes} bytes > ${rules.backendMaxBytes}.`);
  }

  const contentTokens = new Set(tokens(fullText));
  const top = [...keywords].sort((a, b) => b.searchVolume - a.searchVolume).slice(0, policy.keywords.coverageTopN);
  const missing = top.filter((k) => !tokens(k.keyword).filter((t) => !stop.has(t)).every((t) => contentTokens.has(t))).map((k) => k.keyword);
  const coverage = top.length ? (top.length - missing.length) / top.length : null;
  if (coverage !== null && coverage < policy.keywords.minCoverage) {
    warnings.push(`Cobertura de keywords top ${top.length}: ${Math.round(coverage * 100)} % (mínimo ${Math.round(policy.keywords.minCoverage * 100)} %).`);
  }
  return {
    marketplace: input.marketplace, channel, ok: errors.length === 0, errors, warnings, claims,
    stats: { titleChars: title.length, bullets: input.bullets.length, backendBytes, keywordCoverage: coverage === null ? null : r4(coverage), missingTopKeywords: missing },
  };
}

export const listingLintTool = defineTool({
  name: "lint_listing",
  description:
    "Valida un borrador de listing contra las reglas del marketplace (longitud y caracteres del título, repeticiones, nº y longitud de " +
    "bullets, bytes de backend) y contra claims prohibidos o de riesgo (FDA, pesticidas/antibacteriano, médicos, superlativos, ambientales). " +
    "Mide la cobertura de las keywords top del nicho. Úsalo siempre antes de entregar un listing.",
  input: z.object({
    marketplace: marketplaceSchema,
    title: z.string().min(1),
    bullets: z.array(z.string()).max(10),
    description: z.string().optional(),
    backendTerms: z.string().optional(),
  }),
  run(input, env) {
    return lintListing(input, env.ctx.keywords ?? [], env.policy);
  },
});

// ─── compliance_check ────────────────────────────────────────────────────────
export const complianceTool = defineTool({
  name: "compliance_check",
  description:
    "Screening regulatorio determinista del candidato por región (US: CPSC/CPSIA, FDA, FCC, EPA…; UE: GPSR, CE, REACH, LFGB/1935/2004…; UK): " +
    "requisitos aplicables según atributos, su estado declarado, y señales legales (patentes, marcas, categoría restringida). " +
    "Incluye menciones de seguridad del review mining si hay reseñas en el contexto.",
  input: z.object({ regions: z.array(z.enum(["US", "EU", "UK"])).min(1).optional() }),
  run({ regions }, env) {
    const c = requireCandidate(env);
    const targets: Region[] = regions ?? [...new Set(c.markets.map((m) => MARKETPLACE_PROFILES[m.marketplace].region))];
    const requirements = deriveComplianceRequirements(c.product.attributes, targets, c.legal);
    const safety = env.ctx.reviews?.length ? analyzeReviews(env.ctx.reviews, env.policy).clusters.find((x) => x.safety) ?? null : null;
    const attributes = Object.entries(c.product.attributes).filter(([, v]) => v).map(([k]) => k);
    return {
      regions: targets, attributes,
      requirements: requirements.map((r) => ({ code: r.code, region: r.region, title: r.title, authority: r.authority, note: r.note, status: r.status })),
      blocking: requirements.filter((r) => r.status === "NOT_FEASIBLE").map((r) => r.code),
      pending: requirements.filter((r) => r.status !== "OBTAINED" && r.status !== "NOT_FEASIBLE").map((r) => r.code),
      legal: c.legal,
      safetyComplaints: safety ? { mentions: safety.mentions, share: safety.shareOfNegativeReviews, quotes: safety.quotes } : null,
    };
  },
});

// ─── plan_ppc_launch ─────────────────────────────────────────────────────────
export const ppcTool = defineTool({
  name: "plan_ppc_launch",
  description:
    "Plan de lanzamiento PPC (Amazon Sponsored Products) con estructura Auto / Broad / Exact: ACOS de equilibrio del P&L, ACOS objetivo, " +
    "puja máxima por keyword al ACOS objetivo (ACOS objetivo × precio × conversión), ACOS estimado por keyword, reparto de presupuesto " +
    "versionado, presupuesto diario y total del lanzamiento, pedidos diarios esperados y alertas si el ACOS esperado supera el de equilibrio.",
  input: z.object({
    marketplace: marketplaceSchema.optional(),
    targetAcos: z.number().positive().max(1).optional().describe("Fracción; por defecto 80 % del ACOS de equilibrio."),
    dailyOrdersTarget: z.number().positive().optional().describe("Por defecto: cuota planificada del vendedor típico top-10."),
    launchDays: z.number().int().min(7).max(120).optional(),
  }),
  run(input, env) {
    const c = requireCandidate(env);
    return planPpc(c, env.ctx.keywords, input, env);
  },
});

export function planPpc(
  c: CandidateInput,
  insights: readonly KeywordInsight[] | undefined,
  input: { marketplace?: (typeof MARKETPLACES)[number]; targetAcos?: number; dailyOrdersTarget?: number; launchDays?: number },
  env: ToolEnv,
) {
  const id = input.marketplace ?? c.primaryMarketplace;
  const p = env.policy.ppc;
  const ue = scenarioEconomics(c, { marketplace: id });
  const price = ue.grossPrice;
  const cvr = c.signals.ppcConversionRate;
  if (!(cvr > 0)) throw new ToolError("La conversión PPC del candidato es 0: no se puede planificar.");
  const breakEven = ue.breakEvenAcos;
  if (breakEven <= 0) throw new ToolError(`ACOS de equilibrio ${r4(breakEven)}: el producto no es rentable antes de publicidad.`);
  const target = input.targetAcos ?? breakEven * p.targetShareOfBreakEven;
  const maxBid = target * price * cvr;
  const source: KeywordInsight[] = insights?.length
    ? [...insights]
    : c.signals.keywords.map((k) => ({ keyword: k.keyword, searchVolume: k.searchVolume, cpc: k.cpc, sources: [] }));
  const withBid = source.filter((k) => k.cpc > 0).sort((a, b) => b.searchVolume - a.searchVolume || a.keyword.localeCompare(b.keyword));
  if (withBid.length === 0) throw new ToolError("Ninguna keyword tiene CPC sugerido.");

  const kw = (k: KeywordInsight, factor: number) => {
    const bid = Math.min(k.cpc, maxBid) * factor;
    return { keyword: k.keyword, searchVolume: k.searchVolume, suggestedCpc: k.cpc, bid: r2(bid), estAcos: r4(bid / cvr / price), cappedByTarget: k.cpc > maxBid };
  };
  const exact = withBid.slice(0, p.maxExactKeywords).map((k) => kw(k, 1));
  const broad = withBid.slice(0, p.maxBroadKeywords).map((k) => kw(k, p.broadBidFactor));
  const sortedCpc = withBid.map((k) => k.cpc).sort((a, b) => a - b);
  const medianCpc = sortedCpc.length % 2 ? sortedCpc[(sortedCpc.length - 1) / 2]! : (sortedCpc[sortedCpc.length / 2 - 1]! + sortedCpc[sortedCpc.length / 2]!) / 2;
  const autoBid = Math.min(medianCpc, maxBid) * p.autoBidFactor;

  // Weighted cost per order across the structure (each campaign's mean bid / cvr, weighted by budget share).
  const meanBid = (xs: Array<{ bid: number }>) => xs.reduce((s, x) => s + x.bid, 0) / xs.length;
  const cpo = (p.split.EXACT * meanBid(exact) + p.split.BROAD * meanBid(broad) + p.split.AUTO * autoBid) / cvr;
  const dailyOrders = input.dailyOrdersTarget ?? (c.signals.monthlyUnits / 30) * env.policy.cashFlow.plannedShareOfTopSeller;
  const dailyBudget = dailyOrders * cpo;
  const days = input.launchDays ?? p.launchDays;
  const expectedAcos = cpo / price;
  const alerts: string[] = [];
  if (expectedAcos > breakEven) alerts.push(`ACOS esperado ${(expectedAcos * 100).toFixed(1)} % > equilibrio ${(breakEven * 100).toFixed(1)} %: cada venta PPC pierde dinero.`);
  const capped = exact.filter((k) => k.cappedByTarget).length;
  if (capped > 0) alerts.push(`${capped} keyword(s) exact con CPC sugerido por encima de la puja máxima al ACOS objetivo: impresiones limitadas.`);
  const cprUnits = withBid.slice(0, p.maxExactKeywords).reduce((s, k) => s + (k.cpr ?? 0), 0);
  return {
    marketplace: id, currency: ue.currency, price: r2(price), ppcConversionRate: cvr,
    breakEvenAcos: r4(breakEven), targetAcos: r4(target), maxBidAtTarget: r2(maxBid), expectedAcos: r4(expectedAcos),
    costPerOrder: r2(cpo), dailyOrdersTarget: r2(dailyOrders), dailyBudget: r2(dailyBudget), launchDays: days, launchBudget: r2(dailyBudget * days),
    profitPerPpcOrder: r2(ue.netProfit - cpo),
    campaigns: [
      { type: "AUTO", share: p.split.AUTO, dailyBudget: r2(dailyBudget * p.split.AUTO), defaultBid: r2(autoBid), keywords: [] },
      { type: "BROAD", share: p.split.BROAD, dailyBudget: r2(dailyBudget * p.split.BROAD), keywords: broad },
      { type: "EXACT", share: p.split.EXACT, dailyBudget: r2(dailyBudget * p.split.EXACT), keywords: exact },
    ],
    cprUnitsTopExact: cprUnits,
    alerts,
  };
}
