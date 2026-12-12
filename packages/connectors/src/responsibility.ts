/**
 * Who owns each data source. Every manual upload is routed to its responsible agent:
 * the agent consumes that data in Phase 3 and is accountable for its freshness.
 */
export type AgentKind = "JARVIS" | "HUNTER" | "SOURCING" | "COMPLIANCE" | "LISTING" | "MEDIA_BUYER" | "CFO";

export interface AgentProfile {
  kind: AgentKind;
  name: string;
  role: string;
}

export const AGENTS: Record<AgentKind, AgentProfile> = {
  JARVIS: { kind: "JARVIS", name: "Jarvis", role: "Orquestador ejecutivo" },
  HUNTER: { kind: "HUNTER", name: "Agente Hunter", role: "Product Research & Data Science" },
  SOURCING: { kind: "SOURCING", name: "Agente Sourcing", role: "Supply Chain & Landed Cost" },
  COMPLIANCE: { kind: "COMPLIANCE", name: "Agente Compliance", role: "Legal US/EU" },
  LISTING: { kind: "LISTING", name: "Agente Listing", role: "SEO, CRO & contenido" },
  MEDIA_BUYER: { kind: "MEDIA_BUYER", name: "Agente Media Buyer", role: "PPC & TikTok Ads" },
  CFO: { kind: "CFO", name: "Agente CFO", role: "Unit Economics & caja" },
};
