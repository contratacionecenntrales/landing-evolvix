/**
 * Agente de Contacto con Proveedores (policy `evolvix-outreach-2026.12`). Pure: same facts, same plan.
 *
 * Every autopilot cycle, for the Director's product (and today's Top 5), the agent:
 * 1. matches the factories the swarm's radar found on Alibaba and 1688 with the product (shared terms of the English
 *    names; an exact match ranks first, a similar product is asked "can you make ours?");
 * 2. keeps the trustworthy ones (verified or Trade Assurance, years in business, MOQ within reach of the lot, unit cost
 *    near the evaluation's) and ranks them;
 * 3. writes the request for quotation in English with the real specs: lot from the Director, packaged size and weight,
 *    private label and FNSKU, the fixes the competitors' reviews ask for, the US certificates, and the six answers the
 *    Gatekeeper needs (FOB at two quantities, samples, lead time, payment terms, carton, test reports);
 * 4. follows up after `followUpDays` without a reply and closes the thread after the last follow-up;
 * 5. reads the supplier's reply (`parseSupplierReply`): price, MOQ, lead time and sample cost are extracted only when
 *    written with a unit, never guessed.
 * AliExpress listings of the same product are the quick sample route (1-3 units; a person pays).
 *
 * It never pays, orders, signs or accepts terms. Alibaba and AliExpress have no messaging API for buyers: a message goes
 * out only through the channel the CEO connects (a webhook to his mailbox or automation); otherwise it waits, ready,
 * in the outbox. 1688 sells only inside China: its factories are contacted through a sourcing agent.
 */

export const OUTREACH_POLICY = {
  version: "evolvix-outreach-2026.12",
  maxFactoriesPerProduct: 5,
  /** Share of the product's terms the factory listing must contain (similar product). */
  minMatch: 0.4,
  /** From this share on, it is the same product. */
  exactMatch: 0.8,
  minSupplierYears: 2,
  /** A factory with neither verification nor Trade Assurance is not contacted. */
  requireTrust: true,
  /** MOQ up to this multiple of the lot is still contacted (the message asks for a trial order). */
  maxMoqOverLot: 2,
  /** Listed unit cost up to this multiple of the evaluation's unit cost. */
  maxCostOverTarget: 1.15,
  weights: { factory: 0.35, match: 0.25, cost: 0.2, moq: 0.1, trust: 0.1 },
  followUpDays: 3,
  maxFollowUps: 2,
  /** After the last follow-up, a thread without reply closes after this many days. */
  closeAfterDays: 4,
  /** New messages per day across all products (the rest wait for tomorrow). */
  sendsPerDay: 10,
  samples: { maxListings: 3, units: 3 },
  signature: "Purchasing team · Evolvix Global",
  stopwords: [
    "a", "an", "and", "the", "for", "with", "of", "to", "in", "on", "by", "pack", "pcs", "set", "oem", "odm", "wholesale",
    "new", "hot", "sale", "factory", "custom", "logo", "high", "quality", "e2e", "sandbox", "1", "2", "3", "4", "5", "6", "8", "10", "12",
  ] as readonly string[],
} as const;

export type OutreachPolicy = typeof OUTREACH_POLICY;

/** A factory of the radar (structurally `FactoryLead` of @evolvix/intelligence). */
export interface OutreachFactory {
  id: string;
  platform: "ALIBABA" | "1688";
  title: string;
  imageUrl: string | null;
  url: string | null;
  supplier: string;
  supplierYears: number;
  verified: boolean;
  tradeAssurance: boolean;
  rating: number | null;
  moq: number;
  productionDays: number | null;
  customisation: string[];
  unitCostUsd: number;
  /** Factory score of the radar, 0-1. */
  score: number;
}

export interface OutreachListing {
  id: string;
  title: string;
  url: string | null;
  imageUrl: string | null;
  priceUsd: number;
  rating: number | null;
  reviews: number | null;
}

