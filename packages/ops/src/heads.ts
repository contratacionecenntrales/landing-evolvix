/**
 * Mesa de responsables · cada hora, cada jefe de departamento propone SÍ o NO sobre cada producto (política `evolvix-heads-2026.12`).
 *
 * The CEO (2026-12-21): «que los responsables también propongan, por tener guardados y por ir analizando cada hora sin parar qué sí
 * y qué no». Every hour, 24/7 (the worker; independent of the autopilot switch), seven heads read the same facts and vote on every
 * active product from their own area, with the number that decided it:
 *
 * - Mercado (Head of Market Intelligence): demand, competition, seasonality, viral potential (M01, M02, M04, M05).
 * - Producto y compras (Head of Product & Supply Chain): unit economics, cost cushion and lead time (M03, M12, knockouts).
 * - Crecimiento (Head of Growth & Launch): acquisition cost and differentiation (M09, M08).
 * - Marca y legal (Head of Brand & Legal): patents, trademarks, certificates (M07).
 * - Logística (Head of Logistics): size tier, weight, fragility, hazmat (M06).
 * - Plataforma y resultados (Head of Platform & Results): today's Top 5 gates.
 * - Riesgo (Director de Proyecto): robustness under stress, price cushion and, for the planned product, the risk control and prudence.
 *
 * Each vote is SÍ, NO or DUDA (with what would turn it into SÍ). The table's verdict is prudent: NO if a head with a veto says NO
 * (product, legal, risk), if three say NO or if the Gatekeeper rejects; SÍ only with ≥ 5 SÍ, no NO and a PASS; DUDA otherwise.
 * Each round is stored with what changed since the previous one. The heads propose; they never approve, buy or move a stage
 * (the delegated CEO and the CEO decide). Pure and deterministic: facts in, round out.
 */
import type { MetricId } from "@evolvix/gatekeeper";

export type HeadVote = "SI" | "NO" | "DUDA";
export type HeadKey = "HEAD_MARKET_INTEL" | "HEAD_PRODUCT_SUPPLY" | "HEAD_GROWTH" | "HEAD_LEGAL" | "HEAD_LOGISTICS" | "HEAD_PLATFORM" | "PROJECT_DIRECTOR";

export const HEADS_POLICY = {
  version: "evolvix-heads-2026.12",
  /** A round every hour, 24/7 (CEO, 2026-12-21). */
  everyMinutes: 60,
  /** Products per round (the best by score first). */
  maxProducts: 200,
  heads: [
    { key: "HEAD_MARKET_INTEL", area: "Mercado", name: "Head of Market Intelligence", veto: false },
    { key: "HEAD_PRODUCT_SUPPLY", area: "Producto y compras", name: "Head of Product & Supply Chain", veto: true },
    { key: "HEAD_GROWTH", area: "Crecimiento", name: "Head of Growth & Launch", veto: false },
    { key: "HEAD_LEGAL", area: "Marca y legal", name: "Head of Brand & Legal", veto: true },
    { key: "HEAD_LOGISTICS", area: "Logística", name: "Head of Logistics", veto: false },
    { key: "HEAD_PLATFORM", area: "Plataforma y resultados", name: "Head of Platform & Results", veto: false },
    { key: "PROJECT_DIRECTOR", area: "Riesgo", name: "Director de Proyecto", veto: true },
  ] as ReadonlyArray<{ key: HeadKey; area: string; name: string; veto: boolean }>,
  /** Sub-score thresholds (0-1): ≥ yes → SÍ, < no → NO, in between → DUDA. */
  thresholds: {
    demand: { yes: 0.6, no: 0.35 },
    competition: { yes: 0.5, no: 0.3 },
    economics: { yes: 0.6, no: 0.35 },
    leadTime: { yes: 0.5, no: 0.2 },
    acquisition: { yes: 0.5, no: 0.3 },
    differentiation: { yes: 0.4, no: 0.15 },
    legal: { yes: 0.6, no: 0.3 },
    logistics: { yes: 0.6, no: 0.3 },
    costCushion: { yes: 0.2, no: 0.05 },
    robustness: { yes: 0.71, no: 0.43 },
    priceCushion: { yes: 0.12, no: 0.03 },
  },
  table: { minYes: 5, noVotesForNo: 3 },
} as const;
export type HeadsPolicy = typeof HEADS_POLICY;

