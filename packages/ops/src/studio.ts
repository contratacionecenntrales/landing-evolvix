/**
 * Creative studio of the Director: the Head of Marketing and the Head of Design (2026-12-12).
 *
 * Pure: from the product the Director chose (its evaluation input and plan) it prepares what a launch on Amazon US needs
 * before a single photo is taken: positioning, the listing draft in English with the keywords that sell, the launch
 * calendar tied to the plan's dates, creators/UGC, KPIs; and the brand identity, the 7-image gallery brief with the
 * product's real measures, A+ content, packaging and the video. Everything comes from measured data or versioned
 * policy; claims that need a certificate are only written when the certificate is OBTAINED.
 * It prepares and dates; a person shoots the photos, designs the logo, chooses and registers the name and publishes.
 */
import type { CandidateInput } from "@evolvix/gatekeeper";
import type { ProjectPlan } from "./director.js";
import { addDays } from "./director.js";

export const STUDIO_POLICY = {
  version: "evolvix-studio-2026.12",
  listing: {
    /** Amazon US title limit for most categories (Seller Central style guide). */
    titleMaxChars: 200,
    bulletMaxChars: 250,
    bullets: 5,
    backendMaxBytes: 249,
    /** Keywords that go into the title (by search volume). */
    titleKeywords: 2,
  },
  /** Spanish defect themes (review mining) → the promise in English. Unknown themes are left for the copywriter. */
  defectGlossary: {
    "tapas que gotean": { promise: "Leak-proof lids", proof: "silicone seal ring tested upside down with water" },
    "olor a silicona": { promise: "No silicone smell", proof: "food-grade platinum-cured silicone, post-cured at the factory" },
    "grietas tras lavavajillas": { promise: "Dishwasher safe", proof: "top-rack dishwasher tested" },
    "batería que dura poco": { promise: "Long-lasting battery", proof: "rated battery life stated on the box" },
    "se rompe": { promise: "Built to last", proof: "reinforced material at the stress points" },
    "tamaño pequeño": { promise: "True-to-size", proof: "exact measures shown on image 3" },
    "difícil de limpiar": { promise: "Easy to clean", proof: "smooth surfaces, no hidden corners" },
    "instrucciones confusas": { promise: "Simple setup", proof: "quick-start card in the box" },
  } as Record<string, { promise: string; proof: string }>,
  /** Claims that need a certificate (key of `legal.certificationStatus`) before they can be written. */
  certifiedClaims: [
    { cert: "US_FDA_FOOD_CONTACT", claim: "Food-contact compliant materials (FDA 21 CFR, lab report on file)" },
    { cert: "US_FCC", claim: "FCC certified" },
    { cert: "US_FCC_SDOC", claim: "FCC compliant (SDoC)" },
    { cert: "US_CPSIA_CPC", claim: "CPSIA tested (Children's Product Certificate)" },
    { cert: "US_ASTM_F963", claim: "ASTM F963 toy-safety tested" },
    { cert: "US_UN38_3", claim: "UN38.3 tested battery" },
  ],
  /** Brand palettes by sector (hex). Text on the primary is white; all pairs ≥ 4.5:1 for text. */
  palettes: {
    "Home & Kitchen": { primary: "#1f5f5b", secondary: "#e8f1ef", accent: "#e07a3f", mood: "limpio, cálido y práctico" },
    "Sports & Outdoors": { primary: "#1d3b5c", secondary: "#eef2f6", accent: "#f2a03d", mood: "enérgico y resistente" },
    "Pet Supplies": { primary: "#4a3f8c", secondary: "#f1effa", accent: "#f4b942", mood: "cercano y alegre" },
    "Health & Household": { primary: "#215a8a", secondary: "#edf3f8", accent: "#2fa67a", mood: "fiable y clínico" },
    "Beauty & Personal Care": { primary: "#7a3b5b", secondary: "#f8eef3", accent: "#c9a46a", mood: "premium y suave" },
    "Baby": { primary: "#3c6e8f", secondary: "#f1f6f9", accent: "#f08a7e", mood: "seguro y tierno" },
    default: { primary: "#263a4f", secondary: "#f0f3f6", accent: "#1fb5a7", mood: "sobrio y moderno" },
  } as Record<string, { primary: string; secondary: string; accent: string; mood: string }>,
  typography: { headline: "Sans geométrica en negrita (p. ej. Montserrat o Poppins, licencia libre)", body: "Sans humanista (p. ej. Inter u Open Sans)" },
  gallery: { minPx: 1000, recommendedPx: 2000, mainFill: 0.85 },
  launch: {
    /** Days before the sale date. */
    photosBriefDaysBefore: 35,
    listingReadyDaysBefore: 10,
    creatorsOutreachDaysBefore: 21,
    /** Amazon Vine (Brand Registry): up to 30 units per parent ASIN; enrollment fee for US (reference, Seller Central 2025). */
    vineUnits: 30,
    vineFeeUsd: 200,
    /** Launch coupon (reference): a visible coupon lifts CTR; its cost goes per redeemed unit. */
    couponShare: 0.1,
    reviewsTarget60d: 15,
    /** UGC: TikTok creators to contact and sample units. */
    creators: 20,
    creatorSampleUnits: 10,
    /** Commission band that makes affiliates care (policy of the agents: 15-25 %). */
    affiliateCommission: [0.15, 0.25] as const,
  },
  /** Minimum demoability (1-5) to make the 3-second hook the centre of the video and UGC plan. */
  demoHook: 4,
} as const;