export interface OutreachProduct {
  productId: string;
  /** English name (the candidate's), used to match listings and in the message. */
  name: string;
  /** The niche's top search terms (English, by volume): a listing matches the name or any of them. */
  aliases?: string[];
  displayName: string;
  /** Why the agent works on it: «Director» or «Top 5». */
  source: string;
  lotUnits: number;
  /** The evaluation's unit cost, in USD. */
  targetUnitCostUsd: number;
  dimensionsCm: { length: number; width: number; height: number };
  weightKg: number;
  /** Fixes the competitors' 1-3★ reviews ask for (English). */
  fixes: string[];
  /** US certificates the product needs (titles). */
  certificates: string[];
}

export type ThreadStatus = "READY" | "SENT" | "FOLLOWED_UP" | "REPLIED" | "QUOTED" | "CLOSED";

export interface OutreachThreadFact {
  productId: string;
  factoryId: string;
  status: ThreadStatus;
  /** Last message we sent (null = never sent: it waits in the outbox). */
  lastSentAt: string | null;
  followUps: number;
}

export interface OutreachFacts {
  now: Date;
  products: OutreachProduct[];
  factories: OutreachFactory[];
  aliexpress: OutreachListing[];
  threads: OutreachThreadFact[];
  /** Messages already sent today (local day). */
  sentToday: number;
}

export interface OutreachMessage { subject: string; body: string }

export interface OutreachTarget {
  factoryId: string;
  platform: OutreachFactory["platform"];
  supplier: string;
  title: string;
  url: string | null;
  imageUrl: string | null;
  match: number;
  exact: boolean;
  unitCostUsd: number;
  moq: number;
  moqOk: boolean;
  supplierYears: number;
  verified: boolean;
  tradeAssurance: boolean;
  rating: number | null;
  productionDays: number | null;
  rank: number;
  why: string[];
  /** How the message reaches this factory. */
  channel: "ALIBABA" | "SOURCING_AGENT";
  message: OutreachMessage;
}

export interface OutreachProductPlan {
  productId: string;
  name: string;
  displayName: string;
  source: string;
  aliases: string[];
  lotUnits: number;
  targetUnitCostUsd: number;
  shortlist: OutreachTarget[];
  excluded: Array<{ supplier: string; platform: string; reason: string }>;
  samples: Array<OutreachListing & { match: number; totalUsd: number }>;
  note: string | null;
}

export type OutreachAction =
  | { kind: "SEND"; productId: string; factoryId: string; message: OutreachMessage }
  | { kind: "FOLLOW_UP"; productId: string; factoryId: string; message: OutreachMessage; followUp: number }
  | { kind: "CLOSE"; productId: string; factoryId: string; reason: string };

