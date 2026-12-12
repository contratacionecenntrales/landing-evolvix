import type { DepartmentAgent } from "@evolvix/agents";

/**
 * JarvisCore configuration, versioned like the Gatekeeper and agent policies. Routing lexicons,
 * memory parameters and briefing thresholds live here — never inside the orchestration code —
 * and the version is stored with every Jarvis run.
 */
export type JarvisIntent = "BRIEFING" | "PIPELINE" | "REMEMBER" | "RECALL" | "DECISION" | "MISSION" | "SWARM" | "PORTFOLIO" | "PROJECT";

export interface JarvisPolicy {
  version: string;
  llm: {
    effort: "low" | "medium" | "high" | "xhigh" | "max";
    maxTokens: number;
    maxTurns: number;
    /** Previous conversation turns (user + Jarvis answer) replayed to the model. */
    historyTurns: number;
    /** Characters per streamed chunk when SANDBOX "types" a composed answer. */
    sandboxChunkChars: number;
  };
  memory: {
    dimensions: number;
    recallLimit: number;
    /** Cosine similarity below which a recalled memory is not cited. */
    minScore: number;
    /** Feature weights of the deterministic hashing embedder. */
    hashing: { word: number; stem: number; stemLength: number; bigram: number; trigram: number };
  };
  routing: {
    /** Normalised (no accents, lowercase) stems that send work to each department agent. */
    agents: Record<DepartmentAgent, string[]>;
    intents: Record<JarvisIntent, string[]>;
    /** "Analyse this product" without a department → these agents. */
    defaultAnalysisAgents: DepartmentAgent[];
    analysisStems: string[];
    regions: Record<"US" | "EU" | "UK", string[]>;
    /** Delegation objective per agent (the CEO's message is appended). */
    objectives: Record<DepartmentAgent, string>;
    /** Minimum share of query tokens matched to resolve a product by name. */
    minProductMatch: number;
  };
  briefing: {
    maxOpportunities: number;
    /** Net-margin drop (fraction points) between the last two evaluations that raises an alert. */
    marginErosionPts: number;
    /** Alert when the primary-market net margin is within this many points of the knockout floor. */
    marginBufferPts: number;
    staleEvaluationDays: number;
    failedRunsWindowHours: number;
  };
  stopWords: string[];
  /** Spanish → English product words: the catalogue names come from Amazon in English («silla de oficina» → office chair). */
  productGlossary: Record<string, string[]>;
  /** Descriptive words (plegable, recargable…): they help but count half, so an adjective alone never picks a product. */
  productModifiers: string[];
}

