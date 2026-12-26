/**
 * Market-intelligence policy `evolvix-intel-2026.12.1` (.1: review mining, mejora 3): scoring curves, lexicons, source reliability,
 * noise thresholds, conflict rules and Jarvis' proposal rule. Configuration, not logic — change it
 * by bumping the version (every report and brief records the version it used).
 */
import type { Curve } from "@evolvix/gatekeeper";

export type IntelMarket = "US" | "UK" | "DE" | "FR" | "IT" | "ES";
export type HookType = "PROBLEM" | "DEMO" | "BEFORE_AFTER" | "POV" | "QUESTION" | "SHOCK" | "OFFER" | "SOCIAL_PROOF";
export type AdAngle = "PROBLEM_SOLUTION" | "SOCIAL_PROOF" | "DISCOUNT" | "BUNDLE" | "GUARANTEE" | "URGENCY" | "GIFT" | "DEMO";
export type FunnelType = "AMAZON" | "TIKTOK_SHOP" | "SHOPIFY_STORE" | "MARKETPLACE_OTHER" | "UNKNOWN";

export interface IntelPolicy {
  version: string;
  plan: {
    /** Words in the CEO's order → markets. */
    marketWords: Record<string, IntelMarket[]>;
    /** Spanish niche phrases → English search keywords (longest match first). */
    glossary: Record<string, string>;
    /** Leading phrases stripped from the order before taking the niche. */
    leadPhrases: string[];
    defaultMarkets: IntelMarket[];
  };
  tiktok: {
    markets: IntelMarket[];
    maxItems: number;
    minDailySales: number;
    curves: { dailySales: Curve; growth7d: Curve; creators: Curve; commission: Curve; engagement: Curve };
    weights: { dailySales: number; growth: number; creators: number; commission: number; engagement: number };
    hooks: Record<HookType, string[]>;
    viralThreshold: number;
  };
  meta: {
    /** EU countries queried through the official Graph API (`ad_type=ALL`, DSA). */
    graphCountries: string[];
    /** Countries queried through the scraper (commercial ads outside the EU). */
    scraperCountries: string[];
    graphApiVersion: string;
    maxPages: number;
    minDaysActive: number;
    winnerDays: number;
    curves: { daysActive: Curve; variants: Curve; countries: Curve };
    weights: { days: number; variants: number; countries: number };
    angles: Record<AdAngle, string[]>;
    /** Offer patterns (case-insensitive regex sources) → label. */
    offers: Array<{ label: string; pattern: string }>;
    funnels: Array<{ type: FunnelType; domains: string[] }>;
  };
  factory: {
    maxItems: number;
    maxMoq: number;
    curves: { moq: Curve; productionDays: Curve; supplierYears: Curve; rating: Curve };
    weights: { moq: number; production: number; years: number; rating: number; customisation: number; trust: number };
    /** CNY per USD to compare 1688 (CNY, EXW) with Alibaba (USD, FOB) — screening only. */
    cnyPerUsd: number;
  };
  arbitrage: {
    usTopN: number;
    euSourceTopN: number;
    amazonEu: Array<"AMAZON_UK" | "AMAZON_DE" | "AMAZON_FR" | "AMAZON_IT" | "AMAZON_ES">;
    /** BSR at or below → strong listing. */
    strongBsr: number;
    curves: { usBsr: Curve; tiktokDailySales: Curve; walmartReviews: Curve; euCompetition: Curve; euOffers: Curve };
  };
  match: {
    minSimilarity: number;
    stopwords: string[];
    /** Cross-lingual + synonym canonicalisation (ES/DE/FR/IT/EN niche vocabulary → EN token). */
    canonical: Record<string, string>;
  };
  reliability: Record<"SP_API" | "WALMART_API" | "META_GRAPH" | "APIFY" | "BRIGHTDATA" | "HELIUM10" | "EBAY_API" | "ETSY_API", number>;
  screening: {
    /** Landed cost ≈ FOB × factor (freight, duty, extra tariffs) — ESTIMATE for ranking only. */
    landedFactor: Record<"US" | "EU" | "UK", number>;
    defaultReferralRate: number;
    /** Units per 1 USD for the screening conversion (FOB in USD → marketplace currency). */
    fxPerUsd: Record<"USD" | "EUR" | "GBP", number>;
    minMargin: number;
  };
  opportunity: {
    weights: { viral: number; ads: number; sourcing: number; arbitrage: number; margin: number };
    marginCurve: Curve;
    minScore: number;
    /** Below this share of total weight with data, confidence is LOW. */
    lowConfidence: number;
  };
  conflicts: {
    viralNotProfitable: { minViral: number; maxAdDays: number; penalty: number };
    priceMismatchPct: number;
    marginKill: number;
    euWindowClosing: { minTiktokEuDailySales: number };
    temuPricePressure: number;
  };
  compliance: Record<string, string[]>;
  jarvis: { validateMin: number; discardBelow: number };
  /** F10 data contracts of the scraped sources: share of raw items that must carry each field. */
  contracts: { minCoverage: { critical: number; important: number } };
  /** Mejora 3 · review mining: competitors (top by monthly revenue) and reviews per ASIN asked to the scraper. */
  reviews: { competitors: number; maxPerAsin: number; minReviews: number };
  /** Demoability (1-5) for the 12-point form: base + one point per visual hook type seen in the top videos. */
  demoability: { base: number; visualHooks: HookType[] };
  /** Head of Product & Supply Chain: consolidation rules over Sourcing, CFO and Compliance. */
  supply: {
    /** Margin figures from two sources that differ by more than this (absolute, fraction) are a conflict. */
    marginTolerance: number;
    /** Best quote lead time (days) above which delivery becomes a launch condition. */
    maxQuoteLeadTimeDays: number;
    /** USD appreciation (%) the margin survives; below → FX condition (hedge or reprice). */
    minFxBufferPct: number;
    /** Order in which vetoes are reported (all of them count). */
    vetoOrder: Array<"GATEKEEPER" | "COMPLIANCE" | "CFO" | "SOURCING">;
  };
  /** Sourcing & Factory Intelligence (screen 3): regulatory families and certificate evidence in quote notes. */
  sourcing: {
    /** Compliance rule codes grouped into the families the CEO watches (alert chips). */
    families: Array<{ key: string; label: string; codes: string[] }>;
    /** Regex patterns (case-insensitive; `cs:` prefix = case-sensitive) that, found in a supplier's quote notes, count as evidence for a rule code. */
    certificateEvidence: Record<string, string[]>;
  };
  /** Head of Growth & Launch: consolidation rules for Listing + Media Buyer. */
  growth: {
    /** Break-even ACOS − expected ACOS below this (fraction) → the PPC launch has no room for error. */
    minAcosHeadroom: number;
    /** Share of the top keywords that the listing must cover. */
    minKeywordCoverage: number;
    /** Affiliate commission TikTok creators expect (bottom of the 15-25 % band, Gatekeeper M05). */
    minAffiliateCommission: number;
    /** Launch budget above this share of the batch's inventory cost → CFO must sign it off explicitly. */
    maxLaunchBudgetShareOfInventory: number;
    vetoOrder: Array<"GATEKEEPER" | "LISTING" | "MEDIA_BUYER">;
  };
}

