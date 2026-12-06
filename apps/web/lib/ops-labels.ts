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
};

export const ALERT_STATUS_LABEL: Record<string, string> = { OPEN: "Nueva", ACKNOWLEDGED: "Vista", RESOLVED: "Resuelta" };

export const FEE_SOURCE_LABEL: Record<string, string> = {
  SP_API_FEES_ESTIMATE: "SP-API (Amazon)",
  TIKTOK_SETTLEMENTS: "Liquidaciones TikTok",
  TIKTOK_RATE_CARD: "Tabla TikTok",
  WALMART_RATE_CARD: "Tabla Walmart",
};

export const JOB_LABEL: Record<string, string> = { MARKETPLACE_SYNC: "Sincronización de marketplaces", DAILY_BRIEFING: "Briefing diario" };
export const RUN_STATUS_LABEL: Record<string, string> = { RUNNING: "En curso", SUCCEEDED: "Correcta", PARTIAL: "Parcial", FAILED: "Fallida" };
