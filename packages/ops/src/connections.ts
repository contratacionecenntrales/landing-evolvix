/**
 * Conexiones (F10): every external source the system can use, what it needs, what it unlocks for finding
 * winning products and how to open it. Pure: status is computed from the environment's variable NAMES
 * (values are never returned, logged or stored). Order = priority for the CEO.
 */

export type ConnectionKey =
  | "HELIUM10" | "AMAZON_NA" | "AMAZON_EU" | "OPENAI" | "APIFY" | "META_ADS" | "BRIGHTDATA"
  | "TIKTOK_SHOP" | "AMAZON_ADS" | "TIKTOK_ADS" | "WALMART" | "EBAY" | "ETSY" | "EMBEDDINGS" | "WEBHOOK";

export type ConnectionCategory = "Datos de mercado" | "Búsqueda de productos" | "Inteligencia artificial" | "Operación";
export type ProbeKind = "LWA" | "ADS" | "TIKTOK_ADS" | "WALMART" | "EBAY" | "ETSY" | "TIKTOK" | "APIFY" | "META" | "OPENAI" | "EMBEDDINGS" | null;

/** Every group must be satisfied; a group is satisfied when ANY of its variables is set. */
type Requirement = { anyOf: string[]; label?: string };

export interface ConnectionDef {
  key: ConnectionKey;
  name: string;
  category: ConnectionCategory;
  priority: number;
  /** What it brings to the search for winners (Spanish, for the CEO). */
  unlocks: string;
  requires: Requirement[];
  optional?: string[];
  /** Variables of which at least one is needed for the source to be useful (e.g. one Apify actor). */
  atLeastOne?: { vars: string[]; label: string };
  /** Manual source (no API): ready when data has been uploaded. */
  manual?: boolean;
  probe: ProbeKind;
  /** Why there is no automatic check, when there is none. */
  noProbeReason?: string;
  signup: string;
  guide: string[];
}

const APIFY_ACTORS = ["APIFY_TIKTOK_SHOP_ACTOR", "APIFY_META_ADS_ACTOR", "APIFY_ALIBABA_ACTOR", "APIFY_1688_ACTOR", "APIFY_TEMU_ACTOR", "APIFY_ALIEXPRESS_ACTOR", "APIFY_AMAZON_REVIEWS_ACTOR"];