const W = (s: string) => s.split("|");

export const INTEL_POLICY: IntelPolicy = {
  version: "evolvix-intel-2026.12.1",
  plan: {
    marketWords: {
      usa: ["US"], "ee uu": ["US"], eeuu: ["US"], "estados unidos": ["US"], us: ["US"],
      europa: ["UK", "DE", "FR", "IT", "ES"], eu: ["DE", "FR", "IT", "ES"], ue: ["DE", "FR", "IT", "ES"],
      uk: ["UK"], "reino unido": ["UK"], españa: ["ES"], alemania: ["DE"], francia: ["FR"], italia: ["IT"],
    },
    glossary: {
      "accesorios para mascotas": "pet accessories", "productos para mascotas": "pet accessories", mascotas: "pet accessories",
      "accesorios para perros": "dog accessories", "accesorios para gatos": "cat accessories",
      "utensilios de cocina": "kitchen gadgets", "gadgets de cocina": "kitchen gadgets", cocina: "kitchen gadgets",
      "fitness en casa": "home fitness", fitness: "home fitness",
    },
    leadPhrases: ["investiga el nicho de", "investiga el nicho", "investiga", "analiza el nicho de", "analiza", "busca productos de", "busca", "nicho de"],
    defaultMarkets: ["US", "UK", "DE", "FR", "IT", "ES"],
  },
  tiktok: {
    markets: ["US", "UK", "ES", "DE"],
    maxItems: 30,
    minDailySales: 30,
    curves: {
      dailySales: [[30, 0], [150, 0.6], [500, 0.9], [1500, 1]],
      growth7d: [[-0.1, 0], [0.2, 0.5], [0.6, 0.85], [1.5, 1]],
      creators: [[5, 0], [30, 0.5], [120, 0.9], [300, 1]],
      // 15-25 % leaves room to pay affiliates; below starves creators, above eats the margin
      commission: [[0.05, 0.2], [0.15, 1], [0.25, 1], [0.35, 0.4]],
      engagement: [[0.02, 0], [0.06, 0.6], [0.1, 1]],
    },
    weights: { dailySales: 0.3, growth: 0.3, creators: 0.15, commission: 0.1, engagement: 0.15 },
    hooks: {
      PROBLEM: W("tired of|sick of|stop |hate when|struggle|problem|cansad|harto|odias|nie wieder|schluss mit"),
      DEMO: W("watch this|watch how|look at|satisfying|in seconds|just one click|mira cómo|mira esto|en segundos|schau|so einfach"),
      BEFORE_AFTER: W("before and after|before vs after|antes y después|vorher nachher|transformation"),
      POV: W("pov|point of view"),
      QUESTION: W("did you know|why does|have you ever|sabías|por qué|wusstest du|?"),
      SHOCK: W("i can't believe|no way|insane|wtf|game changer|life hack|no puedo creer|increíble|unglaublich"),
      OFFER: W("% off|discount|sale|free shipping|descuento|oferta|rabatt|angebot"),
      SOCIAL_PROOF: W("everyone|viral|sold out|million|reviews|todo el mundo|agotado|alle reden"),
    },
    viralThreshold: 0.7,
  },
  meta: {
    graphCountries: ["DE", "FR", "IT", "ES"],
    scraperCountries: ["US", "UK"],
    graphApiVersion: "v21.0",
    maxPages: 3,
    minDaysActive: 7,
    winnerDays: 30,
    curves: {
      daysActive: [[7, 0.1], [14, 0.4], [30, 0.8], [60, 1]],
      variants: [[1, 0.3], [3, 0.7], [6, 1]],
      countries: [[1, 0.3], [3, 0.7], [6, 1]],
    },
    weights: { days: 0.6, variants: 0.25, countries: 0.15 },
    angles: {
      PROBLEM_SOLUTION: W("tired of|no more|stop |finally|say goodbye|adiós a|nunca más|schluss mit|fini les|basta con"),
      SOCIAL_PROOF: W("reviews|5-star|5 star|customers|best seller|bestseller|vets recommend|recomendado|kunden|clients"),
      DISCOUNT: W("% off|save |discount|sale|descuento|rabatt|réduction|sconto|-%"),
      BUNDLE: W("buy 2|buy two|2 for|bundle|pack of|set of|2x|lote|paquete|set"),
      GUARANTEE: W("guarantee|money back|risk-free|garantía|garantie|garanzia|30-day"),
      URGENCY: W("today only|limited|ends tonight|last chance|hoy|últimas|nur heute|limité|solo oggi"),
      GIFT: W("gift|regalo|geschenk|cadeau"),
      DEMO: W("watch|see how|mira|schau|regardez|guarda"),
    },
    offers: [
      { label: "Descuento %", pattern: "\\d{1,2}\\s?%\\s?(off|de descuento|rabatt|de réduction|di sconto)|-\\d{1,2}\\s?%" },
      { label: "2x1 / bundle", pattern: "buy\\s?(2|two)|2\\s?for|2x1|bundle|pack of \\d" },
      { label: "Envío gratis", pattern: "free shipping|envío gratis|kostenloser versand|livraison gratuite|spedizione gratuita" },
      { label: "Regalo", pattern: "free gift|regalo|gratis dazu|cadeau offert" },
      { label: "Garantía", pattern: "money.back|guarantee|garantía|garantie|garanzia" },
    ],
    funnels: [
      { type: "AMAZON", domains: W("amazon.|amzn.") },
      { type: "TIKTOK_SHOP", domains: W("tiktok.com|tiktokshop") },
      { type: "MARKETPLACE_OTHER", domains: W("walmart.|etsy.|ebay.|temu.") },
      { type: "SHOPIFY_STORE", domains: W("myshopify.com|.shop|.store|.co|.com") },
    ],
  },
  factory: {
    maxItems: 40,
    maxMoq: 2000,
    curves: {
      moq: [[50, 1], [300, 0.8], [1000, 0.5], [3000, 0]],
      productionDays: [[7, 1], [20, 0.7], [40, 0.3], [60, 0]],
      supplierYears: [[1, 0.2], [3, 0.6], [8, 1]],
      rating: [[4.0, 0.2], [4.6, 0.7], [4.9, 1]],
    },
    weights: { moq: 0.25, production: 0.2, years: 0.15, rating: 0.15, customisation: 0.15, trust: 0.1 },
    cnyPerUsd: 7.2,
  },
  arbitrage: {
    usTopN: 6,
    euSourceTopN: 3,
    amazonEu: ["AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES"],
    strongBsr: 20_000,
    curves: {
      usBsr: [[500, 1], [3000, 0.8], [15000, 0.4], [60000, 0]],
      tiktokDailySales: [[30, 0], [200, 0.6], [800, 1]],
      walmartReviews: [[50, 0], [500, 0.6], [3000, 1]],
      // strong listings for the niche keyword in the target marketplace → competition 0..1
      euCompetition: [[0, 0], [2, 0.3], [5, 0.7], [8, 1]],
      // offers on the same ASIN in the target marketplace → how contested it already is
      euOffers: [[0, 0], [2, 0.3], [5, 0.7], [10, 1]],
    },
  },
  match: {
    minSimilarity: 0.34,
    stopwords: W(
      "the|a|an|and|or|for|with|of|to|in|on|by|set|pack|new|hot|sale|free|shipping|oem|odm|custom|wholesale|factory|supplier|" +
      "best|premium|upgraded|2025|2026|pcs|piece|pieces|1|2|3|4|5|6|10|x|de|del|la|el|los|las|para|con|y|und|für|mit|der|die|das|" +
      "pour|avec|et|le|les|des|per|con|e|il|lo|gli|di|da|your|our|you|my|this|that|it|is|are|now|today|off|shop|store|official",
    ),
    canonical: {
      dogs: "dog", puppy: "dog", puppies: "dog", perro: "dog", perros: "dog", hund: "dog", hunde: "dog", chien: "dog", chiens: "dog", cane: "dog", cani: "dog",
      cats: "cat", kitten: "cat", kitty: "cat", gato: "cat", gatos: "cat", katze: "cat", katzen: "cat", chat: "cat", chats: "cat", gatto: "cat", gatti: "cat",
      mascota: "pet", mascotas: "pet", haustier: "pet", haustiere: "pet", animaux: "pet", animali: "pet", pets: "pet",
      cepillo: "brush", bürste: "brush", zupfbürste: "brush", brosse: "brush", spazzola: "brush", comb: "brush",
      autolimpiable: "selfcleaning", selbstreinigende: "selfcleaning", selbstreinigend: "selfcleaning", "self-cleaning": "selfcleaning", autonettoyante: "selfcleaning", autopulente: "selfcleaning",
      fuente: "fountain", trinkbrunnen: "fountain", brunnen: "fountain", fontaine: "fountain", fontana: "fountain",
      agua: "water", wasser: "water", eau: "water", acqua: "water",
      alfombrilla: "mat", matte: "mat", tapis: "mat", tappetino: "mat", mats: "mat", pad: "mat",
      lamer: "lick", leckmatte: "lick", lécher: "lick", leccare: "lick", licking: "lick",
      limpiador: "cleaner", reiniger: "cleaner", nettoyeur: "cleaner", pulitore: "cleaner", washer: "cleaner",
      patas: "paw", pfoten: "paw", pattes: "paw", zampe: "paw", paws: "paw",
      arnés: "harness", geschirr: "harness", harnais: "harness", pettorina: "harness",
      comedero: "feeder", napf: "feeder", gamelle: "feeder", ciotola: "feeder", bowl: "feeder", bowls: "feeder", feeders: "feeder",
      lento: "slow", langsam: "slow", lente: "slow", lenta: "slow",
      refrescante: "cooling", kühlmatte: "cooling", rafraîchissant: "cooling", rinfrescante: "cooling", cool: "cooling",
      pelo: "hair", haare: "hair", poils: "hair", peli: "hair", fur: "hair",
      quitapelos: "remover", entferner: "remover", "anti-poils": "remover", removal: "remover",
      rodillo: "roller", rolle: "roller", rouleau: "roller", rullo: "roller",
      juguete: "toy", spielzeug: "toy", jouet: "toy", gioco: "toy", toys: "toy",
      interactivo: "interactive", interaktiv: "interactive", interactif: "interactive", interattivo: "interactive",
      pluma: "feather", feder: "feather", plume: "feather", piuma: "feather",
      collar: "collar", halsband: "collar", collier: "collar", collare: "collar",
      recargable: "rechargeable", wiederaufladbar: "rechargeable", rechargeable: "rechargeable", ricaricabile: "rechargeable",
      plegable: "collapsible", faltbar: "collapsible", faltbare: "collapsible", pliable: "collapsible", pieghevole: "collapsible", foldable: "collapsible",
      silicona: "silicone", silikon: "silicone", silicone: "silicone",
      cortador: "slicer", schneider: "slicer", trancheuse: "slicer", affettatrice: "slicer", cutter: "slicer", chopper: "slicer",
      verduras: "vegetable", gemüse: "vegetable", légumes: "vegetable", verdure: "vegetable", veggie: "vegetable", vegetables: "vegetable",
      aceite: "oil", öl: "oil", huile: "oil", olio: "oil",
      pulverizador: "sprayer", sprüher: "sprayer", pulvérisateur: "sprayer", spruzzatore: "sprayer", spray: "sprayer", mister: "sprayer",
      báscula: "scale", waage: "scale", balance: "scale", bilancia: "scale",
      cocina: "kitchen", küche: "kitchen", cuisine: "kitchen", cucina: "kitchen",
      tapas: "lid", deckel: "lid", couvercles: "lid", coperchi: "lid", lids: "lid",
      bolsas: "bag", beutel: "bag", sacs: "bag", sacchetti: "bag", bags: "bag", reutilizables: "reusable", wiederverwendbare: "reusable", réutilisables: "reusable", riutilizzabili: "reusable",
      afilador: "sharpener", messerschärfer: "sharpener", aiguiseur: "sharpener", affilacoltelli: "sharpener",
      cuchillos: "knife", messer: "knife", couteaux: "knife", coltelli: "knife", knives: "knife",
      kabellos: "wireless", kabelloser: "wireless", kabellose: "wireless", inalámbrica: "wireless", inalámbrico: "wireless", cordless: "wireless",
      akku: "battery", batería: "battery", batterie: "battery", batteria: "battery",
      pumpe: "pump", bomba: "pump", pompe: "pump", pompa: "pump",
      edelstahl: "stainless", inoxidable: "stainless", inox: "stainless", acero: "steel", acciaio: "steel",
      wiederaufladbare: "rechargeable", interaktives: "interactive", interactiva: "interactive",
      langsamer: "slow", langsame: "slow", saugnäpfen: "suction", saugnapf: "suction", ventosas: "suction", ventouses: "suction", ventose: "suction",
      knopfdruck: "click", clic: "click", klick: "click", lösen: "release", libération: "release", rilascio: "release",
      schnüffelteppich: "snuffle", olfativa: "snuffle", fouille: "snuffle", olfattivo: "snuffle", alfombra: "mat", tappeto: "mat", teppich: "mat",
      futter: "feeding", suchspiel: "puzzle", flair: "nose", olfato: "nose",
      glas: "glass", vidrio: "glass", cristal: "glass", verre: "glass", vetro: "glass",
      salat: "salad", ensalada: "salad", salade: "salad", insalata: "salad",
      heißluftfritteuse: "fryer", freidora: "fryer", friteuse: "fryer", friggitrice: "fryer",
      gefrierbeutel: "bag", auslaufsicher: "leakproof", herméticas: "leakproof", étanches: "leakproof", ermetici: "leakproof",
      gemüseschneider: "slicer", tagliaverdure: "slicer", "coupe-légumes": "slicer", mandolina: "mandoline",
      elektrischer: "electric", eléctrico: "electric", électrique: "electric", elettrico: "electric",
      gps: "gps", rastreador: "tracker", tracker: "tracker", traceur: "tracker", localizzatore: "tracker",
    },
  },
  reliability: { SP_API: 1, WALMART_API: 0.9, META_GRAPH: 0.9, EBAY_API: 0.9, ETSY_API: 0.9, HELIUM10: 0.85, APIFY: 0.7, BRIGHTDATA: 0.7 },
  screening: {
    // FOB × factor ≈ landed: US = freight + ~25 % additional tariffs + duty; EU/UK = freight + duty (CIF)
    landedFactor: { US: 1.55, EU: 1.35, UK: 1.35 },
    defaultReferralRate: 0.15,
    fxPerUsd: { USD: 1, EUR: 0.92, GBP: 0.79 },
    minMargin: 0.25,
  },
  opportunity: {
    weights: { viral: 0.3, ads: 0.15, sourcing: 0.15, arbitrage: 0.25, margin: 0.15 },
    marginCurve: [[0.1, 0], [0.25, 0.5], [0.4, 0.9], [0.5, 1]],
    minScore: 0.35,
    lowConfidence: 0.6,
  },
  conflicts: {
    viralNotProfitable: { minViral: 0.7, maxAdDays: 10, penalty: 0.15 },
    priceMismatchPct: 0.4,
    marginKill: 0.12,
    euWindowClosing: { minTiktokEuDailySales: 150 },
    temuPricePressure: 0.45,
  },
  compliance: {
    lithiumBattery: W("rechargeable|mah|lithium|li-ion|usb-c|usb charging"),
    containsBattery: W("battery|batteries|rechargeable|mah"),
    isElectrical: W("electric|usb|led|rechargeable|motor|automatic|smart|pump"),
    isWireless: W("gps|bluetooth|wifi|wi-fi|app-controlled|smart tracker|4g|lte"),
    foodContact: W("feeder|fountain|water|food|lick mat|kitchen|container|silicone bag|oil sprayer|slicer|lunch"),
    isChildrenProduct: W("for kids|for children|baby|toddler|infant"),
    isTextile: W("harness|bed|blanket|cover|vest|leash"),
    containsChemicals: W("shampoo|spray cleaner|deodorizer|enzyme"),
  },
  jarvis: { validateMin: 0.62, discardBelow: 0.42 },
  contracts: {
    // identity, price and sales: virtually every item (a few broken rows are tolerated, never a renamed field)
    // commission, creators, MOQ, supplier: most items (a renamed field would bias the score towards 0)
    minCoverage: { critical: 0.95, important: 0.6 },
  },
  // top 5 competitors × 100 reviews ≈ 500 scraper items per product (spend cap: 3000/day); fewer than 20 → not enough to mine
  reviews: { competitors: 5, maxPerAsin: 100, minReviews: 20 },
  demoability: { base: 2, visualHooks: ["DEMO", "BEFORE_AFTER", "POV"] },
  supply: { marginTolerance: 0.03, maxQuoteLeadTimeDays: 45, minFxBufferPct: 5, vetoOrder: ["GATEKEEPER", "COMPLIANCE", "CFO", "SOURCING"] },
  sourcing: {
    families: [
      { key: "FDA", label: "FDA", codes: ["US_FDA_FOOD_CONTACT", "US_FDA_MOCRA", "US_FDA_SUPPLEMENT", "US_FDA_DEVICE"] },
      { key: "CE", label: "CE / UKCA", codes: ["EU_CE_LVD_EMC", "EU_RED", "EU_TOY_SAFETY", "EU_ROHS_WEEE", "EU_MDR", "UK_UKCA"] },
      { key: "FOOD_EU", label: "Contacto alimentario UE", codes: ["EU_FCM"] },
      { key: "CPSC", label: "CPSC / FCC", codes: ["US_CPSIA_CPC", "US_ASTM_F963", "US_FCC", "US_FCC_SDOC"] },
      { key: "SAFETY", label: "Seguridad general y químicos", codes: ["EU_GPSR", "UK_GPSR", "EU_REACH", "US_PROP65"] },
    ],
    certificateEvidence: {
      US_FDA_FOOD_CONTACT: ["\\bfda\\b", "21 ?cfr"],
      EU_FCM: ["\\blfgb\\b", "1935/2004", "10/2011"],
      EU_CE_LVD_EMC: ["\\bce\\b", "\\blvd\\b", "\\bemc\\b"],
      EU_RED: ["2014/53"],
      EU_ROHS_WEEE: ["\\brohs\\b"],
      EU_REACH: ["cs:\\bREACH\\b", "1907/2006"],
      EU_TOY_SAFETY: ["\\ben ?71\\b"],
      UK_UKCA: ["\\bukca\\b"],
      US_FCC: ["\\bfcc\\b"],
      US_FCC_SDOC: ["\\bfcc\\b"],
      US_CPSIA_CPC: ["\\bcpc\\b", "\\bcpsia\\b"],
      US_ASTM_F963: ["f963"],
      US_PROP65: ["prop ?65"],
      US_UN38_3: ["un ?38\\.3"],
    },
  },
  growth: { minAcosHeadroom: 0.05, minKeywordCoverage: 0.6, minAffiliateCommission: 0.15, maxLaunchBudgetShareOfInventory: 0.5, vetoOrder: ["GATEKEEPER", "LISTING", "MEDIA_BUYER"] },
};
