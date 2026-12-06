import {
  GatekeeperInputError, MARKETPLACE_PROFILES, parseCandidate,
  type CandidateInput, type DefectCluster, type MarketSignals, type MarketplaceId, type ProductAttributes,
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
    markets: [{
      marketplace: ctx.marketplace,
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
    }],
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

class Reader {
  constructor(private readonly v: FormValues, private readonly errors: Record<string, string>) {}

  private raw(k: string) { return (this.v[k] ?? "").trim(); }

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

  /** "9800, 9400 …" — exactly `n` non-negative numbers. */
  series(k: string, n: number): number[] {
    const s = this.raw(k);
    const parts = s.split(/[\s,;]+/).filter(Boolean).map(Number);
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
