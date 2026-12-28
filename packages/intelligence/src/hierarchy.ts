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
  department: "EXECUTIVE" | "MARKET_INTELLIGENCE" | "PRODUCT_SUPPLY" | "GROWTH" | "PLATFORM" | "IMPORT" | "LEGAL" | "TAX" | "SECTORS" | "LOGISTICS" | "QUALITY" | "MARKETING" | "DESIGN" | "MARKETS" | "MAINTENANCE";
  /** Sources or tools the agent works with. */
  scope: string[];
  /** Active in the V2 hierarchy (stage 1: market intelligence · stage 2: product & supply · stage 3: growth & launch). */
  swarm: boolean;
}

export const ORG: AgentNode[] = [
  { key: "JARVIS", name: "JARVIS", level: 3, role: "ORCHESTRATOR", title: "CEO Orchestrator · Sala de mando", reportsTo: null, department: "EXECUTIVE",
    scope: ["Executive Briefs", "objetivos de Evolvix Global", "decisiones del CEO"], swarm: true },

  { key: "HEAD_MARKET_INTEL", name: "Head of Market Intelligence & Viral Trends", level: 2, role: "MANAGER", title: "Agregación, cruce y filtrado de inteligencia de mercado",
    reportsTo: "JARVIS", department: "MARKET_INTELLIGENCE", scope: ["TikTok Shop", "Meta Ads Library", "Alibaba/1688", "Amazon/Walmart/Temu/AliExpress", "Helium 10", "Analista de vendedores"], swarm: true },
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

  // Mesa de lanzamiento (2026-12-10) · four departments working on the Director's plan 24/7: import & customs, brand & legal, tax, sectors
  { key: "HEAD_IMPORT", name: "Head of Import & Customs", level: 2, role: "MANAGER", title: "Aranceles, aduanas, trámites de importación y compras al proveedor",
    reportsTo: "PROJECT_DIRECTOR", department: "IMPORT", scope: ["Agente de Aranceles", "Agente de Aduanas y Trámites", "Agente de Compras", "Agente de Contacto con Proveedores"], swarm: false },
  { key: "HEAD_LEGAL", name: "Head of Brand & Legal", level: 2, role: "MANAGER", title: "Marca en la oficina del país donde se vende y Brand Registry",
    reportsTo: "PROJECT_DIRECTOR", department: "LEGAL", scope: ["Agente de Marca"], swarm: false },
  { key: "HEAD_TAX", name: "Head of Tax", level: 2, role: "MANAGER", title: "Impuestos en EE. UU. y España: sales tax, formularios, beneficio después de impuestos",
    reportsTo: "PROJECT_DIRECTOR", department: "TAX", scope: ["Agente de Impuestos"], swarm: false },
  { key: "HEAD_SECTORS", name: "Head of Sector Specialists", level: 2, role: "MANAGER", title: "Crea un especialista por cada sector del pipeline (normativa, categoría, devoluciones)",
    reportsTo: "PROJECT_DIRECTOR", department: "SECTORS", scope: ["un especialista por sector"], swarm: false },
  { key: "HEAD_LOGISTICS", name: "Head of Logistics", level: 2, role: "MANAGER", title: "Flete desde China, transitario, mercancía peligrosa y envío a los almacenes de Amazon",
    reportsTo: "PROJECT_DIRECTOR", department: "LOGISTICS", scope: ["Agente de Logística"], swarm: false },
  { key: "HEAD_QUALITY", name: "Head of Quality", level: 2, role: "MANAGER", title: "Muestras, defectos de la competencia que hay que corregir e inspección antes del envío",
    reportsTo: "PROJECT_DIRECTOR", department: "QUALITY", scope: ["Agente de Calidad"], swarm: false },

  // Estudio creativo (2026-12-12) · marketing and design of the launch: positioning, listing, creators; brand, gallery, packaging
  { key: "HEAD_MARKETING", name: "Director de Marketing", level: 2, role: "MANAGER", title: "Posicionamiento, listing en inglés, cupón, Vine, creadores y KPI del lanzamiento",
    reportsTo: "PROJECT_DIRECTOR", department: "MARKETING", scope: ["Estratega de marca", "Copywriter", "Agente de creadores y UGC"], swarm: false },
  { key: "HEAD_DESIGN", name: "Director de Diseño", level: 2, role: "MANAGER", title: "Identidad de marca, galería de 7 imágenes, A+, vídeo y packaging",
    reportsTo: "PROJECT_DIRECTOR", department: "DESIGN", scope: ["Diseñador de marca", "Diseñador de listing", "Diseñador de packaging"], swarm: false },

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
  // works every day inside the autopilot and after every Xray upload (not a swarm scout)
  { key: "SELLER_ANALYST", name: "Analista de vendedores", level: 1, role: "ANALYST", title: "Quién vende, quién es nuevo, en qué invierte, qué le funciona y qué no, y qué nichos y productos tienen más competencia",
    reportsTo: "HEAD_MARKET_INTEL", department: "MARKET_INTELLIGENCE", scope: ["Xray (todas las subidas)", "Meta Ads", "TikTok Shop", "escáner de catálogo"], swarm: false },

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

  // Equipos por mercado (2026-12-21; el CEO: «muchos agentes por mercados investigando 24/7») · one squad per country:
  // its lead + the four scouts of the swarm (TikTok, Meta, Alibaba/1688, arbitrage) on a mission restricted to its market
  { key: "HEAD_MARKETS", name: "Head of Market Research", level: 2, role: "MANAGER", title: "Un equipo de investigación por país, 24/7; EE. UU. y Portugal cada 2 h, el resto cada 8 h",
    reportsTo: "JARVIS", department: "MARKETS", scope: ["Equipo EE. UU.", "Equipo Portugal", "Equipo Reino Unido", "Equipo España", "Equipo Alemania", "Equipo Francia", "Equipo Italia"], swarm: false },
  { key: "SQUAD_US", name: "Equipo Estados Unidos", level: 1, role: "SCOUT", title: "Mercado foco · Misión del enjambre solo en Estados Unidos: TikTok Shop, Meta Ads, fábricas y arbitraje",
    reportsTo: "HEAD_MARKETS", department: "MARKETS", scope: ["scouts en US"], swarm: false },
  { key: "SQUAD_PT", name: "Equipo Portugal", level: 1, role: "SCOUT", title: "Mercado foco · Misión del enjambre solo en Portugal: TikTok Shop, Meta Ads, fábricas y arbitraje",
    reportsTo: "HEAD_MARKETS", department: "MARKETS", scope: ["scouts en ES (amazon.es)"], swarm: false },
  { key: "SQUAD_UK", name: "Equipo Reino Unido", level: 1, role: "SCOUT", title: "Misión del enjambre solo en Reino Unido: TikTok Shop, Meta Ads, fábricas y arbitraje",
    reportsTo: "HEAD_MARKETS", department: "MARKETS", scope: ["scouts en UK"], swarm: false },
  { key: "SQUAD_ES", name: "Equipo España", level: 1, role: "SCOUT", title: "Misión del enjambre solo en España: TikTok Shop, Meta Ads, fábricas y arbitraje",
    reportsTo: "HEAD_MARKETS", department: "MARKETS", scope: ["scouts en ES"], swarm: false },
  { key: "SQUAD_DE", name: "Equipo Alemania", level: 1, role: "SCOUT", title: "Misión del enjambre solo en Alemania: TikTok Shop, Meta Ads, fábricas y arbitraje",
    reportsTo: "HEAD_MARKETS", department: "MARKETS", scope: ["scouts en DE"], swarm: false },
  { key: "SQUAD_FR", name: "Equipo Francia", level: 1, role: "SCOUT", title: "Misión del enjambre solo en Francia: TikTok Shop, Meta Ads, fábricas y arbitraje",
    reportsTo: "HEAD_MARKETS", department: "MARKETS", scope: ["scouts en FR"], swarm: false },
  { key: "SQUAD_IT", name: "Equipo Italia", level: 1, role: "SCOUT", title: "Misión del enjambre solo en Italia: TikTok Shop, Meta Ads, fábricas y arbitraje",
    reportsTo: "HEAD_MARKETS", department: "MARKETS", scope: ["scouts en IT"], swarm: false },

  // Agentes de mantenimiento (2026-12-21) · keep keys and connections working 24/7 without anyone asking
  { key: "HEAD_MAINTENANCE", name: "Head of Maintenance", level: 2, role: "MANAGER", title: "Claves, conexiones, formato de los datos y salud del servidor, cada 5 min",
    reportsTo: "JARVIS", department: "MAINTENANCE", scope: ["Agente de Claves", "Agente de Conexiones", "Agente de Arranque", "Vigía del worker"], swarm: false },
  { key: "MAINT_KEYS", name: "Agente de Claves", level: 1, role: "ANALYST", title: "Aplica las claves del panel en la web y el worker cada 30 s; avisa de las que no puede leer",
    reportsTo: "HEAD_MAINTENANCE", department: "MAINTENANCE", scope: ["panel de claves (cifrado AES-256-GCM)"], swarm: false },
  { key: "MAINT_CONNECTIONS", name: "Agente de Conexiones", level: 1, role: "ANALYST", title: "Comprueba cada fuente al cambiar sus claves, cada 6 h y reintenta las que fallan cada hora",
    reportsTo: "HEAD_MAINTENANCE", department: "MAINTENANCE", scope: ["probeConnection (solo lectura)"], swarm: false },
  { key: "MAINT_READINESS", name: "Agente de Arranque", level: 1, role: "ANALYST", title: "Pide una muestra real a cada fuente que responde y compara el formato cada 24 h",
    reportsTo: "HEAD_MAINTENANCE", department: "MAINTENANCE", scope: ["runReadiness"], swarm: false },
  { key: "MAINT_HEARTBEAT", name: "Vigía del worker", level: 1, role: "ANALYST", title: "Latido del worker cada minuto; aviso externo si cae (cron del servidor y /api/health)",
    reportsTo: "HEAD_MAINTENANCE", department: "MAINTENANCE", scope: ["WorkerHeartbeat"], swarm: false },

  { key: "TARIFF_AGENT", name: "Agente de Aranceles", level: 1, role: "ANALYST", title: "Valor en aduana, arancel total, colchón arancelario y estrés del lote (+10/+25/+50 pp)",
    reportsTo: "HEAD_IMPORT", department: "IMPORT", scope: ["unit economics del Gatekeeper", "aranceles de la evaluación"], swarm: false },
  { key: "CUSTOMS_AGENT", name: "Agente de Aduanas y Trámites de Importación", level: 1, role: "ANALYST", title: "Importador (IOR), agente de aduanas, fianza, ISF 10+2, documentos y envío a FBA con fechas",
    reportsTo: "HEAD_IMPORT", department: "IMPORT", scope: ["calendario del plan", "trámites CBP"], swarm: false },
  { key: "PURCHASING_AGENT", name: "Agente de Compras (proveedor y pedido mínimo)", level: 1, role: "ANALYST", title: "Pedido mínimo, precio por tramos y condiciones de pago; mensaje al proveedor preparado",
    reportsTo: "HEAD_IMPORT", department: "IMPORT", scope: ["cotización", "lote del plan"], swarm: false },
  { key: "SUPPLIER_OUTREACH", name: "Agente de Contacto con Proveedores", level: 1, role: "ANALYST", title: "Elige las fábricas de Alibaba y 1688 del radar, les pide cotización, hace el seguimiento y lee sus respuestas; muestras por AliExpress",
    reportsTo: "HEAD_IMPORT", department: "IMPORT", scope: ["Alibaba", "1688", "AliExpress", "solicitud de cotización"], swarm: false },
  { key: "TRADEMARK_AGENT", name: "Agente de Marca", level: 1, role: "ANALYST", title: "Búsqueda del nombre, clase de Niza, solicitud (USPTO en EE. UU.) y Brand Registry",
    reportsTo: "HEAD_LEGAL", department: "LEGAL", scope: ["oficina del país", "Brand Registry"], swarm: false },
  { key: "TAX_AGENT", name: "Agente de Impuestos (EE. UU. y España)", level: 1, role: "ANALYST", title: "Sales tax, W-8BEN-E, convenio España–EE. UU. y beneficio después de impuestos",
    reportsTo: "HEAD_TAX", department: "TAX", scope: ["escenarios del plan", "tipo de referencia"], swarm: false },
  { key: "FREIGHT_AGENT", name: "Agente de Logística (transitario y envío a FBA)", level: 1, role: "ANALYST", title: "Volumen y peso del lote, grupaje o contenedor, reserva del flete, mercancía peligrosa y envío a FBA",
    reportsTo: "HEAD_LOGISTICS", department: "LOGISTICS", scope: ["medidas del producto", "cotización de flete", "calendario del plan"], swarm: false },
  { key: "QUALITY_AGENT", name: "Agente de Calidad (muestras e inspección)", level: 1, role: "ANALYST", title: "Lista de las muestras con los defectos de las reseñas de la competencia e inspección AQL del lote",
    reportsTo: "HEAD_QUALITY", department: "QUALITY", scope: ["reseñas 1-3★ (M08)", "ANSI/ASQ Z1.4"], swarm: false },

  { key: "BRAND_STRATEGIST", name: "Estratega de marca", level: 1, role: "ANALYST", title: "Posiciona sobre los defectos de la competencia que la fábrica corrige; precio frente al top 10",
    reportsTo: "HEAD_MARKETING", department: "MARKETING", scope: ["reseñas 1-3★ (M08)", "Xray top 10", "plan del Director"], swarm: false },
  { key: "COPYWRITER", name: "Copywriter (listing en inglés)", level: 1, role: "ANALYST", title: "Título, 5 bullets, descripción y backend con las keywords que venden, dentro de los límites de Amazon",
    reportsTo: "HEAD_MARKETING", department: "MARKETING", scope: ["Cerebro", "Magnet", "certificados obtenidos"], swarm: false },
  { key: "CREATOR_MANAGER", name: "Agente de creadores y UGC", level: 1, role: "ANALYST", title: "Creadores de TikTok, muestras, comisión de afiliado y vídeos que pasan a anuncios",
    reportsTo: "HEAD_MARKETING", department: "MARKETING", scope: ["demostrabilidad 3 s", "comisión de afiliado"], swarm: false },
  { key: "BRAND_DESIGNER", name: "Diseñador de marca", level: 1, role: "ANALYST", title: "Paleta del sector, tipografía, brief del logo y del nombre",
    reportsTo: "HEAD_DESIGN", department: "DESIGN", scope: ["Arquitecto de marcas", "Agente de Marca"], swarm: false },
  { key: "LISTING_DESIGNER", name: "Diseñador de listing (galería, A+ y vídeo)", level: 1, role: "ANALYST", title: "7 imágenes con las medidas reales y las normas de Amazon, 5 módulos A+ y vídeo de 30 s",
    reportsTo: "HEAD_DESIGN", department: "DESIGN", scope: ["medidas del producto", "promesas del listing"], swarm: false },
  { key: "PACKAGING_DESIGNER", name: "Diseñador de packaging", level: 1, role: "ANALYST", title: "Caja con holgura, marcado de origen, etiqueta FNSKU y tarjeta de bienvenida",
    reportsTo: "HEAD_DESIGN", department: "DESIGN", scope: ["medidas del producto", "normas FBA"], swarm: false },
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