export type StudioPolicy = typeof STUDIO_POLICY;
export type StudioStatus = "OK" | "ATENCION";
export type StudioOwner = "SISTEMA" | "CEO" | "PERSONA";

export interface StudioAgent {
  key: string;
  name: string;
  status: StudioStatus;
  summary: string;
  findings: string[];
}

export interface StudioDepartment {
  key: "MARKETING" | "DESIGN";
  name: string;
  headKey: string;
  headName: string;
  status: StudioStatus;
  agents: StudioAgent[];
}

export interface StudioStep {
  date: string;
  day: number;
  step: string;
  owner: StudioOwner;
  agent: string;
  detail: string;
  costUsd: number | null;
}

export interface CreativeStudio {
  policyVersion: string;
  productId: string;
  product: string;
  status: StudioStatus;
  headline: string;
  departments: StudioDepartment[];
  marketing: {
    positioning: string;
    buyer: string;
    promises: Array<{ promise: string; proof: string; source: string }>;
    priceStrategy: string;
    keywords: { title: string[]; bullets: string[]; backend: string; exact: string[]; broad: string[]; totalVolume: number };
    listing: { title: string; bullets: string[]; description: string; pending: string[] };
    channels: Array<{ channel: string; plan: string; budget: string }>;
    kpis: Array<{ when: string; metric: string; target: string; ifNot: string }>;
  };
  design: {
    identity: { brand: string; palette: { primary: string; secondary: string; accent: string }; mood: string; typography: { headline: string; body: string }; logoBrief: string; nameBrief: string[] };
    gallery: Array<{ slot: number; title: string; brief: string; specs: string }>;
    aPlus: Array<{ module: string; brief: string }>;
    packaging: { boxCm: { l: number; w: number; h: number }; boxIn: { l: number; w: number; h: number }; brief: string[] };
    video: { lengthSec: number; hook: string; shots: string[] };
  };
  steps: StudioStep[];
  honesty: string;
}

export interface StudioInput {
  candidate: CandidateInput;
  plan: ProjectPlan;
  /** The brand the Brand Architect proposed for this product (codename until a person names it). */
  brand: { codename: string; status: string } | null;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const pct = (x: number) => `${Math.round(x * 100)} %`;
const usd = (x: number) => `$${x.toFixed(2)}`;
const cap = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);
const titleCase = (s: string) => s.replace(/\b([a-z])/g, (m) => m.toUpperCase());

function sectorOf(category: string): string {
  return category.split(">")[0]!.trim();
}

