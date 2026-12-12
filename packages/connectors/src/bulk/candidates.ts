import { candidateSchema, MARKETPLACES, type CandidateInput, type Competitor, type MarketEconomicsInput, type MarketplaceId, type ProductAttributes } from "@evolvix/gatekeeper";
import { parseCsv } from "../csv.js";
import { detectNumberLocale, normalizeHeader, parseBoolean, parseNumber, type NumberLocale } from "../values.js";

/**
 * Bulk candidate file (análisis masivo): one row per candidate × marketplace, grouped by `id`.
 * Product, sourcing, signals and legal columns are read once per candidate (they may repeat on every
 * row or only on the first; differing values are an error). Lists go in one cell separated by `|`:
 *   sales_12m    9800|9400|…                        (oldest first)
 *   competitors  price:reviews:rating:revenue[:RB]  (R = Amazon Retail, B = established brand)
 *   keywords     keyword:volume:cpc
 *   defects      theme:share:solvable:fix_cost
 *   attributes   foodContact|fragile|…              (ProductAttributes names)
 *   certifications CODE:OBTAINED|CODE:NOT_FEASIBLE
 * Rates take a fraction (0.034) or a percentage with % (3.4 %). Numbers in US or EU locale.
 * Nothing is defaulted here: what is missing stays missing and the Gatekeeper decides (zod + INSUFFICIENT_DATA).
 */
type Kind = "num" | "pct" | "int" | "text" | "bool";
interface Col { key: string; level: "candidate" | "market"; kind: Kind; aliases?: string[]; label: string }