export interface HeadsFact {
  productId: string;
  name: string;
  category: string;
  stage: string;
  marketplace: string;
  verdict: string;
  totalScore: number;
  knockouts: string[];
  metricScores: Partial<Record<MetricId, number>>;
  netMargin: number;
  roi: number;
  robustness: number;
  priceCushion: number;
  costCushion: number;
  duplicate: boolean;
  /** First Top 5 gate failed today: null = clears all; undefined = today's Top 5 not computed. */
  topGate: string | null | undefined;
  /** Briefs of the Heads in Jarvis's latest review (Supply / Growth): GO, REVIEW, NO_GO. */
  briefs?: Array<{ managerKey: string; recommendation: string; headline: string }>;
  /** The Director's latest global plan, when this is its chosen product. */
  director?: { chosen: boolean; rigor: string | null; prudence: string | null; prudenceHeadline: string | null; blocker: string | null };
}

export interface HeadOpinion { key: HeadKey; area: string; name: string; vote: HeadVote; reason: string; evidence: string[] }

export interface ProductVerdict {
  productId: string;
  name: string;
  category: string;
  stage: string;
  marketplace: string;
  verdict: string;
  totalScore: number;
  table: HeadVote;
  tableReason: string;
  yes: number;
  no: number;
  doubt: number;
  heads: HeadOpinion[];
  /** The table's vote in the previous round (null = new product); set only when it changed. */
  changedFrom?: HeadVote | null;
}

export interface HeadsRound {
  policyVersion: string;
  at: string;
  products: ProductVerdict[];
  summary: { products: number; yes: number; no: number; doubt: number };
  byHead: Array<{ key: HeadKey; area: string; yes: number; no: number; doubt: number }>;
  changes: Array<{ productId: string; name: string; from: HeadVote | null; to: HeadVote; reason: string }>;
  headline: string;
}

const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const sc = (x: number | undefined) => (x === undefined ? "sin dato" : x.toFixed(2).replace(".", ","));

function grade(x: number | undefined, t: { yes: number; no: number }): HeadVote {
  if (x === undefined || Number.isNaN(x)) return "DUDA";
  return x >= t.yes ? "SI" : x < t.no ? "NO" : "DUDA";
}
/** Worst of several votes: any NO → NO; any DUDA → DUDA; else SÍ. */
const worst = (...v: HeadVote[]): HeadVote => (v.includes("NO") ? "NO" : v.includes("DUDA") ? "DUDA" : "SI");

const VOTE_WORD: Record<HeadVote, string> = { SI: "Sí", NO: "No", DUDA: "Duda" };

