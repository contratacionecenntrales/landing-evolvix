/**
 * F12 · Comprobación de arranque (go-live check). With the keys in place, each source is called for real with a
 * small read-only sample and what comes back is checked against what the system expects: field names, shapes and
 * plausible values. A credential check (F10, probes.ts) proves the keys work; this proves the DATA can be trusted
 * before it reaches the Gatekeeper. The assessors are pure; `runReadiness` drives the connectors through ports.
 *
 * In SANDBOX the same checks run on the recorded responses: they prove the check itself, never a real account
 * (`production` is true only for LIVE + READY).
 */
import { MARKETPLACE_PROFILES, type MarketplaceId } from "@evolvix/gatekeeper";
import {
  AMAZON_MARKETPLACES, SP_ADVERTISED_PRODUCT_COLUMNS,
  type AdsProfile, type AdvertisedProductRow, type AmazonMarketView, type MarketplaceGateway, type RawSample,
  type SpApiRegion, type TikTokSkuTransaction, type WalmartSearchItem,
} from "@evolvix/marketplaces";
import { CONNECTIONS, type ConnectionKey } from "./connections.js";

/** Versioned thresholds and samples of the go-live check. Configuration, not logic. */
export const READINESS_POLICY = {
  version: "evolvix-readiness-2026.12",
  /** Share of sampled records that must carry a field (critical: the economics break without it). */
  minCoverage: { critical: 0.95, important: 0.6 },
  /** Helium 10: above this share of rejected rows an export is suspect (renamed columns, other locale). */
  maxRejectedRows: 0.1,
  /** TikTok settlements read for the sample. */
  tiktokDays: 30,
  /** Scraper runs of the check ask for few items (they cost provider credits). */
  scraperMaxItems: 10,
  /** Keyword when the pipeline has no real mission yet (it also has SANDBOX recordings). */
  sampleKeyword: "pet accessories",
  /** Plausible effective referral rate on Amazon; outside → the fee mapping is suspect. */
  amazonReferralRange: [0.03, 0.45] as const,
  /** Gap from the reference referral (15 %) shown as information: another category, not an error. */
  referralGapInfo: 0.03,
} as const;
export type ReadinessPolicy = typeof READINESS_POLICY;

export type ReadinessStatus = "READY" | "MISMATCH" | "INCONCLUSIVE" | "FAILED" | "NOT_CONFIGURED" | "NOT_APPLICABLE";

/** ok: true = as expected · false = differs (blocks production) · null = information. */
export interface ReadinessFinding { aspect: string; ok: boolean | null; expected: string; observed: string; fix?: string }

export interface ReadinessResult {
  key: ConnectionKey;
  status: ReadinessStatus;
  mode: "LIVE" | "SANDBOX";
  /** LIVE + READY: the source's data can go to production. */
  production: boolean;
  summary: string;
  /** What was sampled (ASIN, keyword, days…). */
  sample: string | null;
  findings: ReadinessFinding[];
  /** Field names the source really returned (names only, never values): what Etapa 2 adjusts the mapping with. */
  observedFields: string[];
  calls: number;
  latencyMs: number | null;
}

export type Assessment = Pick<ReadinessResult, "status" | "summary" | "findings" | "observedFields">;

// ─── generic field coverage ─────────────────────────────────────────────────────────────────────────────────

type Obj = Record<string, unknown>;
export interface ExpectedField { path: string; label: string; level: "critical" | "important"; numeric?: boolean }

const at = (o: unknown, path: string): unknown => path.split(".").reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Obj)[k] : undefined), o);
const filled = (v: unknown, numeric?: boolean): boolean => {
  if (v === undefined || v === null) return false;
  if (numeric) return typeof v === "number" ? Number.isFinite(v) : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v));
  if (typeof v === "string") return v.trim() !== "";
  if (Array.isArray(v)) return v.length > 0;
  return true;
};
const pct = (x: number) => `${Math.round(x * 100)} %`;

