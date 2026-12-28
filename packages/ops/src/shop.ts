/**
 * Tienda multi-sub-nicho · la primera inversión repartida en una marca (policy `evolvix-store-2026.12`).
 *
 * The CEO (2026-12-12): «6.000 € para compra de stock, creando un nicho y cogiendo varios sub-nichos en una misma tienda online
 * en los marketplaces que decidamos». The Director stops betting the whole budget on one product:
 *
 * 1. **Niche** = a sector (top level of the marketplace's category path, as the Arquitecto de marcas); **sub-niche** = the last
 *    level of that path (the marketplace's own taxonomy), or the first significant term of the name when the path has one level.
 *    One store, one brand, one trademark for every sub-niche.
 * 2. **Products**: only Gatekeeper PASS (never a duplicate, a rejected or archived product, or one the team vetoes); one product per
 *    sub-niche (the one whose conservative scenario pays best), so the money is spread over different demands.
 * 3. **Money**: each sub-niche needs at least its supplier's MOQ (lot + samples + inspection + reserve, `budgetForUnits`); the
 *    sub-niches that fit are funded in order of their bad case, then the rest tops them up to at most `maxCoverDays` of
 *    base-scenario sales each (more stock than that only sits in a warehouse). What is left waits for the next sub-niche that
 *    passes the Gatekeeper. If not even one MOQ fits, the best sub-niche gets the budget with the MOQ as a condition (as the
 *    single-product plan always did).
 * 4. **Marketplaces**: the stock is imported for the first marketplace chosen (the lead); every other one is checked per product with
 *    the evaluation's own economics there (margin and ROI knockouts) and says whether it can sell from the same import (same customs
 *    region) or needs its own lot.
 * 5. **The store's numbers**: each sub-niche is a full project plan (`planProject`); the store adds them up (the trademark only once)
 *    and combines the weekly cash curves → profit, ROI, peak cash and payback of the whole store per scenario.
 *
 * Pure and deterministic: no clock, no randomness, no I/O. Sub-niche ideas for the scouts are hypotheses to investigate, never data.
 */
import { MARKETPLACE_PROFILES, computeUnitEconomics, type MarketplaceId } from "@evolvix/gatekeeper";
import {
  DIRECTOR_POLICY, DirectorPlanError, addDays, budgetForUnits, planProject,
  type DirectorCandidate, type DirectorInput, type DirectorPolicy, type ProjectPlan,
} from "./director.js";
import { sectorOf, WINNERS_POLICY } from "./winners.js";

export const STORE_POLICY = {
  version: "evolvix-store-2026.12",
  /** Where the stock goes when the CEO has not chosen (the CEO sells in the USA, 2026-12-10). */
  defaultMarketplaces: ["AMAZON_US"] as readonly string[],
  /** A first store with more sub-niches than this spreads the money too thin to rank any listing. */
  maxSubNiches: 4,
  /** A store is a store from this many funded sub-niches; with fewer it is conditional. */
  minSubNiches: 2,
  /** No sub-niche buys more than these days of base-scenario sales: the rest goes to the others or waits. */
  maxCoverDays: 150,
  /** One consolidated import for the whole store: the forwarder collects every factory's goods in China and ships them together,
   *  so the shipment's fixed costs (forwarder, customs clearance, delivery) are paid once and split equally among the sub-niches. */
  consolidate: true,
  /** Same margin and ROI floors as the Gatekeeper knockouts, to say whether another marketplace can sell the product. */
  marketplaceFloors: { netMargin: 0.3, roi: 1 },
  /** Sub-niche ideas per sector for the scouts (hypotheses to investigate, not data; the Gatekeeper decides). */
  ideas: {
    "Cocina": ["food storage", "kitchen utensil sets", "reusable silicone bags", "lunch boxes"],
    "Hogar y cocina": ["food storage", "pantry organizers", "reusable silicone bags", "kitchen utensil sets", "drawer organizers", "lunch boxes"],
    "Mascotas": ["pet hair removal", "pet grooming tools", "dog travel accessories", "cat toys", "pet feeding mats"],
    "Salud": ["sleep aids", "posture correctors", "massage tools", "supplement organizers"],
    "Deporte y aire libre": ["camping kitchen", "hydration accessories", "resistance bands", "outdoor storage"],
  } as Readonly<Record<string, readonly string[]>>,
} as const;
type Widen<T> = T extends string ? string : T extends number ? number : T extends boolean ? boolean : T extends readonly (infer U)[] ? readonly Widen<U>[] : T extends object ? { readonly [K in keyof T]: Widen<T[K]> } : T;
export type StorePolicy = Widen<typeof STORE_POLICY>;

