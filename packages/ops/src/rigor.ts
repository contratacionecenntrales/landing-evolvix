/**
 * Control de riesgo del Director (política `evolvix-rigor-2026.12`).
 *
 * The CEO (2026-12-11): «que se vuelvan muy estrictos y garanticen o afinen mucho los números y minimicen el riesgo». Nobody can
 * guarantee a launch; what can be guaranteed is that every number of the plan was pushed against the bad case before a euro moves:
 *
 * 1. **Data quality**: each input that drives the money is graded MEDIDO (API / export), DECLARADO (typed in a form or a quote),
 *    REFERENCIA (policy default) or FALTA, with how to make it better. The plan's numbers are only as good as their weakest inputs.
 * 2. **Sensitivity (tornado)**: the whole project plan is recomputed with each driver at its adverse value (price −10 %, factory cost
 *    +15 %, freight +50 %, duty +10 pp, sales −30 %, CPC +30 %, PPC conversion −25 %): what each one costs in the base scenario.
 * 3. **Worst case**: all the drivers adverse at once (base scenario) → capital at risk.
 * 4. **Grid**: every combination of the drivers (base or adverse, 2^7 = 128 plans): the share that still makes money. Deterministic,
 *    no random draws: the same plan gives the same grid.
 *
 * Strict rules: a single adverse driver that makes the base scenario lose money, a worst case that loses more than 25 % of what is
 * invested, or fewer than 60 % of the combinations in profit **block** the product (the Director plans the next one). Above 10 % of
 * capital at risk, under 90 % of profitable combinations or a data grade under 70 % → watch, and it becomes a condition of the plan.
 *
 * Pure: the caller passes `replan` (the Director's own `planProject`), so this file computes nothing about money itself.
 */
import type { CandidateInput, MarketplaceId } from "@evolvix/gatekeeper";

export const RIGOR_POLICY = {
  version: "evolvix-rigor-2026.12",
  drivers: [
    { key: "PRICE", label: "Precio de venta −10 %", factor: 0.9 },
    { key: "UNIT_COST", label: "Coste de fábrica +15 %", factor: 1.15 },
    { key: "FREIGHT", label: "Flete y costes del envío +50 %", factor: 1.5 },
    { key: "DUTY", label: "Arancel +10 pp", points: 0.1 },
    { key: "SALES", label: "Ventas −30 %", factor: 0.7 },
    { key: "CPC", label: "CPC +30 %", factor: 1.3 },
    { key: "CVR", label: "Conversión PPC −25 %", factor: 0.75 },
  ] as ReadonlyArray<{ key: RigorDriverKey; label: string; factor?: number; points?: number }>,
  limits: {
    /** Worst case (all drivers adverse, base scenario): loss over everything invested. */
    blockWorstLossShare: 0.25,
    warnWorstLossShare: 0.1,
    /** Share of the 2^n combinations with profit in the base scenario. */
    blockProfitableShare: 0.6,
    warnProfitableShare: 0.9,
    /** Weighted data grade (MEDIDO 1 · DECLARADO 0,6 · REFERENCIA 0,3 · FALTA 0). */
    warnDataScore: 0.7,
    /** Worst case: days until the cash is back (null = never within the horizon → block). */
    warnWorstPaybackDays: 365,
  },
  levelValue: { MEDIDO: 1, DECLARADO: 0.6, REFERENCIA: 0.3, FALTA: 0 } as Record<DataLevel, number>,
  /** Minimum keywords with CPC / competitors for the PPC and demand to count as measured. */
  minKeywords: 5,
  minCompetitors: 5,
  /** Supplier quotes on file for the factory cost to count as measured (not just the one typed in the form). */
  minQuotes: 2,
  /** The grid runs on this many candidates (the best after the first ranking): 128 plans each. */
  gridCandidates: 4,
} as const;
export type RigorPolicy = typeof RIGOR_POLICY;

export type RigorDriverKey = "PRICE" | "UNIT_COST" | "FREIGHT" | "DUTY" | "SALES" | "CPC" | "CVR";
export type DataLevel = "MEDIDO" | "DECLARADO" | "REFERENCIA" | "FALTA";
export type RigorStatus = "OK" | "ATENCION" | "BLOQUEA";