/** Keywords by volume, de-duplicated; words of the title are not repeated in the backend field. */
function keywordPlan(c: CandidateInput, policy: StudioPolicy) {
  const kws = [...c.signals.keywords].sort((a, b) => b.searchVolume - a.searchVolume || a.keyword.localeCompare(b.keyword));
  const title = kws.slice(0, policy.listing.titleKeywords).map((k) => k.keyword);
  const bullets = kws.slice(policy.listing.titleKeywords, policy.listing.titleKeywords + 2).map((k) => k.keyword);
  const used = new Set([...title, ...bullets].flatMap((k) => k.toLowerCase().split(/\s+/)));
  const extra: string[] = [];
  for (const k of kws) for (const w of k.keyword.toLowerCase().split(/\s+/)) if (!used.has(w) && !extra.includes(w)) extra.push(w);
  let backend = "";
  for (const w of extra) { const next = backend ? `${backend} ${w}` : w; if (new TextEncoder().encode(next).length <= policy.listing.backendMaxBytes) backend = next; }
  const median = kws.length ? [...kws].sort((a, b) => a.cpc - b.cpc)[Math.floor(kws.length / 2)]!.cpc : 0;
  return {
    title, bullets, backend,
    exact: kws.filter((k) => k.cpc <= median).slice(0, 5).map((k) => k.keyword),
    broad: kws.slice(0, 3).map((k) => k.keyword),
    totalVolume: kws.reduce((s, k) => s + k.searchVolume, 0),
  };
}

