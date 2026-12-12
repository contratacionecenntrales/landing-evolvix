import {
  GatekeeperInputError, MARKETPLACE_PROFILES, MARKETPLACES, parseCandidate,
  type CandidateInput, type DefectCluster, type MarketEconomicsInput, type MarketSignals, type MarketplaceId, type ProductAttributes,
} from "@evolvix/gatekeeper";

/**
 * Evaluation form → Gatekeeper `CandidateInput`.
 *
 * Pure function (no I/O) so it is unit-tested. Percent fields are typed by the user as
 * percentages ("3.4") and converted to fractions (0.034). Market signals derived from the
 * Helium 10 uploads are merged with the fields Helium 10 cannot provide.
 */
export type FormValues = Record<string, string | undefined>;

export const ATTRIBUTE_FIELDS: Array<[keyof ProductAttributes, string]> = [
  ["fragile", "Frágil"], ["containsBattery", "Contiene batería"], ["lithiumBattery", "Batería de litio"],
  ["containsLiquid", "Contiene líquido"], ["aerosol", "Aerosol"], ["containsChemicals", "Químicos"],
  ["isElectrical", "Eléctrico/electrónico"], ["isWireless", "Inalámbrico (BT/Wi-Fi)"],
  ["isChildrenProduct", "Producto infantil"], ["isToy", "Juguete"], ["foodContact", "Contacto alimentario"],
  ["isCosmetic", "Cosmético"], ["isDietarySupplement", "Suplemento dietético"],
  ["isMedicalDevice", "Producto sanitario"], ["isTextile", "Textil"],
];

/**
 * F13 · Multi-market evaluation. Besides the niche's main marketplace the form can add any other marketplace: each one
 * is a block of fields named `m_<MARKETPLACE>_<field>` switched on by `m_<MARKETPLACE>_on`.
 * The only value that may be left empty and inherited is customs (duty and extra tariff): it is the same for every
 * marketplace of one region (US / EU / UK), so it comes from the main marketplace or another selected one of that region.
 * Prices, returns, storage and fulfilment differ per channel and are never inherited.
 */
export const marketField = (mp: MarketplaceId, field: string) => `m_${mp}_${field}`;

/** Marketplaces the form can add, by region, the main one excluded. */
export function extraMarketplaces(primary: MarketplaceId): Array<{ region: string; marketplaces: MarketplaceId[] }> {
  const label = { US: "Estados Unidos", EU: "Unión Europea", UK: "Reino Unido" } as const;
  return (["US", "EU", "UK"] as const).map((r) => ({
    region: label[r],
    marketplaces: MARKETPLACES.filter((m) => m !== primary && MARKETPLACE_PROFILES[m].region === r),
  }));
}

/** A market block needs a fulfilment fee except Amazon US (FBA reference schedule). */
export const needsFulfillmentFee = (mp: MarketplaceId) => mp !== "AMAZON_US";

/** Form values (as the user types them) of the extra markets of a candidate: SANDBOX prefill and tests. */
export function marketFormValues(markets: MarketEconomicsInput[], primary: MarketplaceId): FormValues {
  const p100 = (x: number) => String(Math.round(x * 10000) / 100);
  const out: FormValues = {};
  for (const m of markets) {
    if (m.marketplace === primary) continue;
    const f = (k: string, v: string | undefined) => { if (v !== undefined) out[marketField(m.marketplace, k)] = v; };
    f("on", "on");
    f("sellingPrice", String(m.sellingPrice));
    f("dutyRate", p100(m.dutyRate));
    f("additionalTariffRate", p100(m.additionalTariffRate));
    f("returnRate", p100(m.returnRate));
    f("unsellableReturnShare", p100(m.unsellableReturnShare));
    f("avgMonthsInStorage", String(m.avgMonthsInStorage));
    f("referralRate", m.referralRate === undefined ? undefined : p100(m.referralRate));
    f("fulfillmentFee", m.fulfillmentFee === undefined ? undefined : String(m.fulfillmentFee));
    f("inboundFeePerUnit", m.inboundFeePerUnit === undefined ? undefined : String(m.inboundFeePerUnit));
    f("storageCostPerUnitMonth", m.storageCostPerUnitMonth === undefined ? undefined : String(m.storageCostPerUnitMonth));
    f("affiliateCommissionRate", m.affiliateCommissionRate === undefined ? undefined : p100(m.affiliateCommissionRate));
    f("affiliateOrderShare", m.affiliateOrderShare === undefined ? undefined : p100(m.affiliateOrderShare));
  }
  return out;
}