export interface RigorReport {
  policyVersion: string;
  status: RigorStatus;
  headline: string;
  investmentEur: number;
  baseProfitEur: number;
  conservativeProfitEur: number;
  /** Profit band of the plan: worst case … optimistic scenario. */
  range: { lowEur: number; highEur: number };
  data: { score: number; items: Array<{ key: string; label: string; level: DataLevel; source: string; improve: string | null }> };
  /** Tornado: each driver alone at its adverse value, most expensive first. */
  drivers: Array<{ key: RigorDriverKey; label: string; baseProfitEur: number | null; conservativeProfitEur: number | null; deltaEur: number; breaksBase: boolean; paybackDay: number | null; note: string | null }>;
  worstCase: { profitEur: number; lossShare: number; paybackDay: number | null; note: string | null };
  /** ACOS paying the market CPC (CPC / (conversion × price)), today and with CPC +30 % and conversion −25 %, against break-even. */
  ppcAtMarket: { acos: number; stressedAcos: number; breakEvenAcos: number } | null;
  grid: { combos: number; profitable: number; share: number } | null;
  blockers: string[];
  warnings: string[];
  /** What to lock down first to cut the risk (the two most expensive drivers and the weakest data). */
  advice: string[];
}

/** A plan's money as the review needs it (a slice of the Director's ProjectPlan). */
export interface PlanMoney {
  investmentEur: number;
  scenarios: Array<{ key: string; profitEur: number }>;
  /** Base scenario: day the cash is recovered (null = not within the horizon). */
  basePaybackDay?: number | null;
  /** PPC as planned: the market CPC, the expected conversion, the price and the break-even ACOS. */
  ppc?: { cpc: number; conversionRate: number; price: number; breakEvenAcos: number };
}