export function creativeStudio(input: StudioInput, policy: StudioPolicy = STUDIO_POLICY): CreativeStudio {
  const { candidate: c, plan } = input;
  const sector = sectorOf(c.product.category);
  const pal = policy.palettes[sector] ?? policy.palettes.default!;
  const dims = c.product.dimensions;
  const inch = (cm: number) => r1(cm / 2.54);
  const brand = input.brand?.codename ?? "[MARCA]";
  const kw = keywordPlan(c, policy);
  const onSale = plan.timeline.find((t) => t.key === "LAUNCH") ?? plan.timeline[plan.timeline.length - 1]!;
  const launchDay = onSale.day;
  const date = (day: number) => addDays(plan.timeline[0]!.date, day - plan.timeline[0]!.day);

  // ── promises: the competitors' fixable defects (≥ 1 negative review in 10), then the certified claims ──
  const clusters = [...(c.reviews?.defectClusters ?? [])].sort((a, b) => b.shareOfNegativeReviews - a.shareOfNegativeReviews);
  const promises: CreativeStudio["marketing"]["promises"] = [];
  const pending: string[] = [];
  for (const d of clusters) {
    if (d.shareOfNegativeReviews < 0.1) continue;
    const g = policy.defectGlossary[d.theme.toLowerCase()];
    if (!d.solvable) { pending.push(`«${d.theme}» (${pct(d.shareOfNegativeReviews)} de las negativas) no tiene arreglo en fábrica: no se promete.`); continue; }
    if (!g) { pending.push(`«${d.theme}»: sin traducción en el glosario; el copywriter escribe la promesa.`); continue; }
    promises.push({ promise: g.promise, proof: g.proof, source: `${pct(d.shareOfNegativeReviews)} de las reseñas 1-3★ de la competencia se quejan de «${d.theme}»` });
  }
  const certs = c.legal.certificationStatus ?? {};
  const claims = policy.certifiedClaims.filter((x) => certs[x.cert] === "OBTAINED").map((x) => x.claim);
  for (const x of policy.certifiedClaims) if (certs[x.cert] && certs[x.cert] !== "OBTAINED") pending.push(`«${x.claim}» solo se escribe con el certificado en la mano (hoy: ${certs[x.cert] === "FEASIBLE" ? "por obtener" : "inviable"}).`);
  if (c.product.attributes.foodContact && !claims.length) pending.push("Producto en contacto con alimentos: ningún claim de seguridad alimentaria hasta tener el informe de laboratorio (FDA/LFGB).");

  // ── price: against the organic top 10 ──
  const prices = c.signals.competitors.map((x) => x.price).sort((a, b) => a - b);
  const medianPrice = prices.length ? prices[Math.floor(prices.length / 2)]! : plan.unit.price;
  const position = plan.unit.price < medianPrice * 0.95 ? "por debajo de" : plan.unit.price > medianPrice * 1.05 ? "por encima de" : "en";
  const priceStrategy = `Precio ${usd(plan.unit.price)} ${position} la mediana del top 10 (${usd(medianPrice)}; rango ${usd(prices[0] ?? 0)}-${usd(prices[prices.length - 1] ?? 0)}). Cupón de lanzamiento del ${pct(policy.launch.couponShare)} los ${plan.ppc.launchDays} días del PPC de lanzamiento; sin bajar el precio de lista (el margen del plan es a ${usd(plan.unit.price)}).`;

  const lead = promises[0]?.promise ?? titleCase(kw.title[0] ?? c.product.name);
  const positioning = `${titleCase(kw.title[0] ?? c.product.name)} que resuelve lo que más molesta a los compradores de la competencia${promises.length ? `: ${promises.map((p) => p.promise.toLowerCase()).join(", ")}` : ""}. Marca de ${sector} con tono ${pal.mood}.`;
  const buyer = `Comprador de Amazon US que busca «${kw.title[0] ?? c.product.name}» (${kw.totalVolume.toLocaleString("es-ES")} búsquedas/mes entre las ${c.signals.keywords.length} keywords del nicho) y lee las reseñas negativas antes de comprar.`;

  // ── listing draft (English, Amazon US) ──
  const sizeLine = `${dims.lengthCm} × ${dims.widthCm} × ${dims.heightCm} cm (${inch(dims.lengthCm)} × ${inch(dims.widthCm)} × ${inch(dims.heightCm)} in)`;
  // the title speaks the buyer's search (English keywords), not the internal product name; without keywords, the name
  const title = cap(`${brand} ${kw.title.length ? kw.title.map(titleCase).join(" – ") : c.product.name}${promises.length ? `, ${promises.map((p) => p.promise).join(", ")}` : ""}`, policy.listing.titleMaxChars);
  const bulletSrc = [
    ...promises.map((p) => `${p.promise.toUpperCase()}: ${p.proof}.`),
    `TRUE DIMENSIONS: ${sizeLine} – check the size chart in the images before you buy.`,
    ...(claims.length ? [`TESTED & DOCUMENTED: ${claims.join("; ")}.`] : []),
    ...kw.bullets.map((k, i) => i % 2 === 0
      ? `BUILT FOR ${k.toUpperCase()}: designed around how you actually use it every day.`
      : `THE ${k.toUpperCase()} YOU WON'T REPLACE: sized, sealed and finished to last past the first month.`),
    `${brand} SUPPORT: questions or a problem? Message us through Amazon and we reply within 24 hours.`,
  ];
  const bullets = bulletSrc.slice(0, policy.listing.bullets).map((b) => cap(b, policy.listing.bulletMaxChars));
  const description = `${titleCase(kw.title[0] ?? c.product.name)} by ${brand}. ${promises.map((p) => `${p.promise} – ${p.proof}.`).join(" ")} Size: ${sizeLine}.`.trim();

  // ── channels and KPIs (figures from the plan) ──
  const tiktok = c.markets.find((m) => m.marketplace.startsWith("TIKTOK"));
  const demo = c.social?.demoability3s ?? 0;
  const commission = tiktok?.affiliateCommissionRate;
  const channels: CreativeStudio["marketing"]["channels"] = [
    { channel: "Amazon PPC", plan: `Lanzamiento ${plan.ppc.launchDays} días a ${usd(plan.ppc.launchDailyBudget)}/día (${plan.ppc.split.map((s) => `${s.type} ${pct(s.share)}`).join(" · ")}), puja tope ${usd(plan.ppc.maxBid)} al ACOS objetivo ${pct(plan.ppc.targetAcos)}; después TACoS ${pct(plan.ppc.steadyTacos)}. Exact: ${kw.exact.join(", ") || "—"}.`, budget: `${Math.round(plan.ppc.launchBudgetEur).toLocaleString("es-ES")} € el lanzamiento (del plan)` },
    { channel: "Amazon Vine", plan: `Hasta ${policy.launch.vineUnits} unidades para las primeras reseñas (exige Brand Registry). Objetivo ${policy.launch.reviewsTarget60d} reseñas en 60 días.`, budget: `${usd(policy.launch.vineFeeUsd)} de inscripción + ${policy.launch.vineUnits} uds del lote (referencia)` },
    { channel: "TikTok UGC y creadores", plan: demo >= policy.demoHook ? `Demostrable en 3 s (${demo}/5): ${policy.launch.creators} creadores contactados, ${policy.launch.creatorSampleUnits} muestras; comisión de afiliado ${commission ? pct(commission) : `${pct(policy.launch.affiliateCommission[0])}-${pct(policy.launch.affiliateCommission[1])}`}. Los vídeos ganadores pasan a anuncios.` : `Demostrabilidad ${demo || "sin medir"}/5: UGC solo como prueba social en el listing, sin campaña de creadores.`, budget: `${policy.launch.creatorSampleUnits} uds del lote + comisión por venta` },
  ];
  const kpis: CreativeStudio["marketing"]["kpis"] = [
    { when: "Día 7 de venta", metric: "Conversión de las sesiones", target: `≥ ${pct(plan.ppc.conversionRate)} (la del plan)`, ifNot: "Revisar imagen principal y precio frente a la Buy Box de la competencia; probar el cupón." },
    { when: "Día 30", metric: "ACOS del PPC", target: `≤ ${pct(plan.ppc.targetAcos)}`, ifNot: "Bajar pujas de broad, negativizar términos sin ventas, pasar los ganadores a exact." },
    { when: "Día 60", metric: "Reseñas", target: `≥ ${policy.launch.reviewsTarget60d} con media ≥ 4,3`, ifNot: "Leer cada reseña 1-3★, corregir el defecto con la fábrica antes de reponer." },
    { when: "Día 90", metric: "TACoS", target: `≤ ${pct(plan.ppc.steadyTacos)}`, ifNot: "El orgánico no despega: más UGC y revisar keywords del título." },
  ];

  // ── design ──
  const box = { l: dims.lengthCm + 1, w: dims.widthCm + 1, h: dims.heightCm + 1 };
  const defectShot = promises[0] ? `${promises[0].promise} frente a la competencia: lado a lado (sin nombrar marcas ajenas), con la prueba: ${promises[0].proof}.` : "Comparativa de materiales y acabados (sin nombrar marcas ajenas).";
  const gallery: CreativeStudio["design"]["gallery"] = [
    { slot: 1, title: "Imagen principal", brief: `El producto solo, en ángulo de 3/4, ocupando ≥ ${pct(policy.gallery.mainFill)} del encuadre.`, specs: `Fondo blanco puro RGB 255,255,255 · ${policy.gallery.recommendedPx}×${policy.gallery.recommendedPx} px (mín. ${policy.gallery.minPx} para el zoom) · sin texto, logos ni marcas de agua` },
    { slot: 2, title: "Beneficio principal", brief: `Infografía con «${lead}» como titular y 3 iconos de los beneficios.`, specs: `Paleta de marca ${pal.primary} / ${pal.accent} · titular ≥ 60 px legible en móvil` },
    { slot: 3, title: "Medidas reales", brief: `Producto con cotas: ${sizeLine}; peso ${dims.weightKg} kg (${r1(dims.weightKg * 2.2046)} lb).`, specs: "Cotas en pulgadas primero (Amazon US) y cm entre paréntesis" },
    { slot: 4, title: "El problema resuelto", brief: defectShot, specs: "Antes/después; ninguna afirmación que no pruebe la muestra" },
    { slot: 5, title: "En uso", brief: `Escena real del comprador (${sector}): manos y contexto cotidiano, luz natural.`, specs: "Modelos con derechos cedidos por escrito" },
    { slot: 6, title: "Qué incluye y materiales", brief: `Todo lo que va en la caja de «${c.product.name}» y de qué está hecho.`, specs: "Vista cenital, cada pieza rotulada" },
    { slot: 7, title: claims.length ? "Certificados y cuidados" : "Cuidados y garantía", brief: claims.length ? `Sellos: ${claims.join(", ")}. Instrucciones de lavado y uso.` : "Instrucciones de lavado y uso y el contacto de soporte (sin sellos hasta tener certificados).", specs: "Solo sellos con el certificado en el expediente" },
  ];
  const aPlus: CreativeStudio["design"]["aPlus"] = [
    { module: "Cabecera de marca (970×600)", brief: `${brand}: la promesa «${lead}» con la foto de uso.` },
    { module: "3 beneficios con imagen (300×300)", brief: promises.length ? promises.slice(0, 3).map((p) => p.promise).join(" · ") : "Los 3 beneficios del listing" },
    { module: "Tabla comparativa de la propia gama", brief: "Este producto y los siguientes de la marca (se completa cuando haya más de uno)." },
    { module: "Medidas y uso", brief: sizeLine },
    { module: "Historia de marca", brief: `Por qué existe ${brand}: escuchar las reseñas y arreglar lo que falla.` },
  ];
  const packaging = {
    boxCm: box, boxIn: { l: inch(box.l), w: inch(box.w), h: inch(box.h) },
    brief: [
      `Caja de cartón kraft impresa a 2 tintas (${pal.primary} y ${pal.accent}); +1 cm de holgura por lado sobre el producto.`,
      "Frontal: logo, nombre del producto y la promesa principal. Trasera: contenido, materiales, cuidados y contacto.",
      "«Made in China» visible (marcado de origen exigido por la aduana de EE. UU.).",
      "Espacio para la etiqueta FNSKU de FBA (código de barras escaneable, sin tapar otros códigos).",
      ...(c.product.attributes.fragile ? ["Frágil: protección interior y prueba de caída antes de aprobar la muestra."] : []),
      "Tarjeta de bienvenida con instrucciones y contacto de soporte (sin pedir reseñas positivas ni ofrecer nada a cambio: prohibido por Amazon).",
    ],
  };
  const video = {
    lengthSec: 30,
    hook: demo >= policy.demoHook ? `Primeros 3 s: ${promises[0] ? `la prueba de «${promises[0].promise}» en acción` : "el producto funcionando"} sin introducción.` : "Primeros 3 s: el problema del comprador, después el producto.",
    shots: ["Gancho (0-3 s)", "Problema que resuelve (3-8 s)", "Producto en uso (8-20 s)", "Medidas y contenido (20-26 s)", `Logo ${brand} y llamada a la acción (26-30 s)`],
  };

  // ── steps with dates (before the sale) ──
  const step = (daysBefore: number, s: Omit<StudioStep, "date" | "day">): StudioStep => ({ ...s, day: launchDay - daysBefore, date: date(launchDay - daysBefore) });
  const steps: StudioStep[] = [
    step(policy.launch.photosBriefDaysBefore, { step: "Brief de fotografía y diseño de la galería", owner: "SISTEMA", agent: "Diseñador de listing", detail: "7 imágenes, A+ y vídeo con las medidas y promesas de este estudio; se envía al fotógrafo con la muestra aprobada.", costUsd: null }),
    step(policy.launch.photosBriefDaysBefore - 5, { step: "Elegir el nombre de la marca y encargar el logo", owner: "CEO", agent: "Diseñador de marca", detail: `Nombre corto, sin conflicto (lo comprueba el Agente de Marca antes de registrar); logo con la paleta ${pal.primary}/${pal.accent}.`, costUsd: null }),
    step(policy.launch.photosBriefDaysBefore - 7, { step: "Arte final del packaging a la fábrica", owner: "PERSONA", agent: "Diseñador de packaging", detail: `Caja ${box.l}×${box.w}×${box.h} cm con marcado de origen y hueco para la FNSKU; la fábrica la imprime con el lote.`, costUsd: null }),
    step(policy.launch.creatorsOutreachDaysBefore, { step: "Contactar creadores de TikTok", owner: "SISTEMA", agent: "Agente de creadores y UGC", detail: demo >= policy.demoHook ? `${policy.launch.creators} creadores del nicho; ${policy.launch.creatorSampleUnits} muestras cuando llegue el lote.` : "Solo si la demostrabilidad sube a 4/5.", costUsd: null }),
    step(policy.launch.listingReadyDaysBefore, { step: "Listing listo para publicar", owner: "SISTEMA", agent: "Copywriter", detail: "Título, 5 bullets, descripción y backend del estudio, pasados por el lint del Agente Listing.", costUsd: null }),
    step(0, { step: "Publicar el listing, activar cupón, Vine y PPC", owner: "CEO", agent: "Estratega de marca", detail: `Cupón ${pct(policy.launch.couponShare)}, Vine (${policy.launch.vineUnits} uds) y campañas Auto/Broad/Exact del plan.`, costUsd: policy.launch.vineFeeUsd }),
  ].sort((a, b) => a.day - b.day);

  // ── departments ──
  const mkAgents: StudioAgent[] = [
    { key: "BRAND_STRATEGIST", name: "Estratega de marca", status: promises.length ? "OK" : "ATENCION",
      summary: promises.length ? `Posiciona sobre ${promises.length} defecto(s) de la competencia que la fábrica puede corregir.` : "Sin defectos corregibles en las reseñas: el posicionamiento se apoya solo en precio y keywords.",
      findings: [positioning, priceStrategy] },
    { key: "COPYWRITER", name: "Copywriter (listing en inglés)", status: kw.title.length ? "OK" : "ATENCION",
      summary: kw.title.length ? `Título de ${title.length} caracteres con «${kw.title.join("», «")}» y ${bullets.length} bullets.` : "Sin keywords de Cerebro/Magnet: el título no puede optimizarse.",
      findings: pending },
    { key: "CREATOR_MANAGER", name: "Agente de creadores y UGC", status: "OK",
      summary: channels[2]!.plan, findings: [] },
  ];
  const dsAgents: StudioAgent[] = [
    { key: "BRAND_DESIGNER", name: "Diseñador de marca", status: input.brand ? "OK" : "ATENCION",
      summary: `Paleta ${pal.primary} · ${pal.secondary} · ${pal.accent} (${pal.mood}); ${input.brand ? `marca ${input.brand.codename}` : "sin marca propuesta todavía"}.`, findings: [] },
    { key: "LISTING_DESIGNER", name: "Diseñador de listing (galería, A+ y vídeo)", status: "OK",
      summary: `7 imágenes con las medidas reales (${sizeLine}), 5 módulos A+ y vídeo de ${video.lengthSec} s.`, findings: [] },
    { key: "PACKAGING_DESIGNER", name: "Diseñador de packaging", status: "OK",
      summary: `Caja ${box.l}×${box.w}×${box.h} cm (${packaging.boxIn.l}×${packaging.boxIn.w}×${packaging.boxIn.h} in) con marcado de origen y FNSKU.`, findings: [] },
  ];
  const statusOf = (a: StudioAgent[]): StudioStatus => (a.some((x) => x.status === "ATENCION") ? "ATENCION" : "OK");
  const departments: StudioDepartment[] = [
    { key: "MARKETING", name: "Marketing", headKey: "HEAD_MARKETING", headName: "Director de Marketing", status: statusOf(mkAgents), agents: mkAgents },
    { key: "DESIGN", name: "Diseño", headKey: "HEAD_DESIGN", headName: "Director de Diseño", status: statusOf(dsAgents), agents: dsAgents },
  ];
  const status = departments.some((d) => d.status === "ATENCION") ? "ATENCION" : "OK";
  const att = [...mkAgents, ...dsAgents].filter((a) => a.status === "ATENCION").map((a) => a.name);

  return {
    policyVersion: policy.version, productId: plan.productId, product: plan.name, status,
    headline: `Lanzamiento de «${plan.name}» el ${onSale.date}: ${promises.length} promesa(s) probadas por las reseñas, ${kw.title.length + kw.bullets.length} keywords en el listing, 7 imágenes y ${steps.length} pasos con fecha${att.length ? `; a vigilar: ${att.join(", ")}` : ""}.`,
    departments,
    marketing: { positioning, buyer, promises, priceStrategy, keywords: kw, listing: { title, bullets, description, pending }, channels, kpis },
    design: {
      identity: {
        brand, palette: { primary: pal.primary, secondary: pal.secondary, accent: pal.accent }, mood: pal.mood, typography: { ...policy.typography },
        logoBrief: `Logotipo tipográfico en ${pal.primary}, símbolo simple que funcione a 32 px (icono de la tienda) y en una tinta sobre kraft.`,
        nameBrief: ["2-3 sílabas, fácil de pronunciar en inglés", "sin describir el producto (registrable)", "dominio .com y usuario de TikTok libres", `lo comprueba el Agente de Marca antes de la solicitud en la USPTO`],
      },
      gallery, aPlus, packaging, video,
    },
    steps,
    honesty: "El estudio prepara y fecha; las fotos, el logo y el nombre los hace una persona, y nadie puede garantizar las ventas. Ningún claim de certificado se escribe sin el certificado.",
  };
}