export const CONNECTIONS: ConnectionDef[] = [
  {
    key: "HELIUM10", name: "Helium 10", category: "Datos de mercado", priority: 1, manual: true, probe: null,
    noProbeReason: "Sin API pública: los informes se suben a mano y cada archivo se valida fila a fila.",
    unlocks: "Competencia real del top 10 de Amazon (Xray), keywords con volumen y CPC (Cerebro, Magnet) y nichos con demanda (Black Box): la base del filtro de 12 puntos.",
    requires: [],
    signup: "https://www.helium10.com",
    guide: [
      "Crea la cuenta en Helium 10 con un plan que incluya Xray, Cerebro, Magnet y Black Box.",
      "Para cada nicho: abre la búsqueda en Amazon, ejecuta Xray y exporta en CSV (XLSX no está soportado).",
      "Exporta Cerebro y Magnet de las keywords principales, y Black Box si buscas nichos nuevos.",
      "En «Nichos e importaciones» crea el nicho (sin la palabra SANDBOX) y sube cada archivo a su casilla.",
    ],
  },
  {
    key: "AMAZON_NA", name: "Amazon SP-API · EE. UU.", category: "Datos de mercado", priority: 2, probe: "LWA",
    unlocks: "Precio real de la Buy Box, número de vendedores, presencia de Amazon Retail, BSR y tarifas FBA y de comisión exactas (getMyFeesEstimate) en Amazon US.",
    requires: [{ anyOf: ["SPAPI_LWA_CLIENT_ID"] }, { anyOf: ["SPAPI_LWA_CLIENT_SECRET"] }, { anyOf: ["SPAPI_REFRESH_TOKEN_NA"] }],
    signup: "https://sellercentral.amazon.com",
    guide: [
      "Abre una cuenta de vendedor Profesional en Seller Central (EE. UU.). Amazon verifica identidad y empresa: puede tardar días, conviene empezar ya.",
      "En Seller Central → Aplicaciones y servicios → Desarrollar aplicaciones, regístrate como desarrollador privado (solo para tu propia cuenta) y completa el perfil.",
      "Crea una aplicación SP-API con los roles de catálogo/listados y de precios.",
      "Copia el LWA Client ID y el Client Secret de la aplicación → SPAPI_LWA_CLIENT_ID y SPAPI_LWA_CLIENT_SECRET.",
      "Autoriza la aplicación en tu propia cuenta (self-authorization) y copia el refresh token → SPAPI_REFRESH_TOKEN_NA.",
    ],
  },
  {
    key: "OPENAI", name: "API de OpenAI (agentes y Jarvis)", category: "Inteligencia artificial", priority: 3, probe: "OPENAI",
    unlocks: "Los 6 agentes, los Managers y Jarvis razonan sobre cada caso en lugar de seguir los guiones fijos de demostración; las cifras siguen saliendo de las herramientas deterministas.",
    requires: [{ anyOf: ["EVOLVIX_LLM_MODEL"], label: "EVOLVIX_LLM_MODEL (id del modelo de chat)" }, { anyOf: ["OPENAI_API_KEY", "ANTHROPIC_API_KEY"], label: "OPENAI_API_KEY (clave de un proyecto de OpenAI)" }],
    optional: ["OPENAI_PROJECT_ID", "OPENAI_ORG_ID", "OPENAI_BASE_URL", "EVOLVIX_LLM_REASONING"],
    signup: "https://platform.openai.com",
    guide: [
      "Entra en platform.openai.com con la cuenta de la empresa, añade un método de pago y fija un límite de gasto mensual en Billing → Limits.",
      "Crea un proyecto para Evolvix (Settings → Projects) y, dentro, una API key → OPENAI_API_KEY. La clave va solo en el servidor (.env.production), nunca en el chat.",
      "Elige un modelo de chat con llamadas a funciones (function calling) disponible en tu proyecto y pon su id exacto en EVOLVIX_LLM_MODEL (el código no fija ninguno).",
      "Si es un modelo de razonamiento, añade EVOLVIX_LLM_REASONING=on para que cada agente use su nivel de esfuerzo.",
    ],
  },
  {
    key: "APIFY", name: "Apify (scrapers del enjambre)", category: "Búsqueda de productos", priority: 4, probe: "APIFY",
    unlocks: "El enjambre busca de verdad: productos virales y ventas diarias de TikTok Shop, anuncios comerciales de EE. UU. en Meta, fábricas de Alibaba/1688 y precios de Temu y AliExpress.",
    requires: [{ anyOf: ["APIFY_TOKEN"] }],
    atLeastOne: { vars: APIFY_ACTORS, label: "al menos un actor (APIFY_TIKTOK_SHOP_ACTOR, APIFY_META_ADS_ACTOR…)" },
    optional: APIFY_ACTORS,
    signup: "https://apify.com",
    guide: [
      "Crea la cuenta en Apify y copia el token personal (Settings → API & Integrations) → APIFY_TOKEN.",
      "En Apify Store elige un actor por fuente (TikTok Shop, Meta Ad Library, Alibaba, 1688, Temu, AliExpress) y pon su id «usuario/actor» en APIFY_<FUENTE>_ACTOR.",
      "Si el actor pide otro formato de entrada, define APIFY_<FUENTE>_INPUT con los marcadores {{query}}, {{country}} y {{maxItems}}.",
      "Lanza una misión de prueba: el contrato de datos valida la primera respuesta campo a campo y, si el actor nombra distinto un campo, la fuente falla con el campo exacto.",
    ],
  },
  {
    key: "AMAZON_EU", name: "Amazon SP-API · Europa", category: "Datos de mercado", priority: 5, probe: "LWA",
    unlocks: "Lo mismo que en EE. UU. para Amazon UK, DE, FR, IT y ES: el estudio de los 6 Amazon y las brechas de arbitraje EE. UU. ↔ UE.",
    requires: [{ anyOf: ["SPAPI_LWA_CLIENT_ID"] }, { anyOf: ["SPAPI_LWA_CLIENT_SECRET"] }, { anyOf: ["SPAPI_REFRESH_TOKEN_EU"] }],
    signup: "https://sellercentral-europe.amazon.com",
    guide: [
      "Abre (o vincula) la cuenta de vendedor de Europa en Seller Central Europa.",
      "Autoriza la misma aplicación SP-API en la cuenta europea y copia su refresh token → SPAPI_REFRESH_TOKEN_EU.",
    ],
  },
  {
    key: "META_ADS", name: "Meta Ad Library API (UE)", category: "Búsqueda de productos", priority: 6, probe: "META",
    unlocks: "Anuncios comerciales activos en la UE desde la API oficial (longevidad = señal de rentabilidad). En EE. UU. la API solo da anuncios políticos: allí se usa el actor de Apify.",
    requires: [{ anyOf: ["META_ADS_ACCESS_TOKEN"] }],
    signup: "https://developers.facebook.com",
    guide: [
      "Crea una app en Meta for Developers y confirma tu identidad para el acceso a la Ad Library API.",
      "Genera un token de acceso con permiso para la Ad Library → META_ADS_ACCESS_TOKEN. Los tokens de usuario caducan: renuévalo o usa uno de larga duración.",
    ],
  },
  {
    key: "BRIGHTDATA", name: "Bright Data (alternativa para Alibaba)", category: "Búsqueda de productos", priority: 7, probe: null,
    noProbeReason: "Sin comprobación automática: se valida en la primera misión con el contrato de datos de las fábricas.",
    unlocks: "Fuente alternativa del radar de fábricas de Alibaba (INTEL_FACTORY_PROVIDER=BRIGHTDATA) si el actor de Apify no es fiable.",
    requires: [{ anyOf: ["BRIGHTDATA_TOKEN"] }, { anyOf: ["BRIGHTDATA_ALIBABA_DATASET"] }],
    optional: ["INTEL_FACTORY_PROVIDER"],
    signup: "https://brightdata.com",
    guide: [
      "Crea la cuenta en Bright Data, genera un token de API → BRIGHTDATA_TOKEN.",
      "Elige el dataset/scraper de Alibaba y pon su id → BRIGHTDATA_ALIBABA_DATASET; INTEL_FACTORY_PROVIDER=BRIGHTDATA para usarlo.",
    ],
  },
  {
    key: "TIKTOK_SHOP", name: "TikTok Shop Partner API", category: "Operación", priority: 8, probe: "TIKTOK",
    unlocks: "Cuando vendas en TikTok Shop: precio y estado de tus productos y las comisiones efectivas de tus liquidaciones (sustituyen a la tabla publicada).",
    requires: [{ anyOf: ["TIKTOK_SHOP_APP_KEY"] }, { anyOf: ["TIKTOK_SHOP_APP_SECRET"] }, { anyOf: ["TIKTOK_SHOP_ACCESS_TOKEN", "TIKTOK_SHOP_REFRESH_TOKEN"], label: "TIKTOK_SHOP_ACCESS_TOKEN o TIKTOK_SHOP_REFRESH_TOKEN" }],
    optional: ["TIKTOK_SHOP_CIPHER"],
    signup: "https://partner.tiktokshop.com",
    guide: [
      "Abre la tienda en TikTok Shop Seller Center (EE. UU. o UK).",
      "En TikTok Shop Partner Center crea una app propia y copia App Key y App Secret.",
      "Autoriza la app en tu tienda y copia el refresh token (se renueva solo) → TIKTOK_SHOP_REFRESH_TOKEN.",
      "Con la primera liquidación real el contrato de datos comprueba los nombres de campo de Finance.",
    ],
  },
  {
    key: "AMAZON_ADS", name: "Amazon Ads API (publicidad)", category: "Operación", priority: 9, probe: "ADS",
    unlocks: "Cuando vendas en Amazon: gasto y ventas de Sponsored Products de cada lanzamiento → ACOS y TACoS reales sin teclear en los resultados que alimentan la calibración.",
    requires: [
      { anyOf: ["AMAZON_ADS_CLIENT_ID"] }, { anyOf: ["AMAZON_ADS_CLIENT_SECRET"] },
      { anyOf: ["AMAZON_ADS_REFRESH_TOKEN_NA", "AMAZON_ADS_REFRESH_TOKEN_EU"], label: "AMAZON_ADS_REFRESH_TOKEN_NA o AMAZON_ADS_REFRESH_TOKEN_EU" },
    ],
    signup: "https://advertising.amazon.com/API/docs/en-us/guides/onboarding/overview",
    guide: [
      "Necesitas campañas de Sponsored Products activas en tu cuenta de vendedor (Campaign Manager).",
      "Crea una aplicación Login with Amazon (developer.amazon.com) y solicita acceso a la Amazon Ads API para ella; Amazon lo aprueba por aplicación.",
      "Copia el Client ID y el Client Secret de esa aplicación → AMAZON_ADS_CLIENT_ID y AMAZON_ADS_CLIENT_SECRET (no son los de SP-API).",
      "Autoriza la aplicación con la cuenta de anunciante (alcance advertising::campaign_management) y copia el refresh token de cada región → AMAZON_ADS_REFRESH_TOKEN_NA (EE. UU.) y/o AMAZON_ADS_REFRESH_TOKEN_EU (UK y UE).",
      "Pulsa «Probar»: lista tus perfiles de anunciante; cada marketplace con lanzamientos necesita el suyo.",
    ],
  },
  {
    key: "TIKTOK_ADS", name: "TikTok API for Business (publicidad)", category: "Operación", priority: 10, probe: "TIKTOK_ADS",
    unlocks: "Cuando vendas en TikTok Shop: gasto de las campañas de cada producto → TACoS y ACOS de TikTok sin teclear en los resultados que alimentan la calibración.",
    requires: [{ anyOf: ["TIKTOK_ADS_ACCESS_TOKEN"] }, { anyOf: ["TIKTOK_ADS_ADVERTISER_ID"] }],
    signup: "https://business-api.tiktok.com/portal/docs",
    guide: [
      "Crea una app en TikTok API for Business (business-api.tiktok.com) con permiso de lectura de informes (Reporting) y anunciante.",
      "Autoriza la app con tu cuenta de TikTok Ads Manager y copia el token de acceso de larga duración → TIKTOK_ADS_ACCESS_TOKEN.",
      "Copia el id de la cuenta publicitaria (Ads Manager → Configuración de la cuenta) → TIKTOK_ADS_ADVERTISER_ID.",
      "Pon el id del producto de TikTok Shop en el nombre de sus campañas (p. ej. «GMV Max · 1729… · contenedores»): así el sistema sabe qué gasto es de cada producto.",
      "Pulsa «Probar»: lee la moneda y la zona horaria del anunciante.",
    ],
  },
  {
    key: "WALMART", name: "Walmart Marketplace API", category: "Operación", priority: 11, probe: "WALMART",
    unlocks: "Precio, reseñas y vendedores de Walmart para la Market Matrix y el arbitraje.",
    requires: [{ anyOf: ["WALMART_CLIENT_ID"] }, { anyOf: ["WALMART_CLIENT_SECRET"] }],
    signup: "https://seller.walmart.com",
    guide: [
      "Solicita la aprobación como vendedor en Walmart Marketplace (requiere empresa con historial en marketplaces).",
      "En el Developer Portal genera Client ID y Client Secret de producción → WALMART_CLIENT_ID y WALMART_CLIENT_SECRET.",
    ],
  },
  {
    key: "EBAY", name: "eBay Browse API", category: "Búsqueda de productos", priority: 11, probe: "EBAY",
    unlocks: "Fichas de eBay en el escáner de catálogo: precio, envío, país de origen (los revendedores chinos marcan el precio de origen) y vendedor.",
    requires: [{ anyOf: ["EBAY_CLIENT_ID"] }, { anyOf: ["EBAY_CLIENT_SECRET"] }],
    signup: "https://developer.ebay.com",
    guide: [
      "Crea una cuenta en eBay Developers Program y una app (keyset de Production).",
      "App ID (Client ID) → EBAY_CLIENT_ID; Cert ID (Client Secret) → EBAY_CLIENT_SECRET. Basta el token de aplicación (scope público): no hace falta vender en eBay.",
    ],
  },
  {
    key: "ETSY", name: "Etsy Open API v3", category: "Búsqueda de productos", priority: 11, probe: "ETSY",
    unlocks: "Fichas de Etsy en el escáner de catálogo: precio, favoritos (su señal de demanda) y versiones personalizables (diferenciación).",
    requires: [{ anyOf: ["ETSY_API_KEY"] }],
    signup: "https://www.etsy.com/developers",
    guide: [
      "Registra una app en Etsy Developers (uso personal basta para leer fichas públicas).",
      "La keystring de la app → ETSY_API_KEY. Si Etsy te pide el formato «keystring:secreto», ponlo así.",
    ],
  },
  {
    key: "EMBEDDINGS", name: "Memoria semántica de Jarvis (embeddings de OpenAI)", category: "Inteligencia artificial", priority: 12, probe: "EMBEDDINGS",
    unlocks: "Memoria semántica real de Jarvis: recuerda decisiones y criterios por significado, no solo por palabras.",
    requires: [{ anyOf: ["OPENAI_API_KEY", "VOYAGE_API_KEY"], label: "OPENAI_API_KEY (la misma de los agentes)" }, { anyOf: ["EVOLVIX_EMBEDDING_MODEL"], label: "EVOLVIX_EMBEDDING_MODEL (modelo que admita 1024 dimensiones)" }],
    optional: ["EVOLVIX_EMBEDDING_PROVIDER"],
    signup: "https://platform.openai.com",
    guide: [
      "Usa la misma OPENAI_API_KEY de los agentes.",
      "Elige un modelo de embeddings de OpenAI que permita reducir la salida a 1024 dimensiones → EVOLVIX_EMBEDDING_MODEL.",
      "Después vuelve a sembrar la memoria (pnpm db:seed --essentials) para re-embeber los criterios con el modelo nuevo.",
    ],
  },
  {
    key: "WEBHOOK", name: "Avisos a Slack", category: "Operación", priority: 13, probe: null,
    noProbeReason: "No se prueba automáticamente para no publicar mensajes: llega con la siguiente alerta crítica o el briefing.",
    unlocks: "Alertas críticas y el briefing diario en tu canal de Slack.",
    requires: [{ anyOf: ["EVOLVIX_ALERT_WEBHOOK_URL"] }],
    optional: ["EVOLVIX_PUBLIC_URL"],
    signup: "https://api.slack.com/messaging/webhooks",
    guide: ["Crea un Incoming Webhook en Slack para el canal de dirección → EVOLVIX_ALERT_WEBHOOK_URL; EVOLVIX_PUBLIC_URL para que los enlaces abran la app."],
  },
];