export interface OutreachPlan {
  version: string;
  at: string;
  products: OutreachProductPlan[];
  actions: OutreachAction[];
  /** New messages over the daily cap: they go out tomorrow. */
  held: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const usd = (n: number) => `US$ ${n.toFixed(2)}`;
const DAY = 86_400_000;

export function terms(text: string, policy: OutreachPolicy = OUTREACH_POLICY): string[] {
  const stop = new Set(policy.stopwords);
  const words = text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !stop.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
  return [...new Set(words)];
}

/** Share of the product's terms that the listing contains (0-1). */
export function matchShare(product: string, listing: string, policy: OutreachPolicy = OUTREACH_POLICY): number {
  const p = terms(product, policy);
  if (!p.length) return 0;
  const l = new Set(terms(listing, policy));
  return r3(p.filter((t) => l.has(t)).length / p.length);
}

function rfq(p: OutreachProduct, f: OutreachFactory, exact: boolean, policy: OutreachPolicy): OutreachMessage {
  const d = p.dimensionsCm;
  const trial = f.moq > p.lotUnits;
  const lines = [
    `Hello ${f.supplier} team,`,
    "",
    `We are Evolvix Global, a private-label brand selling on Amazon US. We found your listing "${f.title}"${f.url ? ` (${f.url})` : ""} and would like a quotation for${exact ? "" : " a product close to it — please tell us if you can make it"}:`,
    "",
    `- Product: ${p.name}${p.aliases?.length ? ` (${p.aliases[0]})` : ""}`,
    `- Quantity: ${p.lotUnits} pcs for the first order${trial ? ` (your MOQ is ${f.moq} pcs: can you accept ${p.lotUnits} pcs as a trial order?)` : ""}, then repeat orders`,
    `- Packaged size per unit: ${d.length} × ${d.width} × ${d.height} cm, ${p.weightKg} kg`,
    "- Private label: our logo on the product and the retail box, FNSKU barcode label, \"Made in China\" marking",
    ...(p.fixes.length ? [`- Improvements we need: ${p.fixes.join("; ")}`] : []),
    ...(p.certificates.length ? [`- Required for the US market: ${p.certificates.join("; ")}`] : []),
    "",
    "Please quote:",
    `1. FOB price per unit at ${p.lotUnits} pcs and at ${p.lotUnits * 2} pcs`,
    `2. Sample cost and lead time (${policy.samples.units} pcs, with our logo if possible)`,
    "3. Production lead time after deposit",
    "4. Payment terms (we prefer 30% deposit / 70% before shipment via Trade Assurance)",
    "5. Carton size, units per carton and gross weight per carton",
    "6. Copies of the test reports you already have for this product",
    "",
    `We are comparing offers around ${usd(p.targetUnitCostUsd)} per unit FOB.`,
    "",
    "Best regards,",
    policy.signature,
  ];
  return { subject: `RFQ: ${p.name} · ${p.lotUnits} pcs · private label for Amazon US`, body: lines.join("\n") };
}

function followUp(p: OutreachProduct, f: { supplier: string }, n: number, policy: OutreachPolicy): OutreachMessage {
  return {
    subject: `Re: RFQ: ${p.name} · ${p.lotUnits} pcs`,
    body: [
      `Hello ${f.supplier} team,`,
      "",
      n === 1
        ? `Following up on our request for ${p.lotUnits} pcs of ${p.name}. Could you send the FOB price, MOQ, production lead time and sample cost?`
        : `This is our last follow-up on ${p.name} (${p.lotUnits} pcs). If you cannot quote this product, a short reply is enough and we will close the request.`,
      "",
      "Best regards,",
      policy.signature,
    ].join("\n"),
  };
}

export function planOutreach(facts: OutreachFacts, policy: OutreachPolicy = OUTREACH_POLICY): OutreachPlan {
  const threads = new Map(facts.threads.map((t) => [`${t.productId}:${t.factoryId}`, t]));
  const nowMs = facts.now.getTime();
  const actions: OutreachAction[] = [];
  let budget = Math.max(0, policy.sendsPerDay - facts.sentToday);
  let held = 0;
  const w = policy.weights;
  const products: OutreachProductPlan[] = facts.products.map((p) => {
    const excluded: OutreachProductPlan["excluded"] = [];
    const ranked: OutreachTarget[] = [];
    const best = (title: string) => Math.max(matchShare(p.name, title, policy), ...(p.aliases ?? []).map((a) => matchShare(a, title, policy)));
    for (const f of facts.factories) {
      const match = best(f.title);
      if (match < policy.minMatch) continue;
      const reasons: string[] = [];
      if (policy.requireTrust && !f.verified && !f.tradeAssurance) reasons.push("sin verificación ni Trade Assurance");
      if (f.supplierYears < policy.minSupplierYears) reasons.push(`${f.supplierYears} años en la plataforma (< ${policy.minSupplierYears})`);
      if (f.moq > p.lotUnits * policy.maxMoqOverLot) reasons.push(`MOQ ${f.moq} > ${policy.maxMoqOverLot}× el lote (${p.lotUnits})`);
      if (p.targetUnitCostUsd > 0 && f.unitCostUsd > p.targetUnitCostUsd * policy.maxCostOverTarget)
        reasons.push(`${usd(f.unitCostUsd)} por unidad, más de un ${Math.round((policy.maxCostOverTarget - 1) * 100)} % sobre la evaluación (${usd(p.targetUnitCostUsd)})`);
      if (reasons.length) { excluded.push({ supplier: f.supplier, platform: f.platform, reason: reasons.join(" · ") }); continue; }
      const exact = match >= policy.exactMatch;
      const cost = p.targetUnitCostUsd > 0 && f.unitCostUsd > 0 ? Math.min(1, p.targetUnitCostUsd / f.unitCostUsd) : 0.5;
      const moqOk = f.moq <= p.lotUnits;
      const trust = (f.verified ? 0.5 : 0) + (f.tradeAssurance ? 0.5 : 0);
      const rank = r3(w.factory * f.score + w.match * match + w.cost * cost + w.moq * (moqOk ? 1 : p.lotUnits / f.moq) + w.trust * trust);
      const why = [
        exact ? "mismo producto" : `producto parecido (${Math.round(match * 100)} % de los términos): se pregunta si fabrican el nuestro`,
        `${usd(f.unitCostUsd)} por unidad frente a ${usd(p.targetUnitCostUsd)} de la evaluación`,
        moqOk ? `MOQ ${f.moq} ≤ lote ${p.lotUnits}` : `MOQ ${f.moq} > lote ${p.lotUnits}: se pide pedido de prueba`,
        `${f.supplierYears} años${f.verified ? " · verificado" : ""}${f.tradeAssurance ? " · Trade Assurance" : ""}`,
        ...(f.customisation.length ? [f.customisation.join(" / ")] : []),
      ];
      ranked.push({
        factoryId: f.id, platform: f.platform, supplier: f.supplier, title: f.title, url: f.url, imageUrl: f.imageUrl, match, exact,
        unitCostUsd: f.unitCostUsd, moq: f.moq, moqOk, supplierYears: f.supplierYears, verified: f.verified, tradeAssurance: f.tradeAssurance,
        rating: f.rating, productionDays: f.productionDays, rank, why,
        channel: f.platform === "1688" ? "SOURCING_AGENT" : "ALIBABA", message: rfq(p, f, exact, policy),
      });
    }
    ranked.sort((a, b) => b.rank - a.rank || a.unitCostUsd - b.unitCostUsd || a.factoryId.localeCompare(b.factoryId));
    const shortlist = ranked.slice(0, policy.maxFactoriesPerProduct);
    for (const t of ranked.slice(policy.maxFactoriesPerProduct)) excluded.push({ supplier: t.supplier, platform: t.platform, reason: `fuera de las ${policy.maxFactoriesPerProduct} mejores` });

    for (const t of shortlist) {
      const th = threads.get(`${p.productId}:${t.factoryId}`);
      if (!th) {
        if (budget > 0) { actions.push({ kind: "SEND", productId: p.productId, factoryId: t.factoryId, message: t.message }); budget -= 1; }
        else held += 1;
        continue;
      }
      if (th.status === "READY") {
        if (budget > 0) { actions.push({ kind: "SEND", productId: p.productId, factoryId: t.factoryId, message: t.message }); budget -= 1; }
        else held += 1;
      }
    }
    const samples = facts.aliexpress
      .map((l) => ({ ...l, match: best(l.title), totalUsd: r2(l.priceUsd * policy.samples.units) }))
      .filter((l) => l.match >= policy.minMatch)
      .sort((a, b) => b.match - a.match || (b.reviews ?? 0) - (a.reviews ?? 0) || a.id.localeCompare(b.id))
      .slice(0, policy.samples.maxListings);
    const note = shortlist.length ? null
      : excluded.length ? `Ninguna fábrica del radar pasa los filtros (${excluded.length} descartada(s)).`
      : "El radar aún no ha encontrado fábricas de este producto: el Director encarga una misión sobre su mercado.";
    return { productId: p.productId, name: p.name, displayName: p.displayName, source: p.source, aliases: p.aliases ?? [], lotUnits: p.lotUnits, targetUnitCostUsd: r2(p.targetUnitCostUsd), shortlist, excluded, samples, note };
  });

  // follow-ups and closing, for every thread that was sent (also of products no longer on the list)
  const byProduct = new Map(facts.products.map((p) => [p.productId, p]));
  const supplierOf = new Map(facts.factories.map((f) => [f.id, f.supplier]));
  for (const th of [...facts.threads].sort((a, b) => `${a.productId}:${a.factoryId}`.localeCompare(`${b.productId}:${b.factoryId}`))) {
    if ((th.status !== "SENT" && th.status !== "FOLLOWED_UP") || !th.lastSentAt) continue;
    const days = (nowMs - new Date(th.lastSentAt).getTime()) / DAY;
    const p = byProduct.get(th.productId);
    if (th.followUps < policy.maxFollowUps && days >= policy.followUpDays && p) {
      const n = th.followUps + 1;
      actions.push({ kind: "FOLLOW_UP", productId: th.productId, factoryId: th.factoryId, followUp: n, message: followUp(p, { supplier: supplierOf.get(th.factoryId) ?? "supplier" }, n, policy) });
    } else if (th.followUps >= policy.maxFollowUps && days >= policy.closeAfterDays) {
      actions.push({ kind: "CLOSE", productId: th.productId, factoryId: th.factoryId, reason: `Sin respuesta tras ${th.followUps} recordatorio(s).` });
    }
  }
  return { version: policy.version, at: facts.now.toISOString(), products, actions, held };
}

export interface SupplierQuoteRead {
  unitPriceUsd: number | null;
  moq: number | null;
  leadDays: number | null;
  samplePriceUsd: number | null;
  /** What was read and where (the sentence), for the audit. */
  evidence: string[];
}

const num = (s: string) => Number(s.replace(/,(?=\d{3}\b)/g, "").replace(",", "."));

/** Reads a supplier's reply. A figure counts only when it comes with its unit (US$/USD/$, pcs, days); nothing is guessed. */
export function parseSupplierReply(text: string): SupplierQuoteRead {
  const out: SupplierQuoteRead = { unitPriceUsd: null, moq: null, leadDays: null, samplePriceUsd: null, evidence: [] };
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const money = /(?:US\$|USD|\$)\s?(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s?(?:USD|US\$|dollars?)/i;
  for (const s of sentences) {
    const m = money.exec(s);
    const value = m ? num(m[1] ?? m[2]!) : null;
    if (value !== null && /sample/i.test(s)) { if (out.samplePriceUsd === null) { out.samplePriceUsd = value; out.evidence.push(`muestra: «${s.slice(0, 120)}»`); } }
    else if (value !== null && /(price|fob|per (unit|piece|pc)|\/\s?(pc|pcs|unit|piece))/i.test(s) && out.unitPriceUsd === null) { out.unitPriceUsd = value; out.evidence.push(`precio: «${s.slice(0, 120)}»`); }
    const moq = /(?:moq|minimum order(?: quantity)?)\D{0,15}(\d[\d,]*)\s*(?:pcs|pieces|units|sets)?/i.exec(s);
    if (moq && out.moq === null) { out.moq = num(moq[1]!); out.evidence.push(`MOQ: «${s.slice(0, 120)}»`); }
    const lead = /(\d+)\s*(?:-|to|~)?\s*(\d+)?\s*(?:working |business )?days/i.exec(s);
    if (lead && /(lead|production|deliver|ready|ship)/i.test(s) && !/sample/i.test(s) && out.leadDays === null) {
      out.leadDays = Number(lead[2] ?? lead[1]);
      out.evidence.push(`plazo: «${s.slice(0, 120)}»`);
    }
  }
  return out;
}