export interface StoreSettings {
  /** Marketplaces chosen by the CEO; the first one receives the stock. */
  marketplaces: MarketplaceId[];
  /** The niche (sector) chosen by the CEO; null = the Director picks the one whose store pays best. */
  niche: string | null;
}

export interface StoreMarketCheck {
  marketplace: MarketplaceId;
  lead: boolean;
  status: "PRINCIPAL" | "VIABLE" | "NO_VIABLE" | "SIN_EVALUAR";
  netMargin: number | null;
  roi: number | null;
  /** Same customs region as the lead: it can sell from the same import. */
  sharesStock: boolean;
  note: string;
}

export interface StoreSubNiche {
  key: string;
  label: string;
  productId: string;
  name: string;
  totalScore: number;
  qualifiedTop5: boolean;
  allocationEur: number;
  /** Minimum budget for the supplier's MOQ. */
  moqBudgetEur: number;
  /** Most that makes sense (maxCoverDays of base sales). */
  capBudgetEur: number;
  units: number;
  moq: number;
  moqOk: boolean;
  scenarios: Array<{ key: string; label: string; profitEur: number; roi: number; paybackDate: string | null }>;
  launchDate: string | null;
  conditions: string[];
  markets: StoreMarketCheck[];
  plan: ProjectPlan;
}

export interface StorePending {
  kind: "PRODUCTO" | "SIN_DINERO" | "IDEA";
  subNiche: string;
  name: string | null;
  productId: string | null;
  reason: string;
  /** What the autopilot or a person has to do next. */
  next: string;
}

export type StoreStatus = "TIENDA_LISTA" | "CONDICIONAL" | "SIN_PRODUCTOS";

export interface StorePlan {
  policyVersion: string;
  date: string;
  status: StoreStatus;
  headline: string;
  brand: { codename: string; niche: string; note: string } | null;
  settings: StoreSettings;
  lead: MarketplaceId;
  budgetEur: number;
  /** Money kept for the next sub-niche (not spent today). */
  reserveForNextEur: number;
  subNiches: StoreSubNiche[];
  pending: StorePending[];
  /** The same niche with 1, 2, 3… sub-niches: what diversifying costs or earns (the chosen one marked). */
  byCount: Array<{ subNiches: number; baseProfitEur: number; conservativeProfitEur: number; everyOneSurvives: boolean; chosen: boolean }>;
  /** Share of one consolidated shipment's fixed costs each sub-niche carries (1 = its own shipment). */
  freightShare: number;
  /** Every niche the Director weighed (sector, sub-niches with a PASS product, funded, base profit). */
  niches: Array<{ niche: string; subNiches: number; funded: number; baseProfitEur: number; chosen: boolean }>;
  totals: {
    stockEur: number;
    ppcBaseEur: number;
    launchExtrasEur: number;
    /** The trademark is paid once for the whole store. */
    trademarkSavedEur: number;
    investmentEur: number;
    scenarios: Array<{ key: string; label: string; profitEur: number; roi: number; peakCashEur: number; paybackDay: number | null; paybackDate: string | null }>;
    curve: Array<{ day: number; base: number; conservative: number }>;
  } | null;
  conditions: string[];
  /** What the Director wants the CEO to know (trade-offs, how the import works); not conditions. */
  notes: string[];
  missions: string[];
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const eurFmt = (x: number) => `${Math.round(x).toLocaleString("es-ES")} €`;
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const cap1 = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const codename = (niche: string) => `EVX-${niche.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 4) || "GEN"}`;

/** The sub-niche of a product: the last level of its category path, else the first significant term of its name. */
export function subNicheOf(category: string, name: string): { key: string; label: string } {
  const parts = category.split(">").map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1) { const leaf = parts[parts.length - 1]!; return { key: leaf.toLowerCase(), label: leaf }; }
  const stop = WINNERS_POLICY.brands.stopwords;
  const term = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\(.*?\)/g, " ").split(/[^a-z0-9]+/)
    .find((t) => t.length >= 4 && !/^\d+$/.test(t) && !stop.includes(t)) ?? "general";
  return { key: term, label: cap1(term) };
}