/** Every key (dot paths, one level of nesting) seen in the records: names only. */
export function fieldNames(records: unknown[]): string[] {
  const out = new Set<string>();
  for (const r of records) {
    if (!r || typeof r !== "object") continue;
    for (const [k, v] of Object.entries(r as Obj)) {
      out.add(k);
      if (v && typeof v === "object" && !Array.isArray(v)) for (const k2 of Object.keys(v as Obj)) out.add(`${k}.${k2}`);
    }
  }
  return [...out].sort();
}

export function coverageFindings(records: unknown[], fields: ExpectedField[], policy: ReadinessPolicy = READINESS_POLICY, fix?: string): ReadinessFinding[] {
  const n = records.length;
  return fields.map((f) => {
    const count = records.filter((r) => filled(at(r, f.path), f.numeric)).length;
    const cov = n ? count / n : 0;
    const min = policy.minCoverage[f.level];
    const ok = cov >= min;
    return {
      aspect: `«${f.label}» (${f.path})`, ok, expected: `${f.numeric ? "número " : ""}en ≥ ${pct(min)} de los registros`,
      observed: `${count}/${n} (${pct(cov)})`, ...(ok ? {} : { fix: fix ?? `El campo llega con otro nombre o vacío: ajusta el mapeo de ${f.path}.` }),
    };
  });
}

function verdict(findings: ReadinessFinding[], ready: string, observedFields: string[] = []): Assessment {
  const bad = findings.filter((f) => f.ok === false);
  return bad.length
    ? { status: "MISMATCH", summary: `${bad.length} diferencia(s) con el formato esperado: ${bad.map((f) => f.aspect).join(", ")}.`, findings, observedFields }
    : { status: "READY", summary: ready, findings, observedFields };
}
const inconclusive = (summary: string, findings: ReadinessFinding[] = [], observedFields: string[] = []): Assessment => ({ status: "INCONCLUSIVE", summary, findings, observedFields });

// ─── assessors (pure) ───────────────────────────────────────────────────────────────────────────────────────

/** Amazon SP-API: catalog, offers and the fee estimate of one ASIN in one marketplace. */
export function assessAmazonView(v: AmazonMarketView, policy: ReadinessPolicy = READINESS_POLICY): Assessment {
  if (v.presence === "NOT_LISTED") return inconclusive(`El ASIN ${v.asin} no se vende en ${v.marketplace}: elige uno que esté a la venta allí (EVOLVIX_READINESS_ASIN o un listing del pipeline).`);
  if (v.presence === "ERROR" && !v.observation) return { status: "FAILED", summary: v.errors.map((e) => `${e.step}: ${e.message}`).join(" · ") || "error del catálogo", findings: [], observedFields: [] };
  const o = v.observation;
  const findings: ReadinessFinding[] = [
    { aspect: "Catálogo: título", ok: Boolean(o?.title), expected: "título del producto", observed: o?.title ? "presente" : "vacío", fix: "Catalog Items 2022-04-01 summaries.itemName: revisa amazon/map.ts" },
    { aspect: "Catálogo: BSR", ok: o?.bsr !== undefined ? true : null, expected: "rango de ventas (salesRanks)", observed: o?.bsr !== undefined ? `#${o.bsr}` : "sin BSR (producto nuevo o sin ventas)" },
    { aspect: "Catálogo: imágenes", ok: o?.images?.length ? true : null, expected: "imagen MAIN", observed: `${o?.images?.length ?? 0} imagen(es)` },
    { aspect: "Ofertas: precio", ok: o?.price !== undefined || o?.lowestPrice !== undefined ? true : null, expected: "Buy Box u oferta más barata", observed: o?.price !== undefined ? `Buy Box ${o.price} ${o.currency}` : o?.lowestPrice !== undefined ? `oferta más barata ${o.lowestPrice}` : "sin ofertas nuevas" },
  ];
  for (const e of v.errors) findings.push({ aspect: `Paso ${e.step}`, ok: false, expected: "sin errores", observed: e.message });
  const f = v.fees;
  if (!f) {
    if (v.feePrice === null) findings.push({ aspect: "Tarifas", ok: null, expected: "estimación de SP-API", observed: "sin precio de mercado al que estimarlas" });
    else findings.push({ aspect: "Tarifas", ok: false, expected: "estimación de SP-API", observed: "no se obtuvieron", fix: "Product Fees v0: revisa el rol de precios de la app" });
  } else {
    const [lo, hi] = policy.amazonReferralRange;
    findings.push({ aspect: "Tarifas: origen", ok: f.source === "SP_API_FEES_ESTIMATE" && !f.estimated, expected: "SP-API getMyFeesEstimate (real)", observed: f.sourceLabel });
    findings.push({ aspect: "Tarifas: comisión", ok: f.referralRate >= lo && f.referralRate <= hi, expected: `${pct(lo)}–${pct(hi)} del precio`, observed: pct(f.referralRate),
      fix: "La comisión no es plausible: el tipo de tarifa ReferralFee llega con otro nombre (amazon/map.ts)." });
    findings.push({ aspect: "Tarifas: logística FBA", ok: f.fulfillmentFee !== null && f.fulfillmentFee > 0, expected: "> 0 por unidad", observed: f.fulfillmentFee === null ? "sin tarifa FBA" : `${f.fulfillmentFee} ${f.currency}`,
      fix: "Sin FBAFees: el tipo de tarifa llega con otro nombre o el ASIN no es FBA." });
    const ref = MARKETPLACE_PROFILES[v.marketplace].defaultReferralRate;
    if (ref !== undefined && Math.abs(f.referralRate - ref) > policy.referralGapInfo) {
      findings.push({ aspect: "Comisión frente a la referencia", ok: null, expected: `${pct(ref)} (tabla de referencia)`, observed: pct(f.referralRate),
        fix: "Información: la categoría real tiene otra comisión; la tarifa real prevalece en las evaluaciones." });
    }
  }
  return verdict(findings, `Catálogo, ofertas y tarifas de ${v.asin} en ${v.marketplace} con el formato esperado.`, fieldNames(o ? [o] : []));
}

