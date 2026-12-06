import type { Channel } from "@evolvix/gatekeeper";

/**
 * Agent-layer configuration, versioned like the Gatekeeper policy. Every rate, split, limit and
 * lexicon used by the agent tools lives here (never as magic numbers inside a tool) and the
 * version is stored with each AgentRun so a run can be reproduced.
 *
 * Values marked "reference" are planning defaults; real data (supplier terms, marketplace
 * settlement reports, SP-API) always overrides them through tool inputs.
 */
export interface ListingRules {
  titleMaxChars: number;
  titleMinRecommendedChars: number;
  bulletsRecommended: number;
  bulletMaxChars: number;
  backendMaxBytes: number | null;
  /** Characters rejected in titles (Amazon title policy, Jan 2025). */
  forbiddenTitleChars: string;
  /** Max repetitions of the same word in a title (articles/prepositions excluded). */
  maxWordRepeats: number | null;
}

export interface ReviewTheme {
  id: string;
  label: string;
  /** Normalised (lowercase, no accents) word stems, ES + EN. Matched at word start. */
  stems: string[];
  solvable: boolean;
  /** Reference extra unit cost (USD) to engineer the fix out, for Gatekeeper M08. */
  fixCostPerUnit: number;
  /** Safety-related complaints are escalated to the Compliance agent. */
  safety?: boolean;
}

export interface ClaimRule {
  id: string;
  pattern: string;
  severity: "ERROR" | "WARN";
  reason: string;
}

export interface AgentPolicy {
  version: string;
  llm: {
    effort: "low" | "medium" | "high" | "xhigh" | "max";
    maxTokens: number;
    maxTurns: number;
    /** 1 = an agent may consult another agent, which may not consult further. */
    maxConsultDepth: number;
  };
  cashFlow: {
    /** Supplier deposit at purchase order (rest paid before shipping). Reference: 30/70 T/T. */
    depositShare: number;
    /** Days from sale to marketplace payout, per channel. Reference settlement cycles. */
    payoutLagDays: Record<Channel, number>;
    /** Days until recoverable import VAT is refunded/offset in the VAT return (EU/UK). */
    importVatRecoveryDays: number;
    /** Share of a typical top-10 seller's daily units a new listing is planned to reach. */
    plannedShareOfTopSeller: number;
  };
  ppc: {
    /** Budget split of the launch structure Auto / Broad / Exact (sums to 1). */
    split: { AUTO: number; BROAD: number; EXACT: number };
    broadBidFactor: number;
    autoBidFactor: number;
    launchDays: number;
    /** Default target ACOS as a share of break-even ACOS. */
    targetShareOfBreakEven: number;
    maxExactKeywords: number;
    maxBroadKeywords: number;
  };
  affiliates: {
    rates: number[];
    defaultOrderShare: number;
    maxRateScanned: number;
  };
  keywords: {
    /** Competing products assumed when Helium 10 does not report them. */
    unknownCompetingProducts: number;
    titleKeywords: number;
    bulletKeywords: number;
    coverageTopN: number;
    minCoverage: number;
  };
  listing: Record<Channel, ListingRules>;
  claims: ClaimRule[];
  reviews: { negativeMaxRating: number; maxThemes: number; quoteChars: number; themes: ReviewTheme[] };
  /** Words ignored when counting title repetitions and keyword coverage. */
  stopWords: string[];
}