export type FormResult =
  | { ok: true; candidate: CandidateInput }
  | { ok: false; errors: Record<string, string> };

export interface FormContext {
  projectId: string;
  marketplace: MarketplaceId;
  derived: Partial<MarketSignals>;
}

export function buildCandidateFromForm(v: FormValues, ctx: FormContext): FormResult {
  const errors: Record<string, string> = {};
  const read = new Reader(v, errors);

  const name = read.text("name");
  const category = read.text("category");
  const attributes = Object.fromEntries(
    ATTRIBUTE_FIELDS.map(([k]) => [k, v[`attr_${k}`] === "on" || v[`attr_${k}`] === "true"]),
  ) as unknown as ProductAttributes;
  if (attributes.lithiumBattery) attributes.containsBattery = true;

  const incoterm = (v.incoterm ?? "FOB") as "FOB" | "DDP" | "EXW";
  const freightMode = (v.freightMode ?? "SEA_LCL") as "SEA_LCL" | "SEA_FCL" | "AIR" | "EXPRESS";
  const isSea = freightMode.startsWith("SEA");

  if (!ctx.derived.competitors || ctx.derived.monthlyUnits === undefined) {
    errors.xray = "Falta el export de Xray (lo gestiona el Agente Hunter): súbelo antes de evaluar.";
  }

  const monthlySales12m = read.series("monthlySales12m", 12);
  const defects = read.defects("defects");
  const engagement = read.optPercent("avgEngagementRate");
  const demo = read.optNumber("demoability3s");

  const candidate: CandidateInput = {
    id: `niche-${ctx.projectId}-${slug(name)}`,
    product: {
      name, category,
      dimensions: {
        lengthCm: read.number("lengthCm"), widthCm: read.number("widthCm"),
        heightCm: read.number("heightCm"), weightKg: read.number("weightKg"),
      },
      attributes,
    },
    sourcing: {
      unitCost: read.number("unitCost"), currency: "USD", incoterm,
      originCountry: (v.originCountry || "CN").toUpperCase(),
      moq: read.integer("moq"), unitsPerShipment: read.integer("unitsPerShipment"),
      manufacturingDays: read.number("manufacturingDays"),
      prepCostPerUnit: read.optNumber("prepCostPerUnit") ?? 0,
      ...(incoterm === "DDP"
        ? { ddpTransitDays: read.number("transitDays") }
        : {
            freight: {
              mode: freightMode, currency: "USD" as const,
              ...(isSea ? { ratePerCbm: read.number("freightRate") } : { ratePerKg: read.number("freightRate") }),
              transitDays: read.number("transitDays"),
              fixedCostPerShipment: read.optNumber("fixedCostPerShipment") ?? 0,
              insuranceRate: read.optPercent("insuranceRate") ?? 0,
            },
          }),
    },
    primaryMarketplace: ctx.marketplace,
    markets: readMarkets(v, read, ctx.marketplace),
    signals: {
      monthlyUnits: ctx.derived.monthlyUnits ?? 0,
      competitors: ctx.derived.competitors ?? [],
      keywords: ctx.derived.keywords ?? [],
      bsr90dAvg: read.number("bsr90dAvg"),
      bsr365dAvg: read.number("bsr365dAvg"),
      monthlySales12m,
      ppcConversionRate: read.percent("ppcConversionRate"),
      ...opt("tiktokTrendGrowth30d", read.optPercent("tiktokTrendGrowth30d")),
    },
    ...(engagement !== undefined && demo !== undefined
      ? { social: { avgEngagementRate: engagement, demoability3s: demo as 1 | 2 | 3 | 4 | 5 } }
      : {}),
    ...(defects.length > 0 ? { reviews: { defectClusters: defects } } : {}),
    legal: {
      patentRisk: (v.patentRisk ?? "NONE") as CandidateInput["legal"]["patentRisk"],
      trademarkConflict: v.trademarkConflict === "on",
      gatedCategory: v.gatedCategory === "on",
    },
    fx: { USD: 1, EUR: read.number("fxEUR"), GBP: read.number("fxGBP"), CNY: read.number("fxCNY") },
  };

  if (!MARKETPLACE_PROFILES[ctx.marketplace]) errors.marketplace = "Marketplace desconocido";
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  try {
    return { ok: true, candidate: parseCandidate(candidate) };
  } catch (e) {
    if (e instanceof GatekeeperInputError) {
      return { ok: false, errors: Object.fromEntries(e.issues.map((i) => [i.path || "form", i.message])) };
    }
    throw e;
  }
}