function opinion(head: (typeof HEADS_POLICY.heads)[number], f: HeadsFact, p: HeadsPolicy): Omit<HeadOpinion, "key" | "area" | "name"> {
  const t = p.thresholds;
  const m = f.metricScores;
  const brief = (k: string) => f.briefs?.find((b) => b.managerKey === k);
  switch (head.key) {
    case "HEAD_MARKET_INTEL": {
      const d = grade(m.M01_DEMAND, t.demand);
      const c = grade(m.M02_COMPETITION, t.competition);
      const vote = worst(d, c);
      const ev = [`Demanda M01 ${sc(m.M01_DEMAND)}`, `Competencia M02 ${sc(m.M02_COMPETITION)}`, `Estacionalidad M04 ${sc(m.M04_SEASONALITY)}`, `Viral M05 ${sc(m.M05_VIRALITY)}`];
      const reason = vote === "SI" ? "Hay demanda y la competencia deja hueco."
        : d === "NO" ? "Poca demanda: no merece el lote." : c === "NO" ? "Competencia demasiado fuerte en la primera página."
        : "Demanda o competencia en el límite: otro Xray en unas semanas lo aclara.";
      return { vote, reason, evidence: ev };
    }
    case "HEAD_PRODUCT_SUPPLY": {
      const ko = f.knockouts.filter((k) => /MARGIN|ROI|LEAD_TIME_EXCESSIVE/.test(k));
      const supply = brief("HEAD_PRODUCT_SUPPLY");
      const vote = ko.length || supply?.recommendation === "NO_GO" ? "NO"
        : worst(grade(m.M03_UNIT_ECONOMICS, t.economics), grade(m.M12_LEAD_TIME, t.leadTime), grade(f.costCushion, t.costCushion));
      const ev = [`Margen neto ${pct(f.netMargin)}`, `ROI ${pct(f.roi)}`, `Economía M03 ${sc(m.M03_UNIT_ECONOMICS)}`, `Plazo M12 ${sc(m.M12_LEAD_TIME)}`, `Aguanta una subida de coste del ${pct(f.costCushion)}`,
        ...(supply ? [`Su informe a Jarvis: ${supply.recommendation} · ${supply.headline}`] : [])];
      const reason = ko.length ? `Knockout: ${ko.join(", ")}.` : supply?.recommendation === "NO_GO" ? "Su informe a Jarvis dice NO_GO."
        : vote === "SI" ? "Los números por unidad y el plazo aguantan." : vote === "NO" ? "Margen, plazo o colchón de coste por debajo del mínimo."
        : "Números justos: hace falta cotización real de 2 fábricas.";
      return { vote, reason, evidence: ev };
    }
    case "HEAD_GROWTH": {
      const growth = brief("HEAD_GROWTH");
      const vote = growth?.recommendation === "NO_GO" ? "NO" : worst(grade(m.M09_ACQUISITION_COST, t.acquisition), grade(m.M08_DIFFERENTIATION, t.differentiation));
      const reason = growth?.recommendation === "NO_GO" ? "Su informe a Jarvis dice no lanzar."
        : vote === "SI" ? "Se puede comprar tráfico por debajo del ACOS de equilibrio y hay con qué diferenciarse."
        : vote === "NO" ? "Captar clientes costaría más de lo que deja la venta, o no hay con qué diferenciarse." : "Coste de adquisición o diferenciación en el límite: faltan reseñas minadas o keywords.";
      return { vote, reason, evidence: [`Adquisición M09 ${sc(m.M09_ACQUISITION_COST)}`, `Diferenciación M08 ${sc(m.M08_DIFFERENTIATION)}`, ...(growth ? [`Su informe a Jarvis: ${growth.recommendation} · ${growth.headline}`] : [])] };
    }
    case "HEAD_LEGAL": {
      const ko = f.knockouts.filter((k) => /PATENT|TRADEMARK|CERTIF|COMPLIANCE|FEASIBLE/.test(k));
      const vote = ko.length ? "NO" : grade(m.M07_LEGAL_COMPLIANCE, t.legal);
      return { vote, reason: ko.length ? `Knockout legal: ${ko.join(", ")}.` : vote === "SI" ? "Sin riesgo de patente o marca y certificados viables." : vote === "NO" ? "Riesgo legal o de certificación alto." : "Riesgo legal medio: búsqueda de patentes y marcas antes de pagar.",
        evidence: [`Legal M07 ${sc(m.M07_LEGAL_COMPLIANCE)}`] };
    }
    case "HEAD_LOGISTICS": {
      const ko = f.knockouts.filter((k) => /OVERSIZE|HAZMAT/.test(k));
      const vote = ko.length ? "NO" : grade(m.M06_LOGISTICS, t.logistics);
      return { vote, reason: ko.length ? `Knockout logístico: ${ko.join(", ")}.` : vote === "SI" ? "Tamaño y peso baratos de mover y almacenar." : vote === "NO" ? "Voluminoso, pesado, frágil o peligroso: el flete y el almacén se comen el margen." : "Logística aceptable pero cara: cotiza el flete con medidas reales.",
        evidence: [`Logística M06 ${sc(m.M06_LOGISTICS)}`] };
    }
    case "HEAD_PLATFORM": {
      const vote: HeadVote = f.topGate === null ? "SI" : f.topGate === undefined ? "DUDA" : "NO";
      return { vote, reason: vote === "SI" ? "Supera todos los filtros del Top 5 de hoy." : vote === "DUDA" ? "El Top 5 de hoy aún no está calculado." : `No supera el filtro del Top 5 «${f.topGate}».`,
        evidence: [`Top 5: ${f.topGate === null ? "supera todos los filtros" : f.topGate ?? "sin calcular"}`] };
    }
    case "PROJECT_DIRECTOR": {
      const dir = f.director;
      const planned: HeadVote | null = dir?.chosen ? (dir.rigor === "BLOQUEA" || dir.prudence === "BLOQUEA" ? "NO" : dir.prudence === "OK" && dir.rigor !== "BLOQUEA" ? "SI" : "DUDA") : null;
      const vote = worst(grade(f.robustness, t.robustness), grade(f.priceCushion, t.priceCushion), ...(planned ? [planned] : []));
      const ev = [`Aguanta ${Math.round(f.robustness * 100)} % de los escenarios de estrés`, `Soporta una bajada de precio del ${pct(f.priceCushion)}`,
        ...(dir?.chosen ? [`Es el producto del plan: control de riesgo ${dir.rigor ?? "—"}, prudencia ${dir.prudence ?? "—"}`] : []), ...(dir?.prudenceHeadline ? [dir.prudenceHeadline] : [])];
      const reason = dir?.chosen && planned === "NO" ? `El plan lo bloquea: ${dir.blocker ?? "riesgo por encima de lo aceptable"}.`
        : vote === "SI" ? "Aguanta el estrés con colchón; el riesgo cabe en lo que la empresa acepta."
        : vote === "NO" ? "Se rompe con poco: una guerra de precios o un coste mayor lo deja sin beneficio." : "Riesgo en el límite: poco colchón de precio o pocos escenarios aguantados.";
      return { vote, reason, evidence: ev };
    }
  }
}