const consOf = (p: ProjectPlan) => p.scenarios.find((s) => s.key === "CONSERVADOR")!;
const baseOf = (p: ProjectPlan) => p.scenarios.find((s) => s.key === "BASE")!;

function marketChecks(cand: DirectorCandidate, units: number, settings: StoreSettings, lead: MarketplaceId, policy: StorePolicy): StoreMarketCheck[] {
  const leadRegion = MARKETPLACE_PROFILES[lead].region;
  return settings.marketplaces.map((mp): StoreMarketCheck => {
    const sharesStock = MARKETPLACE_PROFILES[mp].region === leadRegion;
    if (mp === lead) return { marketplace: mp, lead: true, status: "PRINCIPAL", netMargin: null, roi: null, sharesStock: true, note: "Recibe el stock importado." };
    const m = cand.input.markets.find((x) => x.marketplace === mp);
    if (!m) return { marketplace: mp, lead: false, status: "SIN_EVALUAR", netMargin: null, roi: null, sharesStock, note: `Sin evaluar en ${mp}: añádelo en «Otros mercados» del formulario del nicho para saber si es rentable.` };
    const ue = computeUnitEconomics(cand.input.product, { ...cand.input.sourcing, unitsPerShipment: Math.max(1, units) }, m, cand.input.fx);
    if (!ue.complete) return { marketplace: mp, lead: false, status: "SIN_EVALUAR", netMargin: null, roi: null, sharesStock, note: `Faltan tarifas en ${mp}: ${ue.missing.join(", ")}.` };
    const ok = ue.netMargin >= policy.marketplaceFloors.netMargin && ue.roi >= policy.marketplaceFloors.roi;
    return {
      marketplace: mp, lead: false, status: ok ? "VIABLE" : "NO_VIABLE", netMargin: r4(ue.netMargin), roi: r4(ue.roi), sharesStock,
      note: ok
        ? (sharesStock ? `Rentable (margen ${pct(ue.netMargin)}) con la misma importación: reparte el stock cuando el principal venda a su ritmo.` : `Rentable (margen ${pct(ue.netMargin)}), pero en otra aduana: necesita su propio lote (segunda fase de la tienda).`)
        : `No supera margen ≥ ${pct(policy.marketplaceFloors.netMargin)} y ROI ≥ ${pct(policy.marketplaceFloors.roi)} (margen ${pct(ue.netMargin)}, ROI ${pct(ue.roi)}).`,
    };
  });
}

interface Leader { cand: DirectorCandidate; sub: { key: string; label: string }; probe: ProjectPlan; moqBudget: number; capBudget: number }