/** Main marketplace (unprefixed fields) + every extra marketplace switched on, with customs inherited within a region. */
function readMarkets(v: FormValues, read: Reader, primary: MarketplaceId): MarketEconomicsInput[] {
  const primaryMarket: MarketEconomicsInput = {
    marketplace: primary,
    sellingPrice: read.number("sellingPrice"),
    dutyRate: read.percent("dutyRate"),
    additionalTariffRate: read.optPercent("additionalTariffRate") ?? 0,
    returnRate: read.percent("returnRate"),
    unsellableReturnShare: read.percent("unsellableReturnShare"),
    avgMonthsInStorage: read.number("avgMonthsInStorage"),
    ...opt("referralRate", read.optPercent("referralRate")),
    ...opt("fulfillmentFee", read.optNumber("fulfillmentFee")),
    ...opt("inboundFeePerUnit", read.optNumber("inboundFeePerUnit")),
    ...opt("storageCostPerUnitMonth", read.optNumber("storageCostPerUnitMonth")),
  };
  const extras = MARKETPLACES.filter((m) => m !== primary && (v[marketField(m, "on")] === "on" || v[marketField(m, "on")] === "true"));
  const region = (m: MarketplaceId) => MARKETPLACE_PROFILES[m].region;

  // customs typed per region: the main marketplace first, then the extra ones in list order
  const customs = new Map<string, { dutyRate?: number; additionalTariffRate?: number }>();
  const note = (m: MarketplaceId, duty: number | undefined, extra: number | undefined) => {
    const c = customs.get(region(m)) ?? {};
    if (c.dutyRate === undefined && duty !== undefined) c.dutyRate = duty;
    if (c.additionalTariffRate === undefined && extra !== undefined) c.additionalTariffRate = extra;
    customs.set(region(m), c);
  };
  note(primary, primaryMarket.dutyRate, read.optPercent("additionalTariffRate"));
  const typed = extras.map((m) => ({ m, duty: read.optPercent(marketField(m, "dutyRate")), extra: read.optPercent(marketField(m, "additionalTariffRate")) }));
  for (const t of typed) note(t.m, t.duty, t.extra);

  const out = [primaryMarket];
  for (const { m, duty, extra } of typed) {
    const k = (f: string) => marketField(m, f);
    const c = customs.get(region(m)) ?? {};
    const dutyRate = duty ?? c.dutyRate;
    if (dutyRate === undefined) read.fail(k("dutyRate"), `Obligatorio: ningún otro mercado de ${region(m)} tiene arancel`);
    const fulfillmentFee = needsFulfillmentFee(m) ? read.number(k("fulfillmentFee")) : read.optNumber(k("fulfillmentFee"));
    const affRate = read.optPercent(k("affiliateCommissionRate"));
    const affShare = read.optPercent(k("affiliateOrderShare"));
    if ((affRate === undefined) !== (affShare === undefined)) read.fail(k(affRate === undefined ? "affiliateCommissionRate" : "affiliateOrderShare"), "Indica comisión y cuota de afiliados, o ninguna");
    out.push({
      marketplace: m,
      sellingPrice: read.number(k("sellingPrice")),
      dutyRate: dutyRate ?? 0,
      additionalTariffRate: extra ?? c.additionalTariffRate ?? 0,
      returnRate: read.percent(k("returnRate")),
      unsellableReturnShare: read.percent(k("unsellableReturnShare")),
      avgMonthsInStorage: read.number(k("avgMonthsInStorage")),
      ...opt("referralRate", read.optPercent(k("referralRate"))),
      ...opt("fulfillmentFee", fulfillmentFee),
      ...opt("inboundFeePerUnit", read.optNumber(k("inboundFeePerUnit"))),
      ...opt("storageCostPerUnitMonth", read.optNumber(k("storageCostPerUnitMonth"))),
      ...(affRate !== undefined && affShare !== undefined ? { affiliateCommissionRate: affRate, affiliateOrderShare: affShare } : {}),
    });
  }
  return out;
}