export const BULK_COLUMNS: readonly Col[] = [
  { key: "id", level: "candidate", kind: "text", label: "Identificador único del candidato" },
  { key: "name", level: "candidate", kind: "text", aliases: ["nombre", "producto"], label: "Nombre del producto" },
  { key: "category", level: "candidate", kind: "text", aliases: ["categoria"], label: "Categoría" },
  { key: "length_cm", level: "candidate", kind: "num", aliases: ["largo_cm"], label: "Largo del paquete (cm)" },
  { key: "width_cm", level: "candidate", kind: "num", aliases: ["ancho_cm"], label: "Ancho (cm)" },
  { key: "height_cm", level: "candidate", kind: "num", aliases: ["alto_cm"], label: "Alto (cm)" },
  { key: "weight_kg", level: "candidate", kind: "num", aliases: ["peso_kg"], label: "Peso (kg)" },
  { key: "attributes", level: "candidate", kind: "text", aliases: ["atributos"], label: "Atributos de riesgo (lista |)" },
  { key: "unit_cost", level: "candidate", kind: "num", aliases: ["coste_unitario"], label: "Coste de fábrica por unidad" },
  { key: "cost_currency", level: "candidate", kind: "text", aliases: ["divisa_coste"], label: "Divisa del coste (USD/EUR/GBP/CNY)" },
  { key: "incoterm", level: "candidate", kind: "text", label: "EXW / FOB / DDP" },
  { key: "origin", level: "candidate", kind: "text", aliases: ["origen"], label: "País de origen (ISO-2)" },
  { key: "moq", level: "candidate", kind: "int", label: "MOQ" },
  { key: "units_per_shipment", level: "candidate", kind: "int", aliases: ["unidades_envio"], label: "Unidades por envío" },
  { key: "manufacturing_days", level: "candidate", kind: "num", aliases: ["dias_fabricacion"], label: "Días de fabricación" },
  { key: "prep_cost", level: "candidate", kind: "num", aliases: ["coste_preparacion"], label: "Preparación por unidad" },
  { key: "freight_mode", level: "candidate", kind: "text", aliases: ["modo_flete"], label: "SEA_LCL / SEA_FCL / AIR / EXPRESS" },
  { key: "freight_rate", level: "candidate", kind: "num", aliases: ["tarifa_flete"], label: "Flete por CBM (mar) o por kg (aire)" },
  { key: "freight_currency", level: "candidate", kind: "text", aliases: ["divisa_flete"], label: "Divisa del flete" },
  { key: "freight_transit_days", level: "candidate", kind: "num", aliases: ["dias_transito"], label: "Tránsito hasta el almacén (días)" },
  { key: "freight_fixed", level: "candidate", kind: "num", aliases: ["flete_fijo"], label: "Costes fijos por envío" },
  { key: "insurance_rate", level: "candidate", kind: "pct", aliases: ["seguro"], label: "Seguro de carga (fracción)" },
  { key: "ddp_transit_days", level: "candidate", kind: "num", label: "DDP: días hasta el almacén" },
  { key: "primary_marketplace", level: "candidate", kind: "text", aliases: ["marketplace_principal"], label: "Marketplace principal" },
  { key: "monthly_units", level: "candidate", kind: "num", aliases: ["unidades_mes"], label: "Unidades/mes de un top 10 típico" },
  { key: "bsr_90d", level: "candidate", kind: "num", label: "BSR medio 90 días" },
  { key: "bsr_365d", level: "candidate", kind: "num", label: "BSR medio 365 días" },
  { key: "sales_12m", level: "candidate", kind: "text", aliases: ["ventas_12m"], label: "Ventas del nicho 12 meses (lista |)" },
  { key: "tiktok_growth_30d", level: "candidate", kind: "pct", label: "Crecimiento TikTok 30 d" },
  { key: "ppc_cvr", level: "candidate", kind: "pct", label: "Conversión PPC esperada" },
  { key: "competitors", level: "candidate", kind: "text", aliases: ["competidores"], label: "Competidores página 1 (lista |)" },
  { key: "keywords", level: "candidate", kind: "text", label: "Keywords (lista |)" },
  { key: "engagement_rate", level: "candidate", kind: "pct", label: "Engagement medio de vídeos" },
  { key: "demo_3s", level: "candidate", kind: "int", label: "Demostrable en 3 s (1-5)" },
  { key: "defects", level: "candidate", kind: "text", aliases: ["defectos"], label: "Defectos de reseñas 1-3★ (lista |)" },
  { key: "patent_risk", level: "candidate", kind: "text", aliases: ["riesgo_patente"], label: "NONE / LOW / MEDIUM / HIGH" },
  { key: "trademark_conflict", level: "candidate", kind: "bool", label: "Conflicto de marca" },
  { key: "gated", level: "candidate", kind: "bool", label: "Categoría restringida" },
  { key: "certifications", level: "candidate", kind: "text", aliases: ["certificaciones"], label: "Estado de certificaciones (lista |)" },
  { key: "fx_eur", level: "candidate", kind: "num", label: "EUR por 1 USD" },
  { key: "fx_gbp", level: "candidate", kind: "num", label: "GBP por 1 USD" },
  { key: "fx_cny", level: "candidate", kind: "num", label: "CNY por 1 USD" },
  { key: "marketplace", level: "market", kind: "text", label: "Marketplace de esta fila" },
  { key: "price", level: "market", kind: "num", aliases: ["precio"], label: "Precio de venta (IVA incl. en EU/UK)" },
  { key: "duty_rate", level: "market", kind: "pct", aliases: ["arancel"], label: "Arancel" },
  { key: "extra_tariff", level: "market", kind: "pct", aliases: ["arancel_adicional"], label: "Aranceles adicionales" },
  { key: "return_rate", level: "market", kind: "pct", aliases: ["devoluciones"], label: "Tasa de devolución" },
  { key: "unsellable_share", level: "market", kind: "pct", label: "Devoluciones no revendibles" },
  { key: "storage_months", level: "market", kind: "num", aliases: ["meses_almacen"], label: "Meses medios en almacén" },
  { key: "referral_rate", level: "market", kind: "pct", aliases: ["comision"], label: "Comisión (vacío = por defecto)" },
  { key: "fulfillment_fee", level: "market", kind: "num", aliases: ["tarifa_fulfilment"], label: "Tarifa de fulfilment por unidad" },
  { key: "vat_rate", level: "market", kind: "pct", aliases: ["iva"], label: "IVA (vacío = tipo estándar)" },
  { key: "storage_fee_month", level: "market", kind: "num", label: "Almacenaje por unidad y mes" },
  { key: "inbound_fee", level: "market", kind: "num", label: "Inbound por unidad" },
  { key: "return_fee", level: "market", kind: "num", label: "Gestión de devolución por unidad devuelta" },
  { key: "affiliate_rate", level: "market", kind: "pct", label: "Comisión de afiliado (TikTok)" },
  { key: "affiliate_share", level: "market", kind: "pct", label: "Pedidos vía afiliados (TikTok)" },
];

