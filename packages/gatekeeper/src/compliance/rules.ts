import type { CertificationStatus, LegalSignals, ProductAttributes, Region } from "../types.js";

/**
 * Deterministic regulatory requirement derivation from product attributes × target regions.
 * Each rule is a pure predicate. This is a screening layer for the Gatekeeper: the Compliance
 * agent (Phase 3) deepens it with category-specific research, never contradicts it silently.
 */
export interface ComplianceRule {
  code: string;
  region: Region;
  title: string;
  authority: string;
  applies: (a: ProductAttributes) => boolean;
  note: string;
}

export interface ComplianceRequirement {
  code: string;
  region: Region;
  title: string;
  authority: string;
  note: string;
  status: CertificationStatus;
}

const always = () => true;

export const COMPLIANCE_RULES: readonly ComplianceRule[] = [
  // ── United States ──
  { code: "US_CPSIA_CPC", region: "US", title: "Children's Product Certificate + third-party testing (CPSIA)", authority: "CPSC",
    applies: (a) => a.isChildrenProduct || a.isToy, note: "CPSC-accepted lab testing, tracking labels, lead/phthalates limits." },
  { code: "US_ASTM_F963", region: "US", title: "Toy safety standard ASTM F963", authority: "CPSC",
    applies: (a) => a.isToy, note: "Mandatory for toys intended for children under 14." },
  { code: "US_FCC", region: "US", title: "FCC Part 15 authorization", authority: "FCC",
    applies: (a) => a.isElectrical && a.isWireless, note: "Intentional radiator → FCC ID certification (Part 15C)." },
  { code: "US_FCC_SDOC", region: "US", title: "FCC Supplier's Declaration of Conformity", authority: "FCC",
    applies: (a) => a.isElectrical && !a.isWireless, note: "Unintentional radiator digital devices (Part 15B)." },
  { code: "US_FDA_FOOD_CONTACT", region: "US", title: "FDA food-contact substance compliance (21 CFR 174–186)", authority: "FDA",
    applies: (a) => a.foodContact, note: "Materials must be GRAS / FCN-cleared; LFGB-style testing recommended." },
  { code: "US_FDA_MOCRA", region: "US", title: "MoCRA facility registration & product listing", authority: "FDA",
    applies: (a) => a.isCosmetic, note: "Safety substantiation, adverse event reporting, labeling." },
  { code: "US_FDA_SUPPLEMENT", region: "US", title: "Dietary supplement (DSHEA, cGMP 21 CFR 111, facility registration)", authority: "FDA",
    applies: (a) => a.isDietarySupplement, note: "Supplement Facts label, structure/function claims disclaimer, CoA per lot." },
  { code: "US_FDA_DEVICE", region: "US", title: "Medical device registration / 510(k)", authority: "FDA",
    applies: (a) => a.isMedicalDevice, note: "Class-dependent premarket pathway." },
  { code: "US_UN38_3", region: "US", title: "Lithium battery UN38.3 test summary + hazmat review", authority: "DOT/PHMSA",
    applies: (a) => a.lithiumBattery, note: "Amazon dangerous-goods classification required before inbound." },
  { code: "US_PROP65", region: "US", title: "California Proposition 65 assessment", authority: "OEHHA",
    applies: (a) => a.containsChemicals || a.isTextile || a.isChildrenProduct, note: "Warning label if listed chemicals exceed safe harbor." },
  { code: "US_TEXTILE_ACT", region: "US", title: "Textile Fiber Products Identification Act labeling", authority: "FTC",
    applies: (a) => a.isTextile, note: "Fiber content, country of origin, manufacturer identity." },

  // ── European Union ──
  { code: "EU_GPSR", region: "EU", title: "General Product Safety Regulation (EU) 2023/988", authority: "EU",
    applies: always, note: "EU Responsible Person, risk analysis, traceability info on product & listing." },
  { code: "EU_EPR_PACKAGING", region: "EU", title: "Packaging EPR (DE LUCID/VerpackG, FR Triman…)", authority: "National",
    applies: always, note: "Registration numbers mandatory to sell on Amazon DE/FR." },
  { code: "EU_CE_LVD_EMC", region: "EU", title: "CE marking — LVD 2014/35/EU & EMC 2014/30/EU", authority: "EU",
    applies: (a) => a.isElectrical, note: "Technical file + EU Declaration of Conformity." },
  { code: "EU_RED", region: "EU", title: "Radio Equipment Directive 2014/53/EU", authority: "EU",
    applies: (a) => a.isWireless, note: "Includes RED cybersecurity delegated act for connected devices." },
  { code: "EU_ROHS_WEEE", region: "EU", title: "RoHS 2011/65/EU + WEEE EPR registration", authority: "EU/National",
    applies: (a) => a.isElectrical, note: "Restricted substances testing; WEEE registration per country." },
  { code: "EU_BATTERY_REG", region: "EU", title: "Batteries Regulation (EU) 2023/1542 + battery EPR", authority: "EU",
    applies: (a) => a.containsBattery, note: "Labeling, due diligence, producer registration." },
  { code: "EU_TOY_SAFETY", region: "EU", title: "Toy Safety (EN 71) — CE marking", authority: "EU",
    applies: (a) => a.isToy, note: "EN 71-1/2/3 testing, warnings in local language." },
  { code: "EU_REACH", region: "EU", title: "REACH SVHC / Annex XVII restrictions", authority: "ECHA",
    applies: (a) => a.containsChemicals || a.containsLiquid || a.isTextile || a.isChildrenProduct,
    note: "SVHC > 0.1 % w/w → SCIP notification and customer information." },
  { code: "EU_FCM", region: "EU", title: "Food Contact Materials Reg. (EC) 1935/2004", authority: "EU",
    applies: (a) => a.foodContact, note: "DoC + migration testing (plastics Reg. 10/2011)." },
  { code: "EU_CPNP", region: "EU", title: "Cosmetics Reg. (EC) 1223/2009 — CPNP + Responsible Person", authority: "EU",
    applies: (a) => a.isCosmetic, note: "Product Information File and Cosmetic Product Safety Report." },
  { code: "EU_FOOD_SUPPLEMENT", region: "EU", title: "Food Supplements Directive 2002/46/EC + national notification", authority: "National",
    applies: (a) => a.isDietarySupplement, note: "Novel Food status check; health claims per Reg. 1924/2006." },
  { code: "EU_MDR", region: "EU", title: "Medical Device Regulation (EU) 2017/745", authority: "EU",
    applies: (a) => a.isMedicalDevice, note: "Notified Body for class I sterile/measuring and above." },
  { code: "EU_TEXTILE_LABEL", region: "EU", title: "Textile Regulation (EU) 1007/2011 labeling", authority: "EU",
    applies: (a) => a.isTextile, note: "Fiber composition in local language." },

  // ── United Kingdom ──
  { code: "UK_GPSR", region: "UK", title: "General Product Safety Regulations 2005 (UK)", authority: "OPSS",
    applies: always, note: "UK-based importer/responsible person details on product." },
  { code: "UK_UKCA", region: "UK", title: "UKCA / CE marking (electrical, radio, toys)", authority: "OPSS",
    applies: (a) => a.isElectrical || a.isToy, note: "CE currently accepted in GB for most product legislation." },
  { code: "UK_COSMETICS_SCPN", region: "UK", title: "UK Cosmetics — SCPN notification", authority: "OPSS",
    applies: (a) => a.isCosmetic, note: "UK Responsible Person required." },
];

export function deriveComplianceRequirements(
  attributes: ProductAttributes,
  regions: readonly Region[],
  legal: LegalSignals,
): ComplianceRequirement[] {
  const wanted = new Set(regions);
  return COMPLIANCE_RULES.filter((r) => wanted.has(r.region) && r.applies(attributes)).map((r) => ({
    code: r.code,
    region: r.region,
    title: r.title,
    authority: r.authority,
    note: r.note,
    status: legal.certificationStatus?.[r.code] ?? "FEASIBLE",
  }));
}