const TIKTOK_FEE_FIELDS = ["referral_fee_amount", "transaction_fee_amount", "affiliate_commission_amount", "fbt_fulfillment_fee_amount"];

/** TikTok Finance 202309: the settled SKU lines carry the revenue and fee field names tiktok/map.ts reads. */
export function assessTikTokSettlements(d: { orders: number; lines: TikTokSkuTransaction[]; truncated: boolean }, policy: ReadinessPolicy = READINESS_POLICY): Assessment {
  const names = fieldNames(d.lines);
  if (!d.lines.length) return inconclusive(`Sin pedidos liquidados en los últimos ${policy.tiktokDays} días: los nombres de campo de Finance se verifican con la primera liquidación.`, [], names);
  const findings = coverageFindings(d.lines, [
    { path: "product_id", label: "producto", level: "critical" },
    { path: "revenue_amount", label: "ingreso", level: "critical", numeric: true },
    { path: "referral_fee_amount", label: "comisión", level: "critical", numeric: true },
    { path: "quantity", label: "unidades", level: "important", numeric: true },
    { path: "transaction_fee_amount", label: "tarifa de transacción", level: "important", numeric: true },
  ], policy, "Finance 202309 nombra distinto el campo: corrige tiktok/map.ts (y el tipo TikTokSkuTransaction).");
  for (const f of ["affiliate_commission_amount", "fbt_fulfillment_fee_amount"]) {
    const n = d.lines.filter((l) => filled(at(l, f), true)).length;
    findings.push({ aspect: f, ok: null, expected: "solo en pedidos con afiliado / FBT", observed: `${n}/${d.lines.length} líneas` });
  }
  const unknownFees = names.filter((k) => /fee|commission/i.test(k) && !TIKTOK_FEE_FIELDS.includes(k));
  if (unknownFees.length) findings.push({ aspect: "Tarifas sin mapear", ok: false, expected: `solo ${TIKTOK_FEE_FIELDS.join(", ")}`, observed: unknownFees.join(", "),
    fix: "TikTok liquida tarifas que el sistema no suma: añádelas en tiktok/map.ts o el margen real quedará optimista." });
  if (d.truncated) findings.push({ aspect: "Muestra", ok: null, expected: "todas las liquidaciones del periodo", observed: "truncada por los topes de la política" });
  return verdict(findings, `${d.lines.length} línea(s) de ${d.orders} pedido(s) liquidado(s) con los campos que lee el sistema.`, names);
}