export const AGENT_POLICY: AgentPolicy = {
  version: "evolvix-agents-2026.12",
  llm: { effort: "high", maxTokens: 16_000, maxTurns: 12, maxConsultDepth: 1 },
  cashFlow: {
    depositShare: 0.3,
    payoutLagDays: { AMAZON: 14, TIKTOK: 8, WALMART: 14 },
    importVatRecoveryDays: 60,
    plannedShareOfTopSeller: 0.5,
  },
  ppc: {
    split: { AUTO: 0.2, BROAD: 0.3, EXACT: 0.5 },
    broadBidFactor: 0.8,
    autoBidFactor: 0.7,
    launchDays: 30,
    targetShareOfBreakEven: 0.8,
    maxExactKeywords: 10,
    maxBroadKeywords: 5,
  },
  affiliates: { rates: [0.1, 0.15, 0.2, 0.25], defaultOrderShare: 0.5, maxRateScanned: 0.5 },
  keywords: { unknownCompetingProducts: 1000, titleKeywords: 3, bulletKeywords: 10, coverageTopN: 5, minCoverage: 0.6 },
  listing: {
    AMAZON: {
      titleMaxChars: 200, titleMinRecommendedChars: 80, bulletsRecommended: 5, bulletMaxChars: 500,
      backendMaxBytes: 249, forbiddenTitleChars: "!$?_{}^¬¦", maxWordRepeats: 2,
    },
    WALMART: {
      titleMaxChars: 150, titleMinRecommendedChars: 50, bulletsRecommended: 3, bulletMaxChars: 500,
      backendMaxBytes: null, forbiddenTitleChars: "", maxWordRepeats: null,
    },
    TIKTOK: {
      titleMaxChars: 255, titleMinRecommendedChars: 25, bulletsRecommended: 3, bulletMaxChars: 1000,
      backendMaxBytes: null, forbiddenTitleChars: "", maxWordRepeats: null,
    },
  },
  claims: [
    { id: "FDA_APPROVED", pattern: "\\b(fda[ -]approved|aprobado por la fda|fda approved)\\b", severity: "ERROR",
      reason: "La FDA no «aprueba» productos de consumo de este tipo: claim engañoso (FTC / política de Amazon)." },
    { id: "PESTICIDE", pattern: "\\b(antibacteri\\w*|antimicrobi\\w*|kills? germs|elimina (los )?germenes|antiviral\\w*)\\b", severity: "ERROR",
      reason: "Claim pesticida: en US exige registro EPA (FIFRA); Amazon lo bloquea sin él." },
    { id: "MEDICAL", pattern: "\\b(cures?|cura|heals?|treats?|trata|prevents? disease|previene enfermedades)\\b", severity: "ERROR",
      reason: "Claim médico/terapéutico: convierte el producto en medicamento/dispositivo." },
    { id: "SUPERLATIVE", pattern: "(#1|\\bbest[ -]sell\\w*|\\bmas vendid\\w*|\\bnumber one\\b)", severity: "ERROR",
      reason: "Superlativos no verificables prohibidos en títulos/bullets de Amazon." },
    { id: "ECO", pattern: "\\b(eco[ -]?friendly|biodegradable|compostable|ecologic\\w*|sostenible)\\b", severity: "WARN",
      reason: "Claim ambiental: requiere evidencia (FTC Green Guides / Directiva UE de claims verdes)." },
    { id: "ABSOLUTE_SAFE", pattern: "\\b(100 ?% (safe|segur\\w*)|non[ -]?toxic|no toxico)\\b", severity: "WARN",
      reason: "Seguridad absoluta: exige informe de laboratorio que lo respalde." },
  ],
  reviews: {
    negativeMaxRating: 3,
    maxThemes: 8,
    quoteChars: 140,
    themes: [
      { id: "LEAK", label: "Fugas / cierre no hermético", stems: ["leak", "gotea", "goteo", "fuga", "derram", "spill", "hermetic", "airtight", "seal"], solvable: true, fixCostPerUnit: 0.15 },
      { id: "LID", label: "Tapa difícil o que se suelta", stems: ["lid", "tapa", "tapas", "cierre", "clasp", "latch"], solvable: true, fixCostPerUnit: 0.1 },
      { id: "DURABILITY", label: "Rotura / poca durabilidad", stems: ["broke", "broken", "break", "crack", "rompi", "roto", "rota", "agriet", "tear", "rasg", "flimsy", "endeble"], solvable: true, fixCostPerUnit: 0.2 },
      { id: "SMELL", label: "Olor / sabor a plástico", stems: ["smell", "odor", "olor", "huele", "taste", "sabor"], solvable: true, fixCostPerUnit: 0.12 },
      { id: "STAIN", label: "Manchas / se decolora", stems: ["stain", "mancha", "discolor", "decolor"], solvable: true, fixCostPerUnit: 0.08 },
      { id: "SIZE", label: "Tamaño o capacidad distinta a la anunciada", stems: ["small", "smaller", "pequen", "tiny", "size", "tamano", "capacity", "capacidad"], solvable: true, fixCostPerUnit: 0 },
      { id: "COLLAPSE", label: "No se pliega/despliega bien", stems: ["collaps", "pleg", "fold", "pop up", "pops"], solvable: true, fixCostPerUnit: 0.1 },
      { id: "DISHWASHER_HEAT", label: "Deformación con calor / lavavajillas / microondas", stems: ["dishwasher", "lavavajillas", "microwave", "microondas", "warp", "deform", "melt", "derrit"], solvable: true, fixCostPerUnit: 0.18 },
      { id: "BATTERY", label: "Batería / carga", stems: ["battery", "bateria", "charg", "carga"], solvable: true, fixCostPerUnit: 0.6 },
      { id: "SAFETY", label: "Riesgo de seguridad (quemaduras, chispas, toxicidad)", stems: ["burn", "quem", "fire", "fuego", "spark", "chispa", "shock", "descarga", "toxic", "toxico", "rash", "alergi"], solvable: false, fixCostPerUnit: 0, safety: true },
      { id: "MISSING_PARTS", label: "Faltan piezas / llegó dañado", stems: ["missing", "falta", "damaged", "danad", "arrived", "llego"], solvable: true, fixCostPerUnit: 0.05 },
    ],
  },
  stopWords: [
    "a", "an", "and", "the", "of", "for", "with", "in", "on", "to", "by", "or",
    "de", "del", "la", "las", "el", "los", "y", "con", "para", "por", "en", "un", "una", "o",
  ],
};

export function assertValidAgentPolicy(p: AgentPolicy): void {
  const s = p.ppc.split.AUTO + p.ppc.split.BROAD + p.ppc.split.EXACT;
  if (Math.abs(s - 1) > 1e-9) throw new Error(`agent policy ${p.version}: PPC split sums to ${s}, expected 1`);
  if (p.cashFlow.depositShare < 0 || p.cashFlow.depositShare > 1) throw new Error("depositShare must be in [0,1]");
  for (const c of p.claims) new RegExp(c.pattern, "i");
}