const ATTRIBUTE_KEYS: Array<keyof ProductAttributes> = [
  "fragile", "containsBattery", "lithiumBattery", "containsLiquid", "aerosol", "containsChemicals", "isElectrical", "isWireless",
  "isChildrenProduct", "isToy", "foodContact", "isCosmetic", "isDietarySupplement", "isMedicalDevice", "isTextile",
];

export interface BulkParseError { row: number; candidateId: string | null; message: string }
export interface BulkParseResult {
  candidates: CandidateInput[];
  /** Source rows (1-based, header = row 1) of each candidate, same order as `candidates`. */
  sourceRows: number[][];
  errors: BulkParseError[];
  rows: number;
  locale: NumberLocale;
  delimiter: string;
  unknownColumns: string[];
  missingColumns: string[];
}

type Cell = number | string | boolean | null;

/**
 * Rates: a fraction as written (0.25, and 1.45 for a 145 % tariff) or a percentage with the sign (25 %).
 * Unlike the Helium 10 heuristic (|x| > 1 → percent) nothing is guessed: tariffs above 100 % exist.
 */
function rate(raw: string, locale: NumberLocale): number | null {
  const v = parseNumber(raw, locale);
  return v === null ? null : raw.includes("%") ? v / 100 : v;
}

export function parseBulkCandidates(text: string): BulkParseResult {
  const table = parseCsv(text);
  const index = new Map<string, number>();
  const byHeader = new Map<string, Col>();
  for (const c of BULK_COLUMNS) for (const h of [c.key, ...(c.aliases ?? [])]) byHeader.set(normalizeHeader(h), c);
  const unknownColumns: string[] = [];
  table.headers.forEach((h, i) => {
    const col = byHeader.get(normalizeHeader(h));
    if (col && !index.has(col.key)) index.set(col.key, i);
    else if (!col && h.trim()) unknownColumns.push(h);
  });
  const missingColumns = ["id", "marketplace", "price"].filter((k) => !index.has(k));
  const numericCells = table.rows.flatMap((r) => BULK_COLUMNS.filter((c) => c.kind !== "text" && index.has(c.key)).map((c) => r[index.get(c.key)!] ?? ""));
  const locale = detectNumberLocale(numericCells, table.delimiter);
  const base = { rows: table.rows.length, locale, delimiter: table.delimiter, unknownColumns, missingColumns };
  if (missingColumns.length) {
    return { ...base, candidates: [], sourceRows: [], errors: [{ row: 1, candidateId: null, message: `Faltan columnas obligatorias: ${missingColumns.join(", ")}.` }] };
  }

  const errors: BulkParseError[] = [];
  const groups = new Map<string, Array<{ row: number; cells: Map<string, Cell> }>>();
  table.rows.forEach((r, i) => {
    const row = i + 2;
    if (r.every((c) => !c.trim())) return;
    const cells = new Map<string, Cell>();
    for (const col of BULK_COLUMNS) {
      const at = index.get(col.key);
      if (at === undefined) continue;
      const raw = (r[at] ?? "").trim();
      try {
        const v = col.kind === "text" ? (raw || null) : col.kind === "bool" ? parseBoolean(raw) : col.kind === "pct" ? rate(raw, locale) : parseNumber(raw, locale);
        if (col.kind === "int" && typeof v === "number" && !Number.isInteger(v)) throw new Error(`se esperaba un entero: "${raw}"`);
        cells.set(col.key, v);
      } catch (e) {
        errors.push({ row, candidateId: (r[index.get("id")!] ?? "").trim() || null, message: `${col.key}: ${(e as Error).message}` });
      }
    }
    const id = cells.get("id");
    if (typeof id !== "string") { errors.push({ row, candidateId: null, message: "id vacío." }); return; }
    const g = groups.get(id) ?? [];
    g.push({ row, cells });
    groups.set(id, g);
  });

  const candidates: CandidateInput[] = [];
  const sourceRows: number[][] = [];
  for (const [id, group] of groups) {
    const rows = group.map((g) => g.row);
    const before = errors.length;
    const fail = (message: string, row = rows[0]!) => errors.push({ row, candidateId: id, message });
    if (errors.some((e) => e.candidateId === id)) continue;
    // candidate-level value: first non-empty; a different non-empty value on another row is a conflict
    const get = (key: string): Cell => {
      let v: Cell = null;
      for (const g of group) {
        const x = g.cells.get(key) ?? null;
        if (x === null) continue;
        if (v === null) v = x;
        else if (x !== v) fail(`${key}: valores distintos en las filas del mismo candidato («${v}» frente a «${x}»).`, g.row);
      }
      return v;
    };
    const num = (k: string) => { const v = get(k); return typeof v === "number" ? v : undefined; };
    const str = (k: string) => { const v = get(k); return typeof v === "string" ? v : undefined; };
    const list = (k: string) => (str(k) ?? "").split("|").map((s) => s.trim()).filter(Boolean);
    const n = (s: string, what: string) => {
      const v = parseNumber(s, locale);
      if (v === null) throw new Error(`${what} vacío`);
      return v;
    };

    let parsed: Partial<CandidateInput>;
    try {
      const attributes = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, false])) as unknown as ProductAttributes;
      for (const a of list("attributes")) {
        const key = ATTRIBUTE_KEYS.find((k) => k.toLowerCase() === a.toLowerCase());
        if (!key) throw new Error(`attributes: «${a}» no es un atributo (${ATTRIBUTE_KEYS.join(", ")})`);
        attributes[key] = true;
      }
      const competitors: Competitor[] = list("competitors").map((item) => {
        const [price, reviews, rating, revenue, flags = ""] = item.split(":");
        if (revenue === undefined) throw new Error(`competitors: «${item}» debe ser precio:reseñas:valoración:ingresos[:RB]`);
        return {
          price: n(price!, "precio"), reviews: n(reviews!, "reseñas"), rating: n(rating!, "valoración"), monthlyRevenue: n(revenue, "ingresos"),
          isAmazonRetail: /r/i.test(flags), isEstablishedBrand: /b/i.test(flags),
        };
      });
      const keywords = list("keywords").map((item) => {
        const parts = item.split(":");
        if (parts.length < 3) throw new Error(`keywords: «${item}» debe ser keyword:volumen:cpc`);
        const cpc = parts.pop()!, vol = parts.pop()!;
        return { keyword: parts.join(":"), searchVolume: n(vol, "volumen"), cpc: n(cpc, "cpc") };
      });
      const defects = list("defects").map((item) => {
        const [theme, share, solvable, fix] = item.split(":");
        if (fix === undefined) throw new Error(`defects: «${item}» debe ser tema:cuota:solucionable:coste`);
        return { theme: theme!, shareOfNegativeReviews: rate(share!, locale) ?? 0, solvable: parseBoolean(solvable!) ?? false, fixCostPerUnit: n(fix, "coste") };
      });
      const certifications = Object.fromEntries(list("certifications").map((item) => {
        const [code, status] = item.split(":");
        return [code!.trim(), (status ?? "").trim().toUpperCase()];
      }));
      const markets: MarketEconomicsInput[] = group.map((g) => {
        const m = (k: string) => { const v = g.cells.get(k); return typeof v === "number" ? v : undefined; };
        const mp = g.cells.get("marketplace");
        if (typeof mp !== "string" || !(MARKETPLACES as readonly string[]).includes(mp.toUpperCase())) throw Object.assign(new Error(`marketplace «${mp ?? ""}» desconocido (${MARKETPLACES.join(", ")})`), { row: g.row });
        const opt = <K extends keyof MarketEconomicsInput>(k: K, v: number | undefined) => (v === undefined ? {} : { [k]: v });
        return {
          marketplace: mp.toUpperCase() as MarketplaceId,
          sellingPrice: m("price") as number, dutyRate: m("duty_rate") as number, additionalTariffRate: m("extra_tariff") ?? 0,
          returnRate: m("return_rate") as number, unsellableReturnShare: m("unsellable_share") as number, avgMonthsInStorage: m("storage_months") as number,
          ...opt("referralRate", m("referral_rate")), ...opt("fulfillmentFee", m("fulfillment_fee")), ...opt("vatRate", m("vat_rate")),
          ...opt("storageCostPerUnitMonth", m("storage_fee_month")), ...opt("inboundFeePerUnit", m("inbound_fee")), ...opt("returnProcessingFee", m("return_fee")),
          ...opt("affiliateCommissionRate", m("affiliate_rate")), ...opt("affiliateOrderShare", m("affiliate_share")),
        } as MarketEconomicsInput;
      });
      const freightMode = str("freight_mode")?.toUpperCase();
      const freightRate = num("freight_rate");
      const engagement = num("engagement_rate");
      const demo = num("demo_3s");
      parsed = {
        id,
        product: { name: str("name")!, category: str("category")!, dimensions: { lengthCm: num("length_cm")!, widthCm: num("width_cm")!, heightCm: num("height_cm")!, weightKg: num("weight_kg")! }, attributes },
        sourcing: {
          unitCost: num("unit_cost")!, currency: str("cost_currency")?.toUpperCase() as never, incoterm: str("incoterm")?.toUpperCase() as never,
          originCountry: str("origin")?.toUpperCase() as never, moq: num("moq")!, unitsPerShipment: num("units_per_shipment")!,
          manufacturingDays: num("manufacturing_days")!, prepCostPerUnit: num("prep_cost") ?? 0,
          ...(freightMode ? {
            freight: {
              mode: freightMode as never, ...(freightMode.startsWith("SEA") ? { ratePerCbm: freightRate } : { ratePerKg: freightRate }),
              currency: (str("freight_currency") ?? str("cost_currency"))?.toUpperCase() as never, transitDays: num("freight_transit_days")!,
              fixedCostPerShipment: num("freight_fixed") ?? 0, insuranceRate: num("insurance_rate") ?? 0,
            },
          } : {}),
          ...(num("ddp_transit_days") !== undefined ? { ddpTransitDays: num("ddp_transit_days")! } : {}),
        },
        primaryMarketplace: (str("primary_marketplace")?.toUpperCase() ?? markets[0]!.marketplace) as MarketplaceId,
        markets,
        signals: {
          monthlyUnits: num("monthly_units") ?? 0, bsr90dAvg: num("bsr_90d") ?? 0, bsr365dAvg: num("bsr_365d") ?? 0,
          monthlySales12m: list("sales_12m").map((s) => n(s, "venta mensual")),
          ...(num("tiktok_growth_30d") !== undefined ? { tiktokTrendGrowth30d: num("tiktok_growth_30d")! } : {}),
          competitors, keywords, ppcConversionRate: num("ppc_cvr") ?? 0,
        },
        ...(engagement !== undefined && demo !== undefined ? { social: { avgEngagementRate: engagement, demoability3s: demo as 1 | 2 | 3 | 4 | 5 } } : {}),
        ...(defects.length ? { reviews: { defectClusters: defects } } : {}),
        legal: {
          patentRisk: (str("patent_risk")?.toUpperCase() ?? "NONE") as never, trademarkConflict: get("trademark_conflict") === true, gatedCategory: get("gated") === true,
          ...(Object.keys(certifications).length ? { certificationStatus: certifications as never } : {}),
        },
        fx: { USD: 1, EUR: num("fx_eur")!, GBP: num("fx_gbp")!, CNY: num("fx_cny")! },
      };
    } catch (e) {
      fail((e as Error).message, (e as { row?: number }).row ?? rows[0]);
      continue;
    }
    if (errors.length > before) continue;
    // the Gatekeeper's own schema is the final word (types, ranges, DDP/freight, primary in markets…)
    const check = candidateSchema.safeParse(parsed);
    if (!check.success) {
      for (const issue of check.error.issues) fail(`${issue.path.join(".") || "candidato"}: ${issue.message}`);
      continue;
    }
    candidates.push(check.data as CandidateInput);
    sourceRows.push(rows);
  }
  return { ...base, candidates, sourceRows, errors: errors.sort((a, b) => a.row - b.row) };
}