/** Walmart search: item id, price and title as walmart/map.ts reads them. */
export function assessWalmartItems(items: WalmartSearchItem[], policy: ReadinessPolicy = READINESS_POLICY): Assessment {
  const names = fieldNames(items);
  if (!items.length) return inconclusive("La búsqueda no devolvió artículos: prueba con el nombre de un producto que se venda en Walmart.", [], names);
  return verdict(coverageFindings(items, [
    { path: "itemId", label: "id del artículo", level: "critical" },
    { path: "price.amount", label: "precio", level: "critical", numeric: true },
    { path: "title", label: "título", level: "important" },
    { path: "reviewsCount", label: "reseñas", level: "important", numeric: true },
  ], policy, "La búsqueda de Walmart nombra distinto el campo: corrige walmart/map.ts."), `${items.length} artículo(s) con id, precio y título.`, names);
}

/** Amazon Ads: a seller profile in every marketplace with followed launches, and the report columns we read. */
export function assessAds(d: { profiles: AdsProfile[]; rows: AdvertisedProductRow[] | null }, note: string | null, needMarketplaces: string[]): Assessment {
  const sellers = d.profiles.filter((p) => p.accountInfo?.type === "seller");
  const findings: ReadinessFinding[] = [
    { aspect: "Perfiles de vendedor", ok: sellers.length > 0, expected: "al menos uno", observed: `${sellers.length} (${sellers.map((p) => p.countryCode).join(", ") || "ninguno"})`,
      fix: "Autoriza la app con la cuenta de anunciante del vendedor (no una de agencia o vendor)." },
    { aspect: "Zona horaria del perfil", ok: sellers.every((p) => Boolean(p.timezone)), expected: "IANA (los días del informe se cuentan en ella)", observed: sellers.map((p) => p.timezone || "—").join(", ") || "—" },
  ];
  for (const mp of needMarketplaces) {
    const has = sellers.some((p) => p.accountInfo.marketplaceStringId === mp);
    findings.push({ aspect: `Perfil en ${mp}`, ok: has, expected: "perfil de vendedor (hay lanzamientos en seguimiento)", observed: has ? "presente" : "no existe",
      ...(has ? {} : { fix: "Sin perfil no hay TACoS automático en ese marketplace: crea campañas allí o sigue con el TACoS manual." }) });
  }
  const names = fieldNames(d.rows ?? []);
  if (findings.some((f) => f.ok === false)) return verdict(findings, "", names);
  if (d.rows === null) return inconclusive(note ?? "Informe sin leer.", findings, names);
  if (!d.rows.length) return inconclusive("Sin gasto en Sponsored Products el día comprobado: las columnas se verifican con el primer día con anuncios.", findings, names);
  findings.push(...coverageFindings(d.rows, SP_ADVERTISED_PRODUCT_COLUMNS.map((c) => ({ path: c, label: c, level: "critical" as const, numeric: !["date", "advertisedAsin"].includes(c) })), READINESS_POLICY,
    "La columna del informe v3 llega con otro nombre: corrige amazon/ads.ts (SP_ADVERTISED_PRODUCT_COLUMNS)."));
  return verdict(findings, `${d.rows.length} fila(s) del informe Sponsored Products con todas las columnas que lee el sistema.`, names);
}

/** One scraper run of the check, as the composition root reports it (contract failures carry the field coverage). */
export interface ScraperRun {
  source: string;
  configured: boolean;
  items: number;
  error: string | null;
  /** Present when the batch failed its data contract. */
  contract: { fields: Array<{ label: string; level: string; coverage: number; min: number; ok: boolean }> } | null;
  observedFields: string[];
}