/** The store: one niche, several sub-niches, the stock budget spread over them. */
export function storePlan(
  input: DirectorInput & { settings?: Partial<StoreSettings> },
  policy: StorePolicy = STORE_POLICY,
  director: DirectorPolicy = DIRECTOR_POLICY,
): StorePlan {
  const chosenMps = (input.settings?.marketplaces?.length ? input.settings.marketplaces : policy.defaultMarketplaces) as MarketplaceId[];
  const settings: StoreSettings = { marketplaces: [...new Set(chosenMps)], niche: input.settings?.niche ?? null };
  const lead = settings.marketplaces[0]!;
  const dp: DirectorPolicy = { ...director, targetMarketplace: lead };
  const budget = input.budget.productEur;

  const active = input.candidates.filter((c) => !director.excludedStages.includes(c.stage) && !c.duplicate);
  // one leader per sector × sub-niche: the PASS product whose conservative case pays best (planned at its own cap)
  const leaders = new Map<string, Map<string, Leader>>();
  const unplannable: Array<StorePending & { sector: string }> = [];
  const baseShare = director.sales.scenarios.find((s) => s.key === "BASE")?.shareOfTopSeller ?? 0.4;
  /** The same product when its share of one consolidated shipment's fixed costs is `share`. */
  const consolidated = (c: DirectorCandidate, share: number): DirectorCandidate => {
    const f = c.input.sourcing.freight;
    return f ? { ...c, input: { ...c.input, sourcing: { ...c.input.sourcing, freight: { ...f, fixedCostPerShipment: f.fixedCostPerShipment * share } } } } : c;
  };
  /** Budget for `maxCoverDays` of base-scenario sales. */
  const coverBudget = (c: DirectorCandidate) => {
    const daily = (c.input.signals.monthlyUnits / 30) * baseShare;
    return budgetForUnits(c.input, Math.max(1, daily * (policy.maxCoverDays - director.sales.rampDays * (1 - director.sales.rampFactor))), lead, dp);
  };
  for (const cand of [...active].filter((c) => c.verdict === "PASS").sort((a, b) => a.productId.localeCompare(b.productId))) {
    const sector = sectorOf(cand.category);
    const sub = subNicheOf(cand.category, cand.name);
    let leader: Leader;
    try {
      if (!cand.input.markets.some((m) => m.marketplace === lead)) throw new DirectorPlanError(`No está evaluado en ${lead}, donde se importa el stock: evalúalo con ese mercado.`);
      const moqBudget = budgetForUnits(cand.input, cand.input.sourcing.moq, lead, dp);
      const capBudget = Math.max(moqBudget, coverBudget(cand));
      const probe = planProject(cand, { ...input, budget: { ...input.budget, productEur: Math.min(budget, capBudget) } }, dp);
      leader = { cand, sub, probe, moqBudget, capBudget };
    } catch (e) {
      if (!(e instanceof DirectorPlanError)) throw e;
      unplannable.push({ sector, kind: "PRODUCTO", subNiche: sub.label, name: cand.name, productId: cand.productId, reason: e.message, next: "Completar lo que falta en su evaluación y re-evaluar." });
      continue;
    }
    const bySub = leaders.get(sector) ?? new Map<string, Leader>();
    const prev = bySub.get(sub.key);
    const q = (l: Leader) => Number(l.cand.topGate === null);
    const better = !prev || q(leader) > q(prev) || (q(leader) === q(prev) && consOf(leader.probe).roi > consOf(prev.probe).roi + 1e-9);
    if (better) bySub.set(sub.key, leader);
    leaders.set(sector, bySub);
  }

  const rankLeaders = (a: Leader, b: Leader) =>
    Number(b.cand.topGate === null) - Number(a.cand.topGate === null)
    || consOf(b.probe).roi - consOf(a.probe).roi
    || b.cand.totalScore - a.cand.totalScore
    || a.cand.productId.localeCompare(b.cand.productId);

  /** Allocation inside one niche: MOQs first (best bad case first), then top-ups to the cover cap; the rest waits. */
  type Alloc = { k: number; share: number; funded: Array<{ l: Leader; cand: DirectorCandidate; eur: number; cap: number }>; skipped: Leader[]; vetoed: Leader[]; left: number };
  /**
   * Exactly k sub-niches (best bad case first) with their MOQ, then the rest tops them up to the cover cap. With a consolidated
   * import the k sub-niches share one shipment's fixed costs (forwarder, clearance, delivery): each carries 1/k. null = k do not fit.
   */
  function allocate(list: Leader[], k: number): Alloc | null {
    const vetoed = list.filter((l) => l.cand.team?.vetoed);
    const sorted = list.filter((l) => !l.cand.team?.vetoed).sort(rankLeaders);
    const share = policy.consolidate ? 1 / k : 1;
    const funded: Alloc["funded"] = [];
    const skipped: Leader[] = [];
    let left = budget;
    for (const l of sorted) {
      if (funded.length >= k) { skipped.push(l); continue; }
      const c = share === 1 ? l.cand : consolidated(l.cand, share);
      const moq = budgetForUnits(c.input, c.input.sourcing.moq, lead, dp);
      if (moq <= left + 1e-9) { funded.push({ l, cand: c, eur: moq, cap: Math.max(moq, coverBudget(c)) }); left -= moq; } else skipped.push(l);
    }
    if (funded.length < k) return null;
    for (const f of funded) {
      const add = Math.min(left, Math.max(0, f.cap - f.eur));
      f.eur += add;
      left -= add;
    }
    return { k, share, funded, skipped, vetoed, left: Math.max(0, left) };
  }
  /** Not even one MOQ fits: the best sub-niche gets the budget (the MOQ becomes a condition, as in the single-product plan). */
  function fallback(list: Leader[]): Alloc {
    const vetoed = list.filter((l) => l.cand.team?.vetoed);
    const sorted = list.filter((l) => !l.cand.team?.vetoed).sort(rankLeaders);
    const top = sorted[0];
    if (!top) return { k: 0, share: 1, funded: [], skipped: [], vetoed, left: budget };
    const eur = Math.min(budget, top.capBudget);
    return { k: 1, share: 1, funded: [{ l: top, cand: top.cand, eur, cap: top.capBudget }], skipped: sorted.slice(1), vetoed, left: Math.max(0, budget - eur) };
  }

  // per niche: every number of sub-niches that fits, planned; the store opens the most sub-niches with which none loses money in
  // the bad case (diversifying is worth it only while every bet survives); if none manages that, the one that loses least
  const options = [...leaders.entries()].map(([niche, bySub]) => {
    const list = [...bySub.values()];
    const healthy = list.filter((l) => !l.cand.team?.vetoed).length;
    const tried: Array<{ a: Alloc; plans: Array<{ f: Alloc["funded"][number]; plan: ProjectPlan }>; base: number; cons: number; safe: boolean }> = [];
    for (let k = Math.min(policy.maxSubNiches, healthy); k >= 1; k--) {
      const a = allocate(list, k);
      if (!a) continue;
      const plans = a.funded.map((f) => ({ f, plan: planProject(f.cand, { ...input, budget: { ...input.budget, productEur: r2(f.eur) } }, dp) }));
      tried.push({ a, plans, base: plans.reduce((t, p) => t + baseOf(p.plan).eur.profit, 0), cons: plans.reduce((t, p) => t + consOf(p.plan).eur.profit, 0), safe: plans.every((p) => consOf(p.plan).profit >= 0) });
    }
    if (!tried.length && healthy) {
      const a = fallback(list);
      const plans = a.funded.map((f) => ({ f, plan: planProject(f.cand, { ...input, budget: { ...input.budget, productEur: r2(f.eur) } }, dp) }));
      tried.push({ a, plans, base: plans.reduce((t, p) => t + baseOf(p.plan).eur.profit, 0), cons: plans.reduce((t, p) => t + consOf(p.plan).eur.profit, 0), safe: plans.every((p) => consOf(p.plan).profit >= 0) });
    }
    const pick = tried.find((t) => t.safe) ?? [...tried].sort((x, y) => y.cons - x.cons || y.a.k - x.a.k)[0];
    const a = pick?.a ?? fallback(list);
    const plans = pick?.plans ?? [];
    const byCount = tried.map((t) => ({ subNiches: t.a.k, baseProfitEur: r2(t.base), conservativeProfitEur: r2(t.cons), everyOneSurvives: t.safe, chosen: t === pick })).sort((x, y) => x.subNiches - y.subNiches);
    // sub-niches that fit with more sub-niches but were left out because then one of them loses money in the bad case
    const losers = new Map<string, string>();
    for (const t of tried.filter((x) => pick && x.a.k > pick.a.k)) {
      const lost = t.plans.filter((p) => consOf(p.plan).profit < 0).map((p) => `${p.f.l.sub.label} perdería ${eurFmt(-consOf(p.plan).eur.profit)}`);
      for (const f of t.a.funded) if (!losers.has(f.l.cand.productId)) losers.set(f.l.cand.productId, `Cabe con ${t.a.k} sub-nichos y envío consolidado, pero entonces en el escenario conservador ${lost.join(" y ")}: el Director no abre un sub-nicho que pierde en el caso malo.`);
    }
    return { niche, subs: bySub.size, a, plans, byCount, losers, baseProfit: plans.reduce((t, p) => t + baseOf(p.plan).eur.profit, 0) };
  }).sort((x, y) => y.plans.length - x.plans.length || y.baseProfit - x.baseProfit || x.niche.localeCompare(y.niche));

  const chosen = settings.niche ? options.find((o) => o.niche === settings.niche) ?? null : options[0] ?? null;
  const niches = options.map((o) => ({ niche: o.niche, subNiches: o.subs, funded: o.plans.length, baseProfitEur: r2(o.baseProfit), chosen: o === chosen }));
  if (!chosen || !chosen.plans.length) {
    return {
      policyVersion: policy.version, date: input.date, status: "SIN_PRODUCTOS",
      headline: settings.niche
        ? `El nicho «${settings.niche}» no tiene productos PASS planificables en ${lead}: elige otro nicho o deja que el Director elija.`
        : "Aún no hay productos con PASS del Gatekeeper planificables: la tienda no compra productos sin validar. El piloto automático sigue investigando.",
      brand: null, settings, lead, budgetEur: budget, reserveForNextEur: budget, subNiches: [], byCount: chosen?.byCount ?? [], freightShare: 1,
      pending: unplannable.map(({ sector: _s, ...p }) => p), niches, totals: null, conditions: [], notes: [], missions: [],
    };
  }

  const niche = chosen.niche;
  const subNiches: StoreSubNiche[] = chosen.plans.map(({ f, plan }) => ({
    key: f.l.sub.key, label: f.l.sub.label, productId: f.l.cand.productId, name: f.l.cand.name, totalScore: f.l.cand.totalScore,
    qualifiedTop5: f.l.cand.topGate === null, allocationEur: r2(f.eur), moqBudgetEur: r2(budgetForUnits(f.cand.input, f.cand.input.sourcing.moq, lead, dp)), capBudgetEur: r2(f.cap),
    units: plan.lot.units, moq: plan.lot.moq, moqOk: plan.lot.moqOk,
    scenarios: plan.scenarios.map((s) => ({ key: s.key, label: s.label, profitEur: s.eur.profit, roi: s.roi, paybackDate: s.paybackDate })),
    launchDate: plan.timeline.find((x) => x.key === "LAUNCH")?.date ?? null,
    conditions: plan.conditions, markets: marketChecks(f.cand, plan.lot.units, settings, lead, policy), plan,
  }));

  // pending: PASS sub-niches that did not fit the money, vetoed ones, REVIEW products of the niche in new sub-niches, scout ideas
  const pending: StorePending[] = [
    ...chosen.a.skipped.map((l): StorePending => ({ kind: "SIN_DINERO", subNiche: l.sub.label, name: l.cand.name, productId: l.cand.productId,
      reason: chosen.losers.get(l.cand.productId) ?? `Su pedido mínimo (${l.cand.input.sourcing.moq} uds) necesita unos ${eurFmt(l.moqBudget)}: no cabe junto a los sub-nichos elegidos.`,
      next: "Entra con el segundo lote (con la caja que devuelvan los primeros sub-nichos) o negociando un MOQ menor." })),
    ...chosen.a.vetoed.map((l): StorePending => ({ kind: "PRODUCTO", subNiche: l.sub.label, name: l.cand.name, productId: l.cand.productId,
      reason: `El equipo lo veta: ${l.cand.team?.reasons[0] ?? "ver su revisión"}.`, next: "Queda fuera mientras dure el veto." })),
    ...unplannable.filter((u) => u.sector === niche).map(({ sector: _s, ...p }) => p),
  ];
  const taken = new Set([...subNiches.map((s) => s.key), ...pending.map((p) => p.subNiche.toLowerCase())]);
  for (const c of active.filter((x) => x.verdict !== "PASS" && sectorOf(x.category) === niche).sort((a, b) => b.totalScore - a.totalScore || a.productId.localeCompare(b.productId))) {
    const sub = subNicheOf(c.category, c.name);
    if (taken.has(sub.key)) continue;
    taken.add(sub.key);
    pending.push({ kind: "PRODUCTO", subNiche: sub.label, name: c.name, productId: c.productId,
      reason: `Gatekeeper ${c.verdict} ${c.totalScore.toFixed(1).replace(".", ",")}/100${c.weakestMetric ? ` (lo más débil: ${c.weakestMetric})` : ""}: la tienda solo compra PASS.`,
      next: "Aportar los datos que le faltan (export de Xray, cotizaciones, reseñas) y re-evaluar." });
  }
  const stems = (x: string) => x.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4).map((w) => w.slice(0, 5));
  const covers = (a: string, b: string) => stems(a).some((w) => stems(b).includes(w));
  const ideas = (policy.ideas[niche] ?? []).filter((i) => ![...taken].some((k) => covers(k, i)));
  const missions = ideas.slice(0, 3).map((i) => `Investiga el nicho de ${i} (${niche.toLowerCase()}) en USA y Europa`);
  for (const i of ideas.slice(0, 3)) {
    pending.push({ kind: "IDEA", subNiche: cap1(i), name: null, productId: null, reason: "Sub-nicho por investigar (hipótesis de la política, no un dato).", next: `Misión de los scouts: «Investiga el nicho de ${i}».` });
  }

  // the store's money: one trademark, the sum of every sub-niche, combined weekly cash curves
  const tmFees = subNiches.map((s) => s.plan.launchExtras.filter((x) => x.concept.startsWith("Solicitud de marca")).reduce((t, x) => t + x.eur, 0));
  const trademarkSavedEur = r2(tmFees.reduce((t, x) => t + x, 0) - Math.max(0, ...tmFees));
  const stockEur = r2(subNiches.reduce((t, s) => t + s.allocationEur, 0));
  const ppcBaseEur = r2(subNiches.reduce((t, s) => t + baseOf(s.plan).eur.ppcSpend, 0));
  const launchExtrasEur = r2(subNiches.reduce((t, s) => t + s.plan.investment.launchExtrasEur, 0) - trademarkSavedEur);
  const investmentEur = r2(stockEur + ppcBaseEur + launchExtrasEur);
  const valueAt = (curve: Array<{ day: number; cumulativeEur: number }>, day: number) => {
    let v = 0;
    for (const pt of curve) { if (pt.day <= day) v = pt.cumulativeEur; else break; }
    return v;
  };
  const horizon = Math.max(0, ...subNiches.flatMap((s) => s.plan.scenarios.map((x) => x.curve[x.curve.length - 1]?.day ?? 0)));
  const days: number[] = [];
  for (let d = 0; d <= horizon; d += 7) days.push(d);
  if (days[days.length - 1] !== horizon) days.push(horizon);
  const combined = (key: string) => days.map((d) => subNiches.reduce((t, s) => t + valueAt(s.plan.scenarios.find((x) => x.key === key)!.curve, d), 0) + trademarkSavedEur);
  const scenarios = director.sales.scenarios.map((sc) => {
    const series = combined(sc.key);
    let peak = 0;
    let peakIdx = 0;
    for (let i = 0; i < series.length; i++) if (series[i]! < peak) { peak = series[i]!; peakIdx = i; }
    const back = series.findIndex((v, i) => i > peakIdx && v >= 0);
    const profitEur = r2(subNiches.reduce((t, s) => t + s.plan.scenarios.find((x) => x.key === sc.key)!.eur.profit, 0) + trademarkSavedEur);
    const invested = stockEur + launchExtrasEur + subNiches.reduce((t, s) => t + s.plan.scenarios.find((x) => x.key === sc.key)!.eur.ppcSpend, 0);
    const paybackDay = peak < 0 && back >= 0 ? days[back]! : null;
    return { key: sc.key, label: sc.label, profitEur, roi: invested > 0 ? r4(profitEur / invested) : 0, peakCashEur: r2(-peak), paybackDay, paybackDate: paybackDay === null ? null : addDays(input.date, paybackDay) };
  });
  const base = combined("BASE");
  const cons = combined("CONSERVADOR");
  const curve = days.map((d, i) => ({ day: d, base: r2(base[i]!), conservative: r2(cons[i]!) }));

  const conditions: string[] = [];
  const notes: string[] = [];
  if (subNiches.length < policy.minSubNiches) {
    conditions.push(`Solo ${subNiches.length === 1 ? "un sub-nicho con PASS cabe" : `${subNiches.length} sub-nichos con PASS caben`} hoy en ${niche}: una tienda necesita al menos ${policy.minSubNiches}. Hasta entonces la inversión depende de ${subNiches.length === 1 ? "un solo producto" : "pocos productos"}; el piloto investiga los siguientes.`);
  }
  const best = [...chosen.byCount].sort((x, y) => y.baseProfitEur - x.baseProfitEur)[0];
  const mine = chosen.byCount.find((x) => x.chosen);
  if (best && mine && best.subNiches !== mine.subNiches && best.baseProfitEur > mine.baseProfitEur + 1) {
    notes.push(`Diversificar cuesta: con ${best.subNiches} sub-nicho${best.subNiches === 1 ? "" : "s"} el escenario base ganaría ${eurFmt(best.baseProfitEur)} frente a ${eurFmt(mine.baseProfitEur)} (lotes más pequeños pagan más por unidad y cada sub-nicho necesita su PPC, muestras e inspección); a cambio la tienda no depende de un solo producto.`);
  }
  for (const s of subNiches) for (const c of s.conditions) conditions.push(`${s.label} · ${c}`);
  if (chosen.a.share < 1) notes.push(`Envío consolidado: el transitario reúne en China la mercancía de las ${subNiches.length} fábricas y la envía junta (costes fijos del envío una sola vez). Si alguna fábrica no puede entregar en su almacén, ese sub-nicho paga su propio envío.`);
  const consS = scenarios.find((s) => s.key === "CONSERVADOR")!;
  const baseS = scenarios.find((s) => s.key === "BASE")!;
  if (consS.profitEur < 0) conditions.push(`La tienda pierde ${eurFmt(-consS.profitEur)} en el escenario conservador.`);
  const status: StoreStatus = subNiches.length >= policy.minSubNiches && !conditions.length ? "TIENDA_LISTA" : "CONDICIONAL";
  const reserveForNextEur = r2(Math.max(0, budget - stockEur));
  const headline = `${status === "TIENDA_LISTA" ? "Tienda lista" : "Tienda con condiciones"}: ${codename(niche)} · ${niche} · ${subNiches.length} sub-nicho${subNiches.length === 1 ? "" : "s"} (${subNiches.map((s) => s.label).join(", ")}) en ${settings.marketplaces.join(", ")} · ${eurFmt(stockEur)} en stock`
    + (reserveForNextEur >= 1 ? ` y ${eurFmt(reserveForNextEur)} esperando al siguiente sub-nicho` : "")
    + ` · base ${eurFmt(baseS.profitEur)} (ROI ${pct(baseS.roi)}), conservador ${eurFmt(consS.profitEur)}.`;

  return {
    policyVersion: policy.version, date: input.date, status, headline,
    brand: { codename: codename(niche), niche, note: "Código provisional: el nombre comercial y su registro (una sola marca para todos los sub-nichos) los decide una persona." },
    settings, lead, budgetEur: budget, reserveForNextEur, subNiches, byCount: chosen.byCount, freightShare: chosen.a.share, pending, niches,
    totals: { stockEur, ppcBaseEur, launchExtrasEur, trademarkSavedEur, investmentEur, scenarios, curve },
    conditions, notes, missions,
  };
}

/** Lines for the CLI and the daily report. */
export function storeLines(s: StorePlan): string[] {
  const out = [`Tienda (${s.date}): ${s.headline}`];
  for (const x of s.subNiches) {
    const b = x.scenarios.find((y) => y.key === "BASE")!;
    const c = x.scenarios.find((y) => y.key === "CONSERVADOR")!;
    out.push(`  ${x.label}: ${x.name} · ${eurFmt(x.allocationEur)} → ${x.units} uds (MOQ ${x.moq}${x.moqOk ? "" : ", negociar"}) · base ${eurFmt(b.profitEur)} · conservador ${eurFmt(c.profitEur)} · lanzamiento ${x.launchDate ?? "—"}`);
    for (const m of x.markets.filter((y) => !y.lead)) out.push(`    ${m.marketplace}: ${m.status} · ${m.note}`);
  }
  for (const p of s.pending) out.push(`  Pendiente · ${p.subNiche}${p.name ? ` (${p.name})` : ""}: ${p.reason}`);
  for (const c of s.conditions) out.push(`  Condición: ${c}`);
  for (const n of s.notes) out.push(`  Nota: ${n}`);
  return out;
}
