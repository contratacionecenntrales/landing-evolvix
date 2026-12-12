export const ALERT_KIND_LABEL: Record<string, string> = {
  AMAZON_RETAIL_ENTERED: "Amazon Retail",
  UNDERCUT: "Precio por debajo",
  PRICE_DROP: "Caída de precio",
  BSR_WORSENED: "BSR empeora",
  OFFER_SURGE: "Más vendedores",
  FEE_INCREASE: "Suben tarifas",
  VERDICT_DOWNGRADE: "Baja el veredicto",
  MARGIN_BELOW_FLOOR: "Margen bajo mínimo",
  MARGIN_EROSION: "Erosión de margen",
  SYNC_FAILED: "Sincronización",
  FINALIST_LOST: "Pierde finalista",
  NEW_FINALIST: "Nuevo finalista",
  CUSHION_ERODED: "Colchón se estrecha",
  SCENARIO_BROKEN: "Rompe un escenario",
  CUSHION_THIN: "Colchón mínimo",
  SALES_READ_FAILED: "Lectura de ventas fallida",
};

export const ALERT_STATUS_LABEL: Record<string, string> = { OPEN: "Nueva", ACKNOWLEDGED: "Vista", RESOLVED: "Resuelta" };

export const FEE_SOURCE_LABEL: Record<string, string> = {
  SP_API_FEES_ESTIMATE: "SP-API (Amazon)",
  TIKTOK_SETTLEMENTS: "Liquidaciones TikTok",
  TIKTOK_RATE_CARD: "Tabla TikTok",
  WALMART_RATE_CARD: "Tabla Walmart",
};

export const JOB_LABEL: Record<string, string> = { MARKETPLACE_SYNC: "Sincronización de marketplaces", DAILY_BRIEFING: "Briefing diario", MARKET_STUDY: "Estudio de mercado Amazon", PORTFOLIO_WATCH: "Vigilancia de cartera bajo estrés", LAUNCH_SALES: "Ventas de los lanzamientos", COMPETITOR_WATCH: "Vigilancia de competidores" };

export const STUDY_CLASS_LABEL: Record<string, string> = {
  VIABLE: "Viable",
  MARGEN_INSUFICIENTE: "Margen insuficiente",
  AMAZON_RETAIL: "Amazon Retail",
  SIN_PRESENCIA: "No se vende",
  SIN_ECONOMIA: "Faltan costes",
  SIN_DATOS: "Sin datos",
};

/** Badge tone per classification (text colour classes of the design tokens). */
export const STUDY_CLASS_TONE: Record<string, string> = {
  VIABLE: "border-good text-good-text",
  MARGEN_INSUFICIENTE: "text-critical",
  AMAZON_RETAIL: "text-critical",
  SIN_PRESENCIA: "text-ink-2",
  SIN_ECONOMIA: "text-ink-2",
  SIN_DATOS: "text-critical",
};
export const RUN_STATUS_LABEL: Record<string, string> = { RUNNING: "En curso", SUCCEEDED: "Correcta", PARTIAL: "Parcial", FAILED: "Fallida" };

const WEEKDAY = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
/** «minute hour * * weekday» crons of the ops policy in words (anything else is shown as is). */
export function cronLabel(cron: string, tz: string): string {
  const m = /^(\d+) (\d+) \* \* (\d)$/.exec(cron.trim());
  if (!m) return `${cron} (${tz})`;
  return `Cada ${WEEKDAY[Number(m[3]) % 7]} a las ${m[2]!.padStart(2, "0")}:${m[1]!.padStart(2, "0")} (${tz})`;
}
