/**
 * The organisation chart (3 levels). Source of truth in code; `AgentHierarchy` mirrors it for the UI.
 * Level 1 reports to level 2, level 2 to Jarvis (level 3). Jarvis only reads Executive Briefs.
 */
export type AgentRole = "ORCHESTRATOR" | "MANAGER" | "SCOUT" | "ANALYST";

export interface AgentNode {
  key: string;
  name: string;
  level: 1 | 2 | 3;
  role: AgentRole;
  title: string;
  reportsTo: string | null;
  department: "EXECUTIVE" | "MARKET_INTELLIGENCE" | "PRODUCT_SUPPLY" | "GROWTH" | "PLATFORM";
  /** Sources or tools the agent works with. */
  scope: string[];
  /** Active in the V2 hierarchy (stage 1: market intelligence · stage 2: product & supply · stage 3: growth & launch). */
  swarm: boolean;
}

export const ORG: AgentNode[] = [
  { key: "JARVIS", name: "JARVIS", level: 3, role: "ORCHESTRATOR", title: "CEO Orchestrator · Sala de mando", reportsTo: null, department: "EXECUTIVE",
    scope: ["Executive Briefs", "objetivos de Evolvix Global", "decisiones del CEO"], swarm: true },

  { key: "HEAD_MARKET_INTEL", name: "Head of Market Intelligence & Viral Trends", level: 2, role: "MANAGER", title: "Agregación, cruce y filtrado de inteligencia de mercado",
    reportsTo: "JARVIS", department: "MARKET_INTELLIGENCE", scope: ["TikTok Shop", "Meta Ads Library", "Alibaba/1688", "Amazon/Walmart/Temu/AliExpress", "Helium 10"], swarm: true },
  { key: "HEAD_PRODUCT_SUPPLY", name: "Head of Product & Supply Chain", level: 2, role: "MANAGER", title: "Sourcing, unit economics y compliance",
    reportsTo: "JARVIS", department: "PRODUCT_SUPPLY", scope: ["Agente Sourcing", "Agente CFO", "Agente Compliance"], swarm: true },
  { key: "HEAD_GROWTH", name: "Head of Growth & Launch", level: 2, role: "MANAGER", title: "Listing/CRO y adquisición",
    reportsTo: "JARVIS", department: "GROWTH", scope: ["Agente Listing", "Agente Media Buyer"], swarm: true },
  // F17 · works day and night inside the autopilot (not in swarm missions): results and the health of the platform
  { key: "HEAD_PLATFORM", name: "Head of Platform & Results", level: 2, role: "MANAGER", title: "Top 5 diario, marcas por sector, salud de la plataforma y competencia (24/7)",
    reportsTo: "JARVIS", department: "PLATFORM", scope: ["Analista Top 5", "Arquitecto de marcas", "Auditor de plataforma", "Vigía de competencia"], swarm: false },
  // Director de Proyecto · the success of the first investment (product budget + PPC apart): product, lot, dates, money, action plan
  { key: "PROJECT_DIRECTOR", name: "Director de Proyecto", level: 2, role: "MANAGER", title: "Plan de la primera inversión: producto, lote desde China, plazos, PPC aparte, beneficio y KPI",
    reportsTo: "JARVIS", department: "EXECUTIVE", scope: ["Top 5", "unit economics del lote", "plan PPC", "caja día a día", "plan de acción"], swarm: false },

  { key: "SCOUT_TIKTOK", name: "TikTok Shop & Viral Spy", level: 1, role: "SCOUT", title: "Productos explosivos, afiliados, creadores y hooks (US, UK, ES, DE)",
    reportsTo: "HEAD_MARKET_INTEL", department: "MARKET_INTELLIGENCE", scope: ["TikTok Shop (scraper)"], swarm: true },
  { key: "SCOUT_META", name: "Meta Ads Library Spy", level: 1, role: "SCOUT", title: "Creatividades ganadoras: longevidad, ángulos, ofertas y embudos (US + EU)",
    reportsTo: "HEAD_MARKET_INTEL", department: "MARKET_INTELLIGENCE", scope: ["Meta Graph ads_archive (EU)", "Ad Library (scraper, US/UK)"], swarm: true },
  { key: "SCOUT_FACTORY", name: "Alibaba & 1688 Factory Radar", level: 1, role: "SCOUT", title: "Novedades de fábrica, MOQ, FOB/EXW, OEM y tiempos de producción",
    reportsTo: "HEAD_MARKET_INTEL", department: "MARKET_INTELLIGENCE", scope: ["Alibaba.com", "1688.com"], swarm: true },
  { key: "SCOUT_ARBITRAGE", name: "Cross-Marketplace Arbitrage", level: 1, role: "SCOUT", title: "Brechas US ↔ EU entre Amazon, Walmart, Temu, AliExpress y TikTok Shop",
    reportsTo: "HEAD_MARKET_INTEL", department: "MARKET_INTELLIGENCE", scope: ["SP-API (6 Amazon)", "Walmart API", "Temu/AliExpress (scraper)"], swarm: true },
  { key: "HUNTER", name: "Agente Hunter", level: 1, role: "ANALYST", title: "Helium 10 (Xray, Black Box) y validación de 12 puntos",
    reportsTo: "HEAD_MARKET_INTEL", department: "MARKET_INTELLIGENCE", scope: ["Helium 10", "Gatekeeper"], swarm: true },

  { key: "SOURCING", name: "Agente Sourcing", level: 1, role: "ANALYST", title: "Supply chain y landed cost", reportsTo: "HEAD_PRODUCT_SUPPLY", department: "PRODUCT_SUPPLY", scope: ["cotizaciones", "landed cost"], swarm: true },
  { key: "CFO", name: "Agente CFO", level: 1, role: "ANALYST", title: "Unit economics y caja", reportsTo: "HEAD_PRODUCT_SUPPLY", department: "PRODUCT_SUPPLY", scope: ["Gatekeeper", "cash flow"], swarm: true },
  { key: "COMPLIANCE", name: "Agente Compliance", level: 1, role: "ANALYST", title: "Legal US/EU", reportsTo: "HEAD_PRODUCT_SUPPLY", department: "PRODUCT_SUPPLY", scope: ["FDA/CPSC/CE/GPSR"], swarm: true },
  { key: "LISTING", name: "Agente Listing", level: 1, role: "ANALYST", title: "SEO, CRO y contenido", reportsTo: "HEAD_GROWTH", department: "GROWTH", scope: ["Cerebro", "Magnet"], swarm: true },
  { key: "MEDIA_BUYER", name: "Agente Media Buyer", level: 1, role: "ANALYST", title: "PPC y TikTok Ads", reportsTo: "HEAD_GROWTH", department: "GROWTH", scope: ["PPC", "creatividades"], swarm: true },

  { key: "WINNERS_ANALYST", name: "Analista Top 5", level: 1, role: "ANALYST", title: "Cada día, como mucho 5 productos que superan todos los filtros con colchón (estrés, competencia, alertas)",
    reportsTo: "HEAD_PLATFORM", department: "PLATFORM", scope: ["evaluatePortfolio", "M02 competencia", "alertas de mercado"], swarm: false },
  { key: "BRAND_ARCHITECT", name: "Arquitecto de marcas", level: 1, role: "ANALYST", title: "Agrupa los ganadores en marcas por sector y sub-nicho; pide las misiones que faltan",
    reportsTo: "HEAD_PLATFORM", department: "PLATFORM", scope: ["Top 5", "productos aprobados", "rotación del piloto"], swarm: false },
  { key: "PLATFORM_AUDITOR", name: "Auditor de plataforma", level: 1, role: "ANALYST", title: "Mejora continua cada 15 min: fallos, contratos de datos, sesgo de previsión",
    reportsTo: "HEAD_PLATFORM", department: "PLATFORM", scope: ["auditImprovements", "agente de código (6 h)"], swarm: false },
  { key: "COMPETITION_WATCH", name: "Vigía de competencia", level: 1, role: "ANALYST", title: "Sincronización cada 6 h y vigilancia semanal bajo estrés: Amazon Retail, precios, vendedores",
    reportsTo: "HEAD_PLATFORM", department: "PLATFORM", scope: ["SP-API / TikTok / Walmart", "portfolio-watch"], swarm: false },
];

export const MISSION_SCOUTS = ["SCOUT_TIKTOK", "SCOUT_META", "SCOUT_FACTORY", "SCOUT_ARBITRAGE", "HUNTER"] as const;
export type MissionScout = (typeof MISSION_SCOUTS)[number];

export function agentNode(key: string): AgentNode {
  const n = ORG.find((a) => a.key === key);
  if (!n) throw new Error(`Agente desconocido: ${key}`);
  return n;
}

export function subordinates(key: string): AgentNode[] {
  return ORG.filter((a) => a.reportsTo === key);
}