/** Inverse of `parseBulkCandidates` (US locale, comma-delimited): the downloadable template is the SANDBOX set. */
export function candidatesToBulkCsv(candidates: readonly CandidateInput[]): string {
  const esc = (v: unknown) => {
    const s = v === undefined || v === null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [BULK_COLUMNS.map((c) => c.key).join(",")];
  for (const c of candidates) {
    const f = c.sourcing.freight;
    const cand: Record<string, unknown> = {
      id: c.id, name: c.product.name, category: c.product.category,
      length_cm: c.product.dimensions.lengthCm, width_cm: c.product.dimensions.widthCm, height_cm: c.product.dimensions.heightCm, weight_kg: c.product.dimensions.weightKg,
      attributes: ATTRIBUTE_KEYS.filter((k) => c.product.attributes[k]).join("|"),
      unit_cost: c.sourcing.unitCost, cost_currency: c.sourcing.currency, incoterm: c.sourcing.incoterm, origin: c.sourcing.originCountry,
      moq: c.sourcing.moq, units_per_shipment: c.sourcing.unitsPerShipment, manufacturing_days: c.sourcing.manufacturingDays, prep_cost: c.sourcing.prepCostPerUnit,
      freight_mode: f?.mode, freight_rate: f ? (f.ratePerCbm ?? f.ratePerKg) : undefined, freight_currency: f?.currency, freight_transit_days: f?.transitDays,
      freight_fixed: f?.fixedCostPerShipment, insurance_rate: f?.insuranceRate, ddp_transit_days: c.sourcing.ddpTransitDays,
      primary_marketplace: c.primaryMarketplace, monthly_units: c.signals.monthlyUnits, bsr_90d: c.signals.bsr90dAvg, bsr_365d: c.signals.bsr365dAvg,
      sales_12m: c.signals.monthlySales12m.join("|"), tiktok_growth_30d: c.signals.tiktokTrendGrowth30d, ppc_cvr: c.signals.ppcConversionRate,
      competitors: c.signals.competitors.map((x) => `${x.price}:${x.reviews}:${x.rating}:${x.monthlyRevenue}${x.isAmazonRetail || x.isEstablishedBrand ? `:${x.isAmazonRetail ? "R" : ""}${x.isEstablishedBrand ? "B" : ""}` : ""}`).join("|"),
      keywords: c.signals.keywords.map((k) => `${k.keyword}:${k.searchVolume}:${k.cpc}`).join("|"),
      engagement_rate: c.social?.avgEngagementRate, demo_3s: c.social?.demoability3s,
      defects: (c.reviews?.defectClusters ?? []).map((d) => `${d.theme}:${d.shareOfNegativeReviews}:${d.solvable ? "yes" : "no"}:${d.fixCostPerUnit}`).join("|"),
      patent_risk: c.legal.patentRisk, trademark_conflict: c.legal.trademarkConflict ? "yes" : "no", gated: c.legal.gatedCategory ? "yes" : "no",
      certifications: Object.entries(c.legal.certificationStatus ?? {}).map(([k, v]) => `${k}:${v}`).join("|"),
      fx_eur: c.fx.EUR, fx_gbp: c.fx.GBP, fx_cny: c.fx.CNY,
    };
    for (const m of c.markets) {
      const row: Record<string, unknown> = {
        ...cand, marketplace: m.marketplace, price: m.sellingPrice, duty_rate: m.dutyRate, extra_tariff: m.additionalTariffRate, return_rate: m.returnRate,
        unsellable_share: m.unsellableReturnShare, storage_months: m.avgMonthsInStorage, referral_rate: m.referralRate, fulfillment_fee: m.fulfillmentFee,
        vat_rate: m.vatRate, storage_fee_month: m.storageCostPerUnitMonth, inbound_fee: m.inboundFeePerUnit, return_fee: m.returnProcessingFee,
        affiliate_rate: m.affiliateCommissionRate, affiliate_share: m.affiliateOrderShare,
      };
      lines.push(BULK_COLUMNS.map((col) => esc(row[col.key])).join(","));
    }
  }
  return lines.join("\n") + "\n";
}