/** One round of the heads' table over the facts (sorted by score; duplicates and closed stages out). */
export function headsRound(facts: HeadsFact[], at: string, previous: Pick<HeadsRound, "products"> | null = null, policy: HeadsPolicy = HEADS_POLICY): HeadsRound {
  const prev = new Map((previous?.products ?? []).map((x) => [x.productId, x.table]));
  const items = facts.filter((f) => !f.duplicate && !["REJECTED", "ARCHIVED"].includes(f.stage))
    .sort((a, b) => b.totalScore - a.totalScore || a.productId.localeCompare(b.productId)).slice(0, policy.maxProducts);
  const products: ProductVerdict[] = items.map((f) => {
    const heads = policy.heads.map((h) => ({ key: h.key, area: h.area, name: h.name, ...opinion(h, f, policy) }));
    const yes = heads.filter((h) => h.vote === "SI").length;
    const no = heads.filter((h) => h.vote === "NO").length;
    const doubt = heads.length - yes - no;
    const vetoes = heads.filter((h) => h.vote === "NO" && policy.heads.find((x) => x.key === h.key)!.veto);
    let table: HeadVote;
    let tableReason: string;
    if (f.verdict === "REJECT") { table = "NO"; tableReason = "El Gatekeeper lo rechaza."; }
    else if (vetoes.length) { table = "NO"; tableReason = `Veto de ${vetoes.map((h) => h.area).join(" y ")}: ${vetoes[0]!.reason}`; }
    else if (no >= policy.table.noVotesForNo) { table = "NO"; tableReason = `${no} responsables dicen no (${heads.filter((h) => h.vote === "NO").map((h) => h.area).join(", ")}).`; }
    else if (yes >= policy.table.minYes && no === 0 && f.verdict === "PASS") { table = "SI"; tableReason = `${yes} de ${heads.length} responsables dicen sí y nadie dice no.`; }
    else {
      table = "DUDA";
      const why = [...heads.filter((h) => h.vote !== "SI").map((h) => h.area.toLowerCase()), ...(f.verdict !== "PASS" ? [`Gatekeeper ${f.verdict}`] : [])];
      tableReason = `Falta convencer a: ${why.join(", ")}.`;
    }
    const before = prev.has(f.productId) ? prev.get(f.productId)! : null;
    return {
      productId: f.productId, name: f.name, category: f.category, stage: f.stage, marketplace: f.marketplace, verdict: f.verdict, totalScore: f.totalScore,
      table, tableReason, yes, no, doubt, heads, ...(previous && before !== table ? { changedFrom: before } : {}),
    };
  });
  const count = (v: HeadVote) => products.filter((x) => x.table === v).length;
  const byHead = policy.heads.map((h) => {
    const votes = products.map((x) => x.heads.find((o) => o.key === h.key)!.vote);
    return { key: h.key, area: h.area, yes: votes.filter((v) => v === "SI").length, no: votes.filter((v) => v === "NO").length, doubt: votes.filter((v) => v === "DUDA").length };
  });
  const changes = products.filter((x) => "changedFrom" in x).map((x) => ({ productId: x.productId, name: x.name, from: x.changedFrom ?? null, to: x.table, reason: x.tableReason }));
  const summary = { products: products.length, yes: count("SI"), no: count("NO"), doubt: count("DUDA") };
  const headline = products.length
    ? `Mesa de responsables: ${summary.yes} sí, ${summary.no} no y ${summary.doubt} en duda de ${summary.products} productos`
      + (previous ? ` · ${changes.length ? `${changes.length} cambio(s) desde la ronda anterior` : "sin cambios desde la ronda anterior"}` : " · primera ronda") + "."
    : "Mesa de responsables: aún no hay productos evaluados que votar.";
  return { policyVersion: policy.version, at, products, summary, byHead, changes, headline };
}

/** Lines for the CLI / daily report. */
export function headsLines(r: HeadsRound, limit = 10): string[] {
  const lines = [r.headline];
  for (const c of r.changes.slice(0, limit)) lines.push(`  Cambio: «${c.name}» ${c.from ? VOTE_WORD[c.from] : "nuevo"} → ${VOTE_WORD[c.to]} (${c.reason})`);
  for (const p of r.products.filter((x) => x.table === "SI").slice(0, limit)) lines.push(`  Sí: «${p.name}» ${p.yes}/${p.heads.length} · ${p.tableReason}`);
  return lines;
}