export type ConnectionState = "READY" | "PARTIAL" | "MISSING" | "MANUAL";

export interface ConnectionStatus {
  key: ConnectionKey;
  def: ConnectionDef;
  state: ConnectionState;
  /** Variable names (or labels) still needed. Never values. */
  missing: string[];
  /** Names of the variables that are set. Never values. */
  set: string[];
  /** Real data flows: EVOLVIX_MODE=LIVE and the source is configured. */
  live: boolean;
}

export interface ConnectionsOverview {
  mode: "LIVE" | "SANDBOX";
  connections: ConnectionStatus[];
  ready: number;
  total: number;
  /** Highest-priority source that is not ready (what to do next). */
  next: ConnectionStatus | null;
}

type Env = Record<string, string | undefined>;
const has = (env: Env, k: string) => Boolean(env[k]?.trim());

export function connectionStatus(def: ConnectionDef, env: Env): ConnectionStatus {
  const mode: ConnectionsOverview["mode"] = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const vars = [...new Set([...def.requires.flatMap((r) => r.anyOf), ...(def.optional ?? []), ...(def.atLeastOne?.vars ?? [])])];
  const set = vars.filter((v) => has(env, v));
  if (def.manual) return { key: def.key, def, state: "MANUAL", missing: [], set, live: false };
  const missing = def.requires.filter((r) => !r.anyOf.some((v) => has(env, v))).map((r) => r.label ?? r.anyOf.join(" o "));
  if (def.atLeastOne && !def.atLeastOne.vars.some((v) => has(env, v))) missing.push(def.atLeastOne.label);
  const groups = def.requires.length + (def.atLeastOne ? 1 : 0);
  const state: ConnectionState = missing.length === 0 ? "READY" : missing.length < groups ? "PARTIAL" : "MISSING";
  return { key: def.key, def, state, missing, set, live: mode === "LIVE" && state === "READY" };
}

/** Status of every source, from variable names only. `manualReady` = Helium 10 has real uploads. */
export function connectionsOverview(env: Env, opts: { manualReady?: Partial<Record<ConnectionKey, boolean>> } = {}, defs: ConnectionDef[] = CONNECTIONS): ConnectionsOverview {
  const mode: ConnectionsOverview["mode"] = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const connections = [...defs].sort((a, b) => a.priority - b.priority).map((d) => connectionStatus(d, env));
  const isReady = (c: ConnectionStatus) => (c.state === "MANUAL" ? Boolean(opts.manualReady?.[c.key]) : c.state === "READY");
  return {
    mode, connections, total: connections.length,
    ready: connections.filter(isReady).length,
    next: connections.find((c) => !isReady(c)) ?? null,
  };
}