export const JARVIS_POLICY: JarvisPolicy = {
  version: "evolvix-jarvis-2026.12",
  llm: { effort: "high", maxTokens: 16000, maxTurns: 10, historyTurns: 6, sandboxChunkChars: 48 },
  memory: {
    dimensions: 1024,
    recallLimit: 6,
    minScore: 0.22,
    hashing: { word: 1, stem: 1, stemLength: 5, bigram: 0.5, trigram: 0.25 },
  },
  routing: {
    agents: {
      HUNTER: ["12 filtros", "doce filtros", "gatekeeper", "filtro", "demanda", "competencia", "oportunidad", "nicho", "ganador", "bsr", "puntuacion", "score", "review mining", "resenas"],
      SOURCING: ["proveedor", "fabricante", "fabrica", "rfq", "cotizacion", "moq", "lead time", "plazo", "landed", "incoterm", "fob", "ddp", "sourcing", "escandallo"],
      COMPLIANCE: ["compliance", "legal", "patente", "marca registrada", "fda", "cpsc", "marcado ce", "gpsr", "reach", "certific", "normativa", "etiquetado", "regulacion"],
      LISTING: ["listing", "titulo", "bullet", "seo", "a10", "keyword", "palabras clave", "guion", "script", "copy", "descripcion"],
      MEDIA_BUYER: ["ppc", "campana", "acos", "anuncio", "publicidad", "afiliad", "creador", "lanzamiento", "puja", "presupuesto de lanzamiento", "tiktok ads"],
      CFO: ["escandallo", "margen", "rentab", "roi", "caja", "flujo", "divisa", "tipo de cambio", "fx", "precio", "unit economics", "beneficio", "coste"],
    },
    intents: {
      BRIEFING: ["briefing", "resumen del dia", "resumen diario", "que hay hoy", "novedades", "alertas", "buenos dias"],
      PIPELINE: ["pipeline", "estado", "pendiente", "embudo", "cartera", "cuantos productos", "que productos"],
      REMEMBER: ["recuerda", "apunta", "anota", "a partir de ahora", "ten en cuenta", "memoriza"],
      RECALL: ["que decidimos", "recuerdas", "que sabemos", "historial", "decidimos", "dijimos"],
      DECISION: ["aprob", "rechaz", "decid", "lanzamos", "seguimos", "go o no", "vale la pena"],
      // V2: research orders go to the swarm (scouts → Head of Market Intelligence → Jarvis), not to the department agents
      MISSION: ["investiga", "explora", "rastrea", "despliega", "lanza una mision", "lanza el enjambre", "busca productos", "encuentra productos", "productos ganadores", "productos virales", "research", "scout"],
      SWARM: ["enjambre", "mision", "misiones", "radar", "scouts", "inteligencia de mercado", "managers"],
      // F7: bulk analysis in rounds over the whole pipeline (stress scenarios, breaking points, ranking)
      // Director de Proyecto: the first investment's plan and its launch desk
      PROJECT: ["proyecto", "primera inversion", "director", "plan de accion", "cuanto vamos a ganar", "cuanto ganamos", "que toca", "proximos pasos", "mesa de lanzamiento", "aranceles", "aduana", "transitario", "inspeccion", "impuestos", "registrar la marca", "6000", "6.000"],
      PORTFOLIO: ["ranking", "analisis masivo", "masivo", "estres", "stress", "punto de ruptura", "puntos de ruptura", "que aguanta", "aguantan", "guerra de precios", "compara todos", "compara los productos", "rondas", "mejores productos", "cual es el mejor", "que producto es el mejor"],
    },
    defaultAnalysisAgents: ["HUNTER", "CFO"],
    analysisStems: ["analiza", "evalua", "estudia", "revisa", "valida"],
    regions: {
      US: ["usa", "eeuu", "estados unidos", "amazon us", "walmart"],
      EU: ["europa", "eu", "ue", "espana", "alemania", "francia", "italia"],
      UK: ["uk", "reino unido"],
    },
    objectives: {
      HUNTER: "Valida el candidato con el 12-Point Gatekeeper y el review mining; di si pasa nuestros filtros y por qué.",
      SOURCING: "Compara proveedores y landed cost; valida MOQ, lead time y el impacto en caja del primer lote.",
      COMPLIANCE: "Audita normativa y riesgo legal (certificaciones, claims, etiquetado) para los mercados del candidato.",
      LISTING: "Prepara el borrador de listing con las keywords de mayor conversión y valida que cumple las reglas del canal.",
      MEDIA_BUYER: "Diseña el lanzamiento PPC (Auto/Broad/Exact) y la estrategia de afiliados TikTok dentro del ACOS de equilibrio.",
      CFO: "Prepara el escandallo por unidad, la sensibilidad de precio y divisa, y la caja que exige el primer lote.",
    },
    minProductMatch: 0.3,
  },
  briefing: {
    maxOpportunities: 5,
    marginErosionPts: 0.03,
    marginBufferPts: 0.03,
    staleEvaluationDays: 30,
    failedRunsWindowHours: 24,
  },
  productGlossary: {
    ventilador: ["fan"], cuello: ["neck"], silla: ["chair"], oficina: ["office"], escritorio: ["desk"], malla: ["mesh"],
    ergonomica: ["ergonomic"], ergonomico: ["ergonomic"], contenedor: ["container", "containers"], contenedores: ["containers"],
    recipiente: ["container"], recipientes: ["containers"], taper: ["container"], tuppers: ["containers"], plegable: ["collapsible"],
    plegables: ["collapsible"], silicona: ["silicone"], almacenaje: ["storage"], almacenamiento: ["storage"], comida: ["food"],
    alimentos: ["food"], gominolas: ["gummies"], gomitas: ["gummies"], magnesio: ["magnesium"], recargable: ["rechargeable"],
    aspas: ["bladeless"], portatil: ["portable"], mascota: ["pet"], mascotas: ["pet"], perro: ["dog"], perros: ["dog"], gato: ["cat"],
    gatos: ["cat"], patas: ["paw"], limpiador: ["cleaner"], cepillo: ["brush"], comedero: ["bowl", "feeder"], cuenco: ["bowl"],
    bebedero: ["fountain"], fuente: ["fountain"], correa: ["leash"], arnes: ["harness"], cama: ["bed"], juguete: ["toy"],
    juguetes: ["toys"], cocina: ["kitchen"], cuchillo: ["knife"], afilador: ["sharpener"], botella: ["bottle"], lampara: ["lamp"],
    cargador: ["charger"], inalambrico: ["wireless"], funda: ["case"], soporte: ["holder", "stand"], alfombrilla: ["mat"],
    esterilla: ["mat"], almohada: ["pillow"], organizador: ["organizer"], bolsa: ["bag"], mochila: ["backpack"], reloj: ["watch"],
  },
  productModifiers: [
    "plegable", "plegables", "recargable", "recargables", "portatil", "portatiles", "ergonomica", "ergonomico", "inalambrico",
    "inalambrica", "aspas", "collapsible", "rechargeable", "portable", "ergonomic", "wireless", "bladeless", "foldable",
  ],
  stopWords: [
    "a", "al", "ante", "con", "de", "del", "el", "en", "es", "esta", "este", "esto", "la", "las", "lo", "los", "me", "mi",
    "para", "por", "que", "se", "si", "su", "sus", "un", "una", "unos", "y", "o", "nos", "nuestro", "nuestros", "nuestra",
    "dime", "hazme", "quiero", "puedes", "producto", "productos", "the", "and", "of", "for", "to", "in", "on", "with", "is", "are",
  ],
};

export function assertValidJarvisPolicy(p: JarvisPolicy): void {
  if (p.memory.dimensions < 64) throw new Error(`jarvis policy ${p.version}: embedding dimensions too small`);
  if (p.llm.maxTurns < 2) throw new Error(`jarvis policy ${p.version}: maxTurns must allow a tool turn and an answer`);
  if (p.routing.minProductMatch <= 0 || p.routing.minProductMatch > 1) throw new Error(`jarvis policy ${p.version}: minProductMatch in (0, 1]`);
}