export function assessScrapers(runs: ScraperRun[]): Assessment {
  const used = runs.filter((r) => r.configured);
  if (!used.length) return { status: "NOT_CONFIGURED", summary: runs.map((r) => r.error).filter(Boolean).join(" · ") || "Ningún actor o dataset configurado.", findings: [], observedFields: [] };
  const findings: ReadinessFinding[] = [];
  for (const r of used) {
    if (r.contract) {
      for (const f of r.contract.fields.filter((x) => !x.ok)) {
        findings.push({ aspect: `${r.source}: «${f.label}»`, ok: false, expected: `≥ ${pct(f.min)} de los items`, observed: pct(f.coverage),
          fix: "El actor nombra distinto el campo: añade el alias en connectors/normalize.ts y en connectors/contracts.ts." });
      }
    } else if (r.error) {
      findings.push({ aspect: r.source, ok: false, expected: "respuesta del proveedor", observed: r.error });
    } else if (!r.items) {
      findings.push({ aspect: r.source, ok: null, expected: "items de muestra", observed: "0 resultados para la palabra clave" });
    } else {
      findings.push({ aspect: r.source, ok: true, expected: "contrato de datos cumplido", observed: `${r.items} item(s)` });
    }
  }
  const names = [...new Set(used.flatMap((r) => r.observedFields))].sort();
  if (findings.every((f) => f.ok === null)) return inconclusive("Sin resultados para la palabra clave: no se pudo verificar el formato.", findings, names);
  const errors = used.filter((r) => r.error && !r.contract);
  if (errors.length === used.length) return { status: "FAILED", summary: errors.map((r) => `${r.source}: ${r.error}`).join(" · "), findings, observedFields: names };
  return verdict(findings, `${used.filter((r) => r.items).map((r) => `${r.source} (${r.items})`).join(", ")}: contratos de datos cumplidos.`, names);
}

/** Helium 10 (manual): the active exports of real niches parse with few rejected rows, and Xray is there. */
export interface Helium10Import { source: string; niche: string; rowsTotal: number; rowsOk: number; rowsRejected: number }

export function assessHelium10(imports: Helium10Import[], policy: ReadinessPolicy = READINESS_POLICY): Assessment {
  if (!imports.length) return { status: "NOT_CONFIGURED", summary: "Sin exports de un nicho real: sube Xray (y Cerebro/Magnet) en «Nichos e importaciones».", findings: [], observedFields: [] };
  const findings: ReadinessFinding[] = imports.map((i) => {
    const rej = i.rowsTotal ? i.rowsRejected / i.rowsTotal : 0;
    const ok = rej <= policy.maxRejectedRows;
    return { aspect: `${i.source} · ${i.niche}`, ok, expected: `≤ ${pct(policy.maxRejectedRows)} de filas rechazadas`, observed: `${i.rowsRejected}/${i.rowsTotal} rechazadas (${pct(rej)})`,
      ...(ok ? {} : { fix: "Muchas filas rechazadas: Helium 10 cambió una columna o el export usa otro formato regional. Revisa los motivos en el nicho y añade el alias en helium10/reports.ts." }) };
  });
  const sources = new Set(imports.map((i) => i.source));
  findings.push({ aspect: "Informe Xray", ok: sources.has("HELIUM10_XRAY"), expected: "al menos un Xray activo (el Gatekeeper lo exige)", observed: sources.has("HELIUM10_XRAY") ? "presente" : "falta" });
  return verdict(findings, `${imports.length} export(s) de nichos reales leídos con pocas filas rechazadas.`);
}

// ─── runner ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface ReadinessSamples {
  /** ASIN to check per Amazon marketplace (env override, else a pipeline listing). */
  amazon: Partial<Record<MarketplaceId, string>>;
  walmartQuery: string | null;
  keyword: string;
  /** Amazon marketplace ids with followed launches (each needs an Ads profile). */
  adsMarketplaces: string[];
}

