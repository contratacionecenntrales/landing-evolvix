/** Labels and formats for agent report metrics (keys are produced by the agents' tools). */
const LABELS: Record<string, string> = {
  gatekeeperScore: "Gatekeeper", gatekeeperScoreBase: "Gatekeeper (base)", negativeReviewShare: "Reseñas negativas",
  top10SearchVolume: "Búsquedas top 10", minPriceForKnockouts: "Precio mínimo (knockouts)", landedCost: "Landed cost",
  netMargin: "Margen neto", roi: "ROI", peakCashNeed: "Caja máxima del lote", bestQuoteLeadTimeDays: "Lead time",
  requirements: "Requisitos", blocking: "Bloqueos", pending: "Pendientes", safetyMentions: "Quejas de seguridad",
  titleChars: "Caracteres del título", keywordCoverage: "Cobertura keywords", backendBytes: "Bytes backend",
  breakEvenAcos: "ACOS equilibrio", expectedAcos: "ACOS esperado", launchBudget: "Presupuesto lanzamiento",
  dailyBudget: "Presupuesto diario", maxAffiliateCommission: "Comisión afiliado máx.", netProfit: "Beneficio/ud",
  maxUsdAppreciationPct: "Colchón USD", cashBreakEvenDay: "Día de recuperación",
};

const RATIO = /(margin|roi|acos|share|coverage|commission)$/i;
const MONEY = /(cost|cash|need|budget|price|profit)/i;

export function metricLabel(key: string): string {
  return LABELS[key] ?? key;
}

export function metricValue(key: string, v: number): string {
  if (RATIO.test(key)) return `${(v * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })} %`;
  if (/Pct$/.test(key)) return `${v.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %`;
  if (/Days$/.test(key)) return `${v} d`;
  if (/Day$/.test(key)) return `día ${v}`;
  if (MONEY.test(key)) return v.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return v.toLocaleString("es-ES", { maximumFractionDigits: 2 });
}