export interface RigorInput {
  candidate: CandidateInput;
  /** The marketplace the plan sells in (its economics are the ones stressed). */
  marketplace: MarketplaceId;
  plan: PlanMoney;
  /** Recomputes the whole plan with a changed candidate and a factor on the sales pace; throws (with the reason) if it cannot be planned. */
  replan: (candidate: CandidateInput, salesFactor: number) => PlanMoney;
  /** Real launches' price bias known (calibration with ≥ 5 mature launches). */
  priceBiasKnown: boolean;
  /** Supplier quotes on file for this product (pasted in the agents' launcher). */
  supplierQuotes?: number;
  /** Run the 2^n grid (costly: 128 plans). */
  grid: boolean;
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const eur = (x: number) => `${x < 0 ? "−" : ""}${String(Math.round(Math.abs(x))).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} €`;
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;

/** The candidate with the chosen drivers at their adverse values (sales are applied by the caller as a pace factor). */
export function stressCandidate(c: CandidateInput, marketplace: MarketplaceId, keys: readonly RigorDriverKey[], policy: RigorPolicy = RIGOR_POLICY): { candidate: CandidateInput; salesFactor: number } {
  const d = (k: RigorDriverKey) => policy.drivers.find((x) => x.key === k)!;
  const on = new Set(keys);
  let out: CandidateInput = c;
  if (on.has("PRICE") || on.has("DUTY")) {
    out = { ...out, markets: out.markets.map((m) => m.marketplace !== marketplace ? m : {
      ...m,
      ...(on.has("PRICE") ? { sellingPrice: m.sellingPrice * d("PRICE").factor! } : {}),
      ...(on.has("DUTY") ? { additionalTariffRate: m.additionalTariffRate + d("DUTY").points! } : {}),
    }) };
  }
  if (on.has("UNIT_COST")) out = { ...out, sourcing: { ...out.sourcing, unitCost: out.sourcing.unitCost * d("UNIT_COST").factor! } };
  if (on.has("FREIGHT") && out.sourcing.freight) {
    const f = out.sourcing.freight;
    const k = d("FREIGHT").factor!;
    out = { ...out, sourcing: { ...out.sourcing, freight: {
      ...f,
      ...(f.ratePerCbm !== undefined ? { ratePerCbm: f.ratePerCbm * k } : {}),
      ...(f.ratePerKg !== undefined ? { ratePerKg: f.ratePerKg * k } : {}),
      fixedCostPerShipment: f.fixedCostPerShipment * k,
    } } };
  }
  if (on.has("CPC")) out = { ...out, signals: { ...out.signals, keywords: out.signals.keywords.map((x) => ({ ...x, cpc: x.cpc * d("CPC").factor! })) } };
  if (on.has("CVR")) out = { ...out, signals: { ...out.signals, ppcConversionRate: out.signals.ppcConversionRate * d("CVR").factor! } };
  return { candidate: out, salesFactor: on.has("SALES") ? d("SALES").factor! : 1 };
}

/** Grades the inputs that drive the money. */
export function dataQuality(input: Pick<RigorInput, "candidate" | "marketplace" | "priceBiasKnown" | "supplierQuotes">, policy: RigorPolicy = RIGOR_POLICY): RigorReport["data"] {
  const c = input.candidate;
  const m = c.markets.find((x) => x.marketplace === input.marketplace);
  const items: RigorReport["data"]["items"] = [];
  const add = (key: string, label: string, level: DataLevel, source: string, improve: string | null) => items.push({ key, label, level, source, improve: level === "MEDIDO" ? null : improve });

  const feeSrc = m?.feeSource?.referral ?? m?.feeSource?.fulfillment ?? null;
  add("FEES", "Tarifas del marketplace", feeSrc && /sp-api|liquidaci|settlement/i.test(feeSrc) ? "MEDIDO" : m?.referralRate !== undefined || m?.fulfillmentFee !== undefined ? "DECLARADO" : "REFERENCIA",
    feeSrc ?? (m?.referralRate !== undefined ? "tecleadas en el formulario" : "tabla de referencia"), "Sincroniza el producto con SP-API (tarifas reales a tu precio).");
  const comps = c.signals.competitors.length;
  add("DEMAND", "Demanda (unidades/mes)", comps >= policy.minCompetitors ? "MEDIDO" : c.signals.monthlyUnits > 0 ? "DECLARADO" : "FALTA",
    comps ? `Xray de Helium 10: ${comps} competidores (estimación de Helium 10)` : "sin Xray", "Sube un Xray reciente del nicho (y compáralo con el BSR de SP-API en el Laboratorio).");
  const kw = c.signals.keywords.filter((k) => k.cpc > 0).length;
  add("CPC", "CPC de las keywords", kw >= policy.minKeywords ? "MEDIDO" : kw > 0 ? "DECLARADO" : "FALTA",
    kw ? `${kw} keywords con CPC (Cerebro / Magnet)` : "sin keywords", "Sube Cerebro y Magnet del nicho (al menos 5 keywords con CPC).");
  add("CVR", "Conversión PPC", c.signals.ppcConversionRate > 0 ? "DECLARADO" : "FALTA", "tecleada en el formulario",
    "Se mide con la primera lectura de Amazon Ads: hasta entonces, el KPI de conversión de la semana 1 decide si se escala.");
  const quotes = input.supplierQuotes ?? 0;
  add("COST", "Coste de fábrica", quotes >= policy.minQuotes ? "MEDIDO" : "DECLARADO", quotes ? `${quotes} cotización(es) pegadas` : "precio tecleado en el formulario",
    `Pega al menos ${policy.minQuotes} cotizaciones reales (FOB, MOQ, plazo) en el lanzador de agentes de la evaluación.`);
  add("FREIGHT", "Flete", c.sourcing.incoterm === "DDP" || c.sourcing.freight ? "DECLARADO" : "FALTA",
    c.sourcing.incoterm === "DDP" ? "incluido en el precio DDP" : c.sourcing.freight ? `tarifa ${c.sourcing.freight.mode} del formulario` : "sin cotización de flete",
    "Pide 2 cotizaciones al transitario con el volumen y el peso del lote (los da el Agente de Flete).");
  add("DUTY", "Arancel (código HTS)", "DECLARADO", "tipo tecleado en el formulario", "Confirma el código HTS y el tipo con un agente de aduanas con licencia.");
  add("REVIEWS", "Defectos de la competencia (reseñas 1-3★)", c.reviews?.defectClusters?.length ? "MEDIDO" : "FALTA",
    c.reviews?.defectClusters?.length ? `${c.reviews.defectClusters.length} defectos minados` : "sin reseñas minadas", "El piloto automático mina las reseñas de los 5 competidores principales (Apify).");
  add("BIAS", "Corrección con lanzamientos reales", input.priceBiasKnown ? "MEDIDO" : "REFERENCIA", input.priceBiasKnown ? "sesgo de precio de la última calibración" : "aún sin lanzamientos maduros",
    "Llega solo con los primeros lanzamientos reales (≥ 5 con 60 días de ventas).");
  const score = items.reduce((s, x) => s + policy.levelValue[x.level], 0) / items.length;
  return { score: r4(score), items };
}

const ADVICE: Record<RigorDriverKey, string> = {
  PRICE: "Precio: no lances por debajo del precio del plan; si la competencia baja precios, compite con el listing y el pack, no con el precio.",
  UNIT_COST: "Coste: cierra el precio por escrito con el proveedor elegido (3 cotizaciones, Trade Assurance) antes del depósito.",
  FREIGHT: "Flete: pide 2 cotizaciones al transitario con el volumen y el peso exactos y reserva con antelación.",
  DUTY: "Arancel: confirma el código HTS con un agente de aduanas antes de pedir; un tipo más alto se come el margen.",
  SALES: "Ventas: el primer lote es una prueba; no repongas hasta cumplir el KPI de los 60 días.",
  CPC: "CPC: puja con el tope del plan y pausa las keywords sin ventas en 14 días; no subas pujas a ciegas.",
  CVR: "Conversión: el listing (fotos, título, A+) decide la conversión; prepáralo con la muestra aprobada y revisa el KPI cada semana.",
};

/** The strict review of one plan. */
export function rigorReview(input: RigorInput, policy: RigorPolicy = RIGOR_POLICY): RigorReport {
  const prof = (p: PlanMoney, key: string) => p.scenarios.find((s) => s.key === key)?.profitEur ?? 0;
  const base = prof(input.plan, "BASE");
  const cons = prof(input.plan, "CONSERVADOR");
  const high = Math.max(...input.plan.scenarios.map((s) => s.profitEur));
  const invested = input.plan.investmentEur;
  // a plan that cannot be made under the stress (it loses money on every unit) counts as losing everything invested
  const run = (keys: readonly RigorDriverKey[]): { base: number; cons: number; payback: number | null; note: string | null } => {
    const s = stressCandidate(input.candidate, input.marketplace, keys, policy);
    try {
      const p = input.replan(s.candidate, s.salesFactor);
      return { base: prof(p, "BASE"), cons: prof(p, "CONSERVADOR"), payback: p.basePaybackDay ?? null, note: null };
    } catch (e) {
      return { base: -invested, cons: -invested, payback: null, note: `No se puede planificar así (${e instanceof Error ? e.message : String(e)}): se cuenta como pérdida de todo lo invertido.` };
    }
  };
  const basePayback = input.plan.basePaybackDay ?? null;

  const drivers = policy.drivers.map((d) => {
    const r = run([d.key]);
    // slower sales barely move the lot's profit (it sells out later): what they move is the cash
    const slower = r.note === null && basePayback !== null && (r.payback === null || r.payback > basePayback)
      ? `Recupera la caja ${r.payback === null ? "fuera del horizonte" : `el día ${r.payback} (en el plan, el día ${basePayback})`}.` : null;
    return { key: d.key, label: d.label, baseProfitEur: r2(r.base), conservativeProfitEur: r2(r.cons), deltaEur: r2(r.base - base), breaksBase: r.base < 0, paybackDay: r.payback, note: r.note ?? slower };
  }).sort((a, b) => a.deltaEur - b.deltaEur || a.key.localeCompare(b.key));

  const all = run(policy.drivers.map((d) => d.key));
  const lossShare = invested > 0 ? Math.max(0, -all.base) / invested : 0;
  const worstCase = { profitEur: r2(all.base), lossShare: r4(lossShare), paybackDay: all.payback, note: all.note };
  const ppc = input.plan.ppc;
  const ppcAtMarket = ppc && ppc.conversionRate > 0 && ppc.price > 0 ? (() => {
    const k = (key: RigorDriverKey) => policy.drivers.find((x) => x.key === key)?.factor ?? 1;
    const acos = ppc.cpc / (ppc.conversionRate * ppc.price);
    return { acos: r4(acos), stressedAcos: r4(acos * k("CPC") / k("CVR")), breakEvenAcos: r4(ppc.breakEvenAcos) };
  })() : null;

  let grid: RigorReport["grid"] = null;
  if (input.grid) {
    const keys = policy.drivers.map((d) => d.key);
    let profitable = 0;
    const combos = 2 ** keys.length;
    for (let mask = 0; mask < combos; mask++) {
      const on = keys.filter((_, i) => (mask >> i) & 1);
      if ((on.length === 0 ? base : run(on).base) > 0) profitable++;
    }
    grid = { combos, profitable, share: r4(profitable / combos) };
  }

  const data = dataQuality(input, policy);
  const L = policy.limits;
  const blockers: string[] = [];
  const warnings: string[] = [];
  for (const d of drivers) if (d.breaksBase) blockers.push(`Con «${d.label}» el escenario base pierde ${eur(-(d.baseProfitEur ?? 0))}: un solo imprevisto lo hunde.`);
  if (lossShare > L.blockWorstLossShare) blockers.push(`Caso pésimo (todo en contra): pierde ${eur(-all.base)}, el ${pct(lossShare)} de lo invertido (tope ${pct(L.blockWorstLossShare)}).`);
  else if (lossShare > L.warnWorstLossShare) warnings.push(`Caso pésimo: pierde ${eur(-all.base)}, el ${pct(lossShare)} de lo invertido (aviso desde ${pct(L.warnWorstLossShare)}).`);
  if (grid && grid.share < L.blockProfitableShare) blockers.push(`Solo ${grid.profitable} de ${grid.combos} combinaciones de imprevistos dejan beneficio (${pct(grid.share)}; mínimo ${pct(L.blockProfitableShare)}).`);
  else if (grid && grid.share < L.warnProfitableShare) warnings.push(`${grid.profitable} de ${grid.combos} combinaciones de imprevistos dejan beneficio (${pct(grid.share)}; objetivo ${pct(L.warnProfitableShare)}).`);
  if (all.note === null && all.payback === null) blockers.push("Caso pésimo: la caja no se recupera dentro del horizonte del plan (el lote no se termina de vender).");
  else if (all.payback !== null && all.payback > L.warnWorstPaybackDays) warnings.push(`Caso pésimo: la caja vuelve el día ${all.payback} (aviso desde ${L.warnWorstPaybackDays} días).`);
  if (ppcAtMarket && ppcAtMarket.acos > ppcAtMarket.breakEvenAcos) warnings.push(`Pagando el CPC de mercado el ACOS sería ${pct(ppcAtMarket.acos)}, por encima del de equilibrio (${pct(ppcAtMarket.breakEvenAcos)}): con la puja tope del plan se ganan menos subastas y el lanzamiento será más lento.`);
  else if (ppcAtMarket && ppcAtMarket.stressedAcos > ppcAtMarket.breakEvenAcos) warnings.push(`Con CPC +30 % y conversión −25 % el ACOS de mercado sería ${pct(ppcAtMarket.stressedAcos)}, por encima del de equilibrio (${pct(ppcAtMarket.breakEvenAcos)}): el plan aguanta pujando al tope, pero venderá más despacio.`);
  if (data.score < L.warnDataScore) warnings.push(`Calidad del dato ${pct(data.score)} (objetivo ${pct(L.warnDataScore)}): ${data.items.filter((x) => x.level === "FALTA" || x.level === "REFERENCIA").map((x) => x.label.toLowerCase()).join(", ") || "demasiados datos tecleados"}.`);

  const status: RigorStatus = blockers.length ? "BLOQUEA" : warnings.length ? "ATENCION" : "OK";
  const advice = [
    ...drivers.filter((d) => d.deltaEur < 0).slice(0, 2).map((d) => `${ADVICE[d.key]} (cuesta ${eur(-d.deltaEur)} en el base)`),
    ...data.items.filter((x) => x.improve && (x.level === "FALTA" || x.level === "REFERENCIA")).slice(0, 2).map((x) => `${x.label}: ${x.improve}`),
  ];
  const headline = `Control de riesgo: ${status === "OK" ? "aprobado" : status === "ATENCION" ? "con avisos" : "bloquea"} · beneficio entre ${eur(all.base)} (caso pésimo) y ${eur(high)} (optimista), base ${eur(base)}`
    + (grid ? ` · ${grid.profitable}/${grid.combos} combinaciones con beneficio` : "") + ` · calidad del dato ${Math.round(data.score * 100)} %.`;
  return {
    policyVersion: policy.version, status, headline, investmentEur: r2(invested), baseProfitEur: r2(base), conservativeProfitEur: r2(cons),
    range: { lowEur: r2(Math.min(all.base, cons)), highEur: r2(high) }, data, drivers, worstCase, ppcAtMarket, grid, blockers, warnings, advice,
  };
}