export interface ReadinessDeps {
  mode: "LIVE" | "SANDBOX";
  /** SANDBOX over an anonymised capture of a real account (F12·E2) instead of the versioned recordings. */
  replayOfCapture?: string;
  gateway: MarketplaceGateway;
  samples: ReadinessSamples;
  clock: () => Date;
  now: () => number;
  /** Scraper sources of the swarm (Apify actors, Meta Graph, Bright Data), small batches. */
  scrapers?: (key: "APIFY" | "META_ADS" | "BRIGHTDATA", keyword: string) => Promise<ScraperRun[]>;
  helium10?: () => Promise<Helium10Import[]>;
  policy?: ReadinessPolicy;
}

/** Sources whose data shape is checked; the rest only need their credential check (F10). */
export const READINESS_KEYS: ConnectionKey[] = ["HELIUM10", "AMAZON_NA", "AMAZON_EU", "APIFY", "META_ADS", "BRIGHTDATA", "TIKTOK_SHOP", "AMAZON_ADS", "WALMART"];

const EU_MARKETPLACES: MarketplaceId[] = ["AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES"];

function sampleOf<T>(s: RawSample<T>): { assess: (f: (d: T) => Assessment) => Assessment } {
  return {
    assess: (f) => {
      if (!s.configured) return { status: "NOT_CONFIGURED", summary: s.note ?? "Sin credenciales.", findings: [], observedFields: [] };
      if (s.error) return { status: "FAILED", summary: s.error, findings: [], observedFields: [] };
      if (s.data === null) return inconclusive(s.note ?? "Sin datos.");
      return f(s.data);
    },
  };
}