class Reader {
  constructor(private readonly v: FormValues, private readonly errors: Record<string, string>) {}

  private raw(k: string) { return (this.v[k] ?? "").trim(); }
  fail(k: string, message: string) { if (!this.errors[k]) this.errors[k] = message; }

  text(k: string): string {
    const s = this.raw(k);
    if (!s) this.errors[k] = "Obligatorio";
    return s;
  }
  optNumber(k: string): number | undefined {
    const s = this.raw(k).replace(",", ".");
    if (!s) return undefined;
    const n = Number(s);
    if (!Number.isFinite(n)) { this.errors[k] = "Número inválido"; return undefined; }
    return n;
  }
  number(k: string): number {
    const n = this.optNumber(k);
    if (n === undefined && !this.errors[k]) this.errors[k] = "Obligatorio";
    return n ?? 0;
  }
  integer(k: string): number { return Math.round(this.number(k)); }
  optPercent(k: string): number | undefined {
    const n = this.optNumber(k);
    return n === undefined ? undefined : n / 100;
  }
  percent(k: string): number { return this.number(k) / 100; }

  /**
   * "9800, 9400 …" — exactly `n` non-negative numbers (units per month). A token made of complete groups of
   * three after dots ("10.100", "1.050") is a Spanish thousands separator: fractional units per month make no
   * sense, and reading it as 10,1 would silently skew seasonality (M04) and safety stock (M12).
   */
  series(k: string, n: number): number[] {
    const s = this.raw(k);
    const parts = s.split(/[\s,;]+/).filter(Boolean)
      .map((t) => Number(/^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t));
    if (parts.length !== n || parts.some((x) => !Number.isFinite(x) || x < 0)) {
      this.errors[k] = `Introduce ${n} valores numéricos (más antiguo primero)`;
      return [];
    }
    return parts;
  }

  /** One defect per line: "tema; % reseñas negativas; si|no; coste fix USD". */
  defects(k: string): DefectCluster[] {
    const lines = this.raw(k).split("\n").map((l) => l.trim()).filter(Boolean);
    const out: DefectCluster[] = [];
    lines.forEach((line, i) => {
      const [theme, share, solvable, fix] = line.split(";").map((p) => p.trim());
      const shareN = Number((share ?? "").replace(",", "."));
      const fixN = Number((fix ?? "0").replace(",", ".") || 0);
      if (!theme || !Number.isFinite(shareN) || !Number.isFinite(fixN) || !/^(si|sí|no|yes)$/i.test(solvable ?? "")) {
        this.errors[k] = `Línea ${i + 1}: formato "tema; %; si/no; coste"`;
        return;
      }
      out.push({ theme, shareOfNegativeReviews: shareN / 100, solvable: /^(si|sí|yes)$/i.test(solvable!), fixCostPerUnit: fixN });
    });
    return out;
  }
}

function opt<K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> {
  return value === undefined ? {} : ({ [key]: value } as Record<K, V>);
}

function slug(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "producto";
}
