/** Client-safe labels (no server imports) for the Command Center. */
export const AGENT_LABEL: Record<string, string> = {
  JARVIS: "Jarvis", HUNTER: "Agente Hunter", SOURCING: "Agente Sourcing", COMPLIANCE: "Agente Compliance",
  LISTING: "Agente Listing", MEDIA_BUYER: "Agente Media Buyer", CFO: "Agente CFO",
};
export const DECISION_TEXT: Record<string, string> = { APPROVE: "Aprobar", REJECT: "Rechazar", HOLD: "En espera" };
export const TOOL_LABEL: Record<string, string> = {
  search_memory: "Memoria", find_products: "Buscar producto", get_evaluation: "Evaluación", delegate: "Delegar",
  propose_decision: "Propuesta", daily_briefing: "Briefing", pipeline_overview: "Pipeline", remember: "Recordar",
};
export const MEMORY_LABEL: Record<string, string> = {
  DECISION: "Decisión del CEO", RISK_CRITERIA: "Criterio de riesgo", PRODUCT_NOTE: "Nota de producto",
  SUPPLIER_NOTE: "Nota de proveedor", MARKET_INSIGHT: "Insight de mercado", CONVERSATION: "Conversación",
};