export async function runReadiness(key: ConnectionKey, deps: ReadinessDeps): Promise<ReadinessResult> {
  const policy = deps.policy ?? READINESS_POLICY;
  const def = CONNECTIONS.find((c) => c.key === key);
  if (!def) throw new Error(`Conexión desconocida: ${key}`);
  const t0 = deps.now();
  let calls = 0;
  let sample: string | null = null;
  let a: Assessment;
  const day = (d: Date) => d.toISOString().slice(0, 10);

  if (!READINESS_KEYS.includes(key)) {
    a = { status: "NOT_APPLICABLE", summary: "Sin formato de datos que verificar: basta la prueba de conexión.", findings: [], observedFields: [] };
  } else if (key === "HELIUM10") {
    a = assessHelium10(deps.helium10 ? await deps.helium10() : [], policy);
    sample = "exports activos de nichos reales";
  } else if (key === "AMAZON_NA" || key === "AMAZON_EU") {
    const mps = key === "AMAZON_NA" ? (["AMAZON_US"] as MarketplaceId[]) : EU_MARKETPLACES;
    const mp = mps.find((m) => deps.samples.amazon[m]);
    if (!mp) {
      a = inconclusive(`Sin ASIN de muestra para ${key === "AMAZON_NA" ? "Amazon US" : "Amazon UE"}: define EVOLVIX_READINESS_ASIN o vincula un ASIN a un producto del pipeline.`);
    } else {
      const asin = deps.samples.amazon[mp]!;
      sample = `${asin} en ${mp}`;
      const v = await deps.gateway.amazonMarketView(asin, mp);
      calls = v.calls;
      a = v.mode === "UNCONFIGURED" ? { status: "NOT_CONFIGURED", summary: v.errors[0]?.message ?? "Sin credenciales.", findings: [], observedFields: [] } : assessAmazonView(v, policy);
    }
  } else if (key === "TIKTOK_SHOP") {
    sample = `liquidaciones de los últimos ${policy.tiktokDays} días`;
    const s = await deps.gateway.tiktokSettlementSample(policy.tiktokDays);
    calls = s.calls;
    a = sampleOf(s).assess((d) => assessTikTokSettlements(d, policy));
  } else if (key === "WALMART") {
    const q = deps.samples.walmartQuery ?? deps.samples.keyword;
    sample = `búsqueda «${q}»`;
    const s = await deps.gateway.walmartSample(q);
    calls = s.calls;
    a = sampleOf(s).assess((d) => assessWalmartItems(d, policy));
  } else if (key === "AMAZON_ADS") {
    // yesterday: the latest complete day (UTC is enough to pick it; the report counts it in the profile's zone)
    const yesterday = day(new Date(deps.clock().getTime() - 86_400_000));
    const needed = deps.samples.adsMarketplaces;
    const regions = (["NA", "EU"] as SpApiRegion[]);
    const parts: Array<Assessment & { needed: boolean }> = [];
    for (const region of regions) {
      const need = needed.filter((id) => Object.values(AMAZON_MARKETPLACES).some((m) => m?.id === id && m.region === region));
      const s = await deps.gateway.adsSample(region, yesterday);
      calls += s.calls;
      if (!s.configured && !need.length) continue;
      parts.push({ ...sampleOf(s).assess((d) => assessAds(d, s.note, need)), needed: need.length > 0 });
    }
    // regions with followed launches decide; a region without them only counts when no region has any
    // (without followed launches, one region with ad spend proves the report format; an idle region does not block it)
    const deciding = parts.some((p) => p.needed) ? parts.filter((p) => p.needed)
      : parts.some((p) => p.status === "READY") ? parts.filter((p) => p.status !== "INCONCLUSIVE") : parts;
    sample = `perfiles + informe Sponsored Products del ${yesterday}`;
    a = deciding.length ? merge(deciding) : { status: "NOT_CONFIGURED", summary: "Sin claves de Amazon Ads en ninguna región.", findings: [], observedFields: [] };
  } else {
    sample = `palabra clave «${deps.samples.keyword}»${deps.mode === "LIVE" ? ` (≤ ${policy.scraperMaxItems} items por fuente)` : ""}`;
    a = deps.scrapers ? assessScrapers(await deps.scrapers(key as "APIFY" | "META_ADS" | "BRIGHTDATA", deps.samples.keyword)) : { status: "NOT_CONFIGURED", summary: "Scrapers no disponibles en este proceso.", findings: [], observedFields: [] };
  }

  const summary = deps.mode === "SANDBOX" && !["NOT_APPLICABLE", "NOT_CONFIGURED"].includes(a.status) && key !== "HELIUM10"
    ? deps.replayOfCapture ? `Captura anonimizada ${deps.replayOfCapture} (no es una llamada en vivo): ${a.summary}` : `SANDBOX (grabaciones, no tu cuenta): ${a.summary}`
    : a.summary;
  return {
    key, status: a.status, mode: deps.mode, production: deps.mode === "LIVE" && a.status === "READY", summary, sample, findings: a.findings,
    observedFields: a.observedFields, calls, latencyMs: a.status === "NOT_APPLICABLE" ? null : Math.round(deps.now() - t0),
  };
}

/** Several regions of one source: the worst status wins (FAILED > MISMATCH > INCONCLUSIVE > NOT_CONFIGURED > READY). */
function merge(parts: Assessment[]): Assessment {
  const rank: ReadinessStatus[] = ["FAILED", "MISMATCH", "INCONCLUSIVE", "NOT_CONFIGURED", "READY", "NOT_APPLICABLE"];
  const worst = parts.map((p) => p.status).sort((x, y) => rank.indexOf(x) - rank.indexOf(y))[0]!;
  return {
    status: worst, summary: parts.map((p) => p.summary).join(" · "),
    findings: parts.flatMap((p) => p.findings), observedFields: [...new Set(parts.flatMap((p) => p.observedFields))].sort(),
  };
}

/** Production readiness of the whole system: which sources are verified LIVE, which differ, which are pending. */
export function readinessOverview(results: ReadinessResult[]) {
  const checkable = READINESS_KEYS;
  const last = new Map(results.map((r) => [r.key, r]));
  const rows = checkable.map((k) => ({ key: k, result: last.get(k) ?? null }));
  return {
    verified: rows.filter((r) => r.result?.production).length,
    total: checkable.length,
    mismatches: rows.filter((r) => r.result?.status === "MISMATCH").map((r) => r.key),
    rows,
  };
}
