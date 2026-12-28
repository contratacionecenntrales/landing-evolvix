/**
 * Mesa de lanzamiento · los departamentos que trabajan para la primera inversión (policy `evolvix-launchdesk-2026.12`).
 *
 * The CEO (2026-12-10): «agentes en cada uno de los puntos: aranceles, agentes de aduanas y trámites de importación, la marca,
 * impuestos, y agentes especiales en cada sector, con departamentos en cada área, para garantizar el éxito del proyecto».
 *
 * Six departments, each a Head with its agents, all working on the Director's plan:
 * - Importación y Aduanas: Agente de Aranceles (tariff cushion and stress on the real lot), Agente de Aduanas y Trámites
 *   (importer of record, broker, bond, ISF, documents, FBA shipment — with dates from the plan), Agente de Compras (MOQ and terms).
 * - Marca y Legal: Agente de Marca (office of the country where it sells, Nice class, filing basis, Brand Registry).
 * - Fiscal: Agente de Impuestos (sales tax, tax forms, where the profit is taxed; profit after tax per scenario at a reference rate).
 * - Sectores: the Head creates one specialist per sector present in the pipeline (a playbook per sector; an unknown sector gets a
 *   general specialist that says so).
 * - Logística: Agente de Logística (volume and weight of the lot, LCL or FCL, booking the freight, dangerous goods, FBA inbound).
 * - Calidad: Agente de Calidad (sample checklist from the competitors' 1-3★ defects, pre-shipment inspection with ANSI/ASQ Z1.4).
 *
 * Deterministic rules over the plan and the evaluation: they compute, check and prepare; they never pay, file or sign. Tariff rates,
 * tax rates and fees are policy references and every agent says what a licensed person (customs broker, trademark attorney, tax
 * advisor) has to confirm. Nobody can guarantee success: the desk makes sure no step is forgotten and every number is stressed.
 */
import {
  computeUnitEconomics, convert, deriveComplianceRequirements,
  type CandidateInput, type Currency, type UnitEconomics,
} from "@evolvix/gatekeeper";

export const LAUNCH_DESK_POLICY = {
  version: "evolvix-launchdesk-2026.12",
  tariff: {
    /** Extra ad-valorem tariff the lot is stressed with (percentage points on the customs value). */
    stressPoints: [0.1, 0.25, 0.5],
    /** Cushion (extra pp until the conservative scenario stops making money): below `warn` → attention, below `block` → blocks. */
    warnCushion: 0.25,
    blockCushion: 0.05,
  },
  customs: {
    /** ISF (10+2) is due at least 24 h before loading: the plan asks for it this many days before the ship leaves. */
    isfDaysBeforeShipping: 3,
    /** Supplier documents and FBA labels are ready this many days before shipping. */
    documentsDaysBeforeShipping: 5,
  },
  trademark: {
    /** Brand Registry is applied for with the application serial number this many days after filing (reference). */
    brandRegistryAfterDays: 7,
  },
  tax: {
    /** Spanish corporate income tax, general rate (reference: the advisor confirms the rate that applies to the company). */
    incomeTaxRate: 0.25,
    incomeTaxLabel: "Impuesto sobre Sociedades (España), tipo general de referencia",
  },
  logistics: {
    /** Above this volume a full 20' container (FCL) usually beats groupage (LCL): ask the forwarder for both. */
    fclQuoteFromCbm: 15,
    /** Usable volume of a 20' container (reference). */
    container20Cbm: 28,
    /** Book the freight with the forwarder this many days before the goods are ready. */
    bookFreightDaysBeforeShipping: 10,
  },
  quality: {
    /** ANSI/ASQ Z1.4, general inspection level II, single sampling, normal inspection: lot size up to → sample size and
     *  acceptance numbers at AQL 2.5 (major) and 4.0 (minor). Critical defects: 0 accepted. Reference table; the inspector confirms. */
    aql: [
      { maxLot: 50, sample: 8, major: 0, minor: 1 },
      { maxLot: 90, sample: 13, major: 1, minor: 1 },
      { maxLot: 150, sample: 20, major: 1, minor: 2 },
      { maxLot: 280, sample: 32, major: 2, minor: 3 },
      { maxLot: 500, sample: 50, major: 3, minor: 5 },
      { maxLot: 1200, sample: 80, major: 5, minor: 7 },
      { maxLot: 3200, sample: 125, major: 7, minor: 10 },
      { maxLot: 10000, sample: 200, major: 10, minor: 14 },
      { maxLot: 35000, sample: 315, major: 14, minor: 21 },
      { maxLot: 150000, sample: 500, major: 21, minor: 21 },
    ],
    /** A defect cluster this common among the competitors' 1-3★ reviews is a must-fix on the samples. */
    mustFixShare: 0.15,
    /** The inspection criteria go to the inspector this many days before the inspection. */
    criteriaDaysBeforeInspection: 3,
  },
  /** One playbook per sector (keys = the sector names of the Top 5 policy). Checks, not legal advice. */
  sectors: {
    Cocina: { niceClasses: [21], focus: "contacto con alimentos, resistencia al calor y lavavajillas", checks: ["Informe de laboratorio de contacto alimentario (FDA 21 CFR) del material exacto", "Prueba de lavavajillas y microondas si el listing lo promete", "Prop 65 si hay pigmentos o recubrimientos"] },
    "Hogar y cocina": { niceClasses: [21], focus: "contacto con alimentos, materiales y embalaje que resista FBA", checks: ["Informe de contacto alimentario (FDA 21 CFR) si toca comida", "Prueba de caída del embalaje (requisitos de preparación FBA)", "Prop 65 según materiales"] },
    Hogar: { niceClasses: [21, 20], focus: "materiales, medidas y embalaje", checks: ["Medidas y peso exactos para no cambiar de tamaño FBA", "Prueba de caída del embalaje", "Prop 65 según materiales"] },
    Mascotas: { niceClasses: [18, 21, 28], focus: "seguridad de materiales, tallas y devoluciones", checks: ["Materiales no tóxicos con informe del proveedor", "Tabla de tallas clara (principal causa de devoluciones)", "Sin declaraciones de salud animal que conviertan el producto en regulado (EPA/FDA-CVM)"] },
    Salud: { niceClasses: [5, 10], focus: "categoría restringida y declaraciones de salud", checks: ["Aprobación de categoría en Amazon (puede estar restringida)", "Sin declaraciones médicas en el listing", "Registro FDA si es suplemento o dispositivo"] },
    Belleza: { niceClasses: [3], focus: "cosméticos (MoCRA) y caducidad", checks: ["Registro de instalación y listado de producto en la FDA (MoCRA) si es cosmético", "Lista de ingredientes INCI en el envase", "Fecha de caducidad y lote (Amazon rechaza sin ellos)"] },
    Electrónica: { niceClasses: [9], focus: "FCC, baterías y garantía", checks: ["Declaración FCC (SDoC) o certificación si emite radio", "UN38.3 y hoja de seguridad si lleva litio (revisión hazmat de Amazon)", "Manual en inglés y garantía"] },
    Deporte: { niceClasses: [28], focus: "durabilidad y tallas", checks: ["Pruebas de carga o resistencia si el listing da cifras", "Tabla de tallas", "Advertencias de uso"] },
    "Deporte y aire libre": { niceClasses: [28, 22], focus: "durabilidad, intemperie y tallas", checks: ["Pruebas de resistencia a intemperie si se anuncia", "Tabla de tallas", "Advertencias de uso"] },
    Bebé: { niceClasses: [21, 25, 28], focus: "producto infantil (CPSIA) — riesgo alto", checks: ["Certificado de producto infantil (CPC) con laboratorio acreditado por la CPSC", "Etiqueta de trazabilidad permanente", "Aprobación de categoría en Amazon si aplica"] },
    Juguetes: { niceClasses: [28], focus: "seguridad de juguetes (ASTM F963, CPSIA)", checks: ["Ensayo ASTM F963 y CPC", "Advertencias de piezas pequeñas", "Aprobación de juguetes en temporada alta (Amazon)"] },
    Bricolaje: { niceClasses: [8, 7], focus: "seguridad y especificaciones técnicas", checks: ["Especificaciones exactas (medidas, materiales)", "Advertencias de seguridad", "Certificación UL si es eléctrico"] },
    "Jardín": { niceClasses: [8, 21], focus: "pesticidas y materiales", checks: ["Si elimina plagas es pesticida (registro EPA)", "Resistencia UV si se anuncia", "Embalaje para productos voluminosos"] },
    Oficina: { niceClasses: [16], focus: "materiales y cantidades", checks: ["Cantidad por paquete exacta en el título", "Prop 65 según tintas o plásticos", "Embalaje"] },
    Motor: { niceClasses: [12], focus: "compatibilidad de vehículos", checks: ["Tabla de compatibilidad (marca, modelo, año)", "Advertencias de instalación", "Sin piezas reguladas por la NHTSA sin certificación"] },
  } as Readonly<Record<string, { niceClasses: readonly number[]; focus: string; checks: readonly string[] }>>,
} as const;
type Widen<T> = T extends string ? string : T extends number ? number : T extends readonly unknown[] ? T : T extends object ? { readonly [K in keyof T]: Widen<T[K]> } : T;
export type LaunchDeskPolicy = Widen<typeof LAUNCH_DESK_POLICY>;

export type DeskStatus = "OK" | "ATENCION" | "BLOQUEA";

export interface DeskStep {
  day: number;
  step: string;
  owner: "SISTEMA" | "CEO";
  kind: "PAGO" | "PUBLICAR" | "TRAMITE" | "AUTO" | "REVISION";
  costEur: number | null;
  detail: string;
  /** The desk agent that prepared it. */
  agent: string;
}

export interface DeskAgent {
  key: string;
  name: string;
  status: DeskStatus;
  summary: string;
  findings: string[];
  /** What a licensed person has to confirm (never skipped). */
  confirmWith: string | null;
}

export interface DeskDepartment {
  key: "IMPORT" | "LOGISTICS" | "QUALITY" | "LEGAL" | "TAX" | "SECTORS";
  name: string;
  headKey: string;
  headName: string;
  status: DeskStatus;
  agents: DeskAgent[];
}

export interface DeskReport {
  policyVersion: string;
  status: DeskStatus;
  headline: string;
  departments: DeskDepartment[];
  /** Steps the desk adds to the Director's action plan (days from the plan's start). */
  steps: DeskStep[];
  blockers: string[];
  tariff: {
    customsValuePerUnit: number;
    dutyRate: number;
    additionalTariffRate: number;
    dutiesPerUnit: number;
    /** Extra pp on the customs value until the conservative scenario stops making money (null = it never does within 300 pp). */
    cushionPoints: number | null;
    stress: Array<{ extraPoints: number; landedPerUnit: number; netMargin: number; lotProfitDeltaEur: number; baseProfitEur: number; conservativeProfitEur: number }>;
  };
  tax: { rate: number; label: string; afterTax: Array<{ key: string; label: string; profitEur: number; taxEur: number; afterTaxEur: number }> };
  logistics: { cbm: number; weightKg: number; chargeable: string; freightEur: number; mode: string; suggestFcl: boolean };
  quality: { lot: number; sample: number; acceptMajor: number; acceptMinor: number; mustFix: Array<{ theme: string; share: number; solvable: boolean; fixCostPerUnit: number }> };
  /** Sector specialists created by the Head of Sectors (one per sector in the pipeline). */
  specialists: Array<{ key: string; sector: string; products: number; hasPlaybook: boolean; isChosen: boolean }>;
}

export interface DeskInput {
  /** The candidate with the marketplace where it is sold as primary. */
  candidate: CandidateInput;
  sector: string;
  /** Sectors of the pipeline's candidates (one specialist each), with how many products. */
  pipelineSectors: Array<{ sector: string; products: number }>;
  units: number;
  ue: UnitEconomics;
  currency: Currency;
  /** Day offsets of the plan. */
  days: { po: number; shipped: number; arrival: number; onSale: number; negotiation: number; inspection?: number };
  scenarios: Array<{ key: string; label: string; profitEur: number }>;
  moq: number;
  /** Product budget in EUR (to tell how much an MOQ lot would need). */
  budgetEur: number;
  /** Trademark office of the country where it sells and its official fee in EUR (from the Director's policy). */
  trademark: { office: string; feeEur: number } | null;
  region: string;
}

const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const pp = (x: number) => `${Math.round(x * 100)} pp`;
const eur = (x: number) => `${Math.round(x).toLocaleString("es-ES")} €`;
const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const n2 = (x: number) => r2(x).toLocaleString("es-ES");
const worst = (xs: DeskStatus[]): DeskStatus => (xs.includes("BLOQUEA") ? "BLOQUEA" : xs.includes("ATENCION") ? "ATENCION" : "OK");
const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").toUpperCase().replace(/^_|_$/g, "");

/** Everything the four departments say and prepare for one plan. Pure. */
export function launchDesk(d: DeskInput, policy: LaunchDeskPolicy = LAUNCH_DESK_POLICY): DeskReport {
  const c = d.candidate;
  const market = c.markets.find((m) => m.marketplace === c.primaryMarketplace)!;
  const toEur = (local: number) => convert(local, d.currency, "EUR", c.fx);
  const steps: DeskStep[] = [];
  const blockers: string[] = [];
  const cons = d.scenarios.find((s) => s.key === "CONSERVADOR") ?? d.scenarios[0]!;
  const base = d.scenarios.find((s) => s.key === "BASE") ?? d.scenarios[0]!;
  const seaFreight = c.sourcing.incoterm !== "DDP" && (c.sourcing.freight?.mode === "SEA_LCL" || c.sourcing.freight?.mode === "SEA_FCL");
  const us = d.region === "US";

  // ── Importación y Aduanas · Agente de Aranceles ──
  const l = d.ue.landed;
  const ueAt = (extra: number) => computeUnitEconomics(c.product, { ...c.sourcing, unitsPerShipment: d.units }, { ...market, additionalTariffRate: market.additionalTariffRate + extra }, c.fx);
  const lotDeltaEur = (extra: number) => toEur((ueAt(extra).netProfit - d.ue.netProfit) * d.units);
  const stress = policy.tariff.stressPoints.map((x) => {
    const u = ueAt(x);
    const delta = lotDeltaEur(x);
    return { extraPoints: x, landedPerUnit: r2(u.landed.total), netMargin: r4(u.netMargin), lotProfitDeltaEur: r2(delta), baseProfitEur: r2(base.profitEur + delta), conservativeProfitEur: r2(cons.profitEur + delta) };
  });
  let cushion: number | null = null;
  if (cons.profitEur <= 0) cushion = 0;
  else if (cons.profitEur + lotDeltaEur(3) < 0) {
    let lo = 0;
    let hi = 3;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (cons.profitEur + lotDeltaEur(mid) >= 0) lo = mid; else hi = mid; }
    cushion = lo;
  }
  // a conservative scenario that already loses money is the Director's condition (no losses in the bad case), not a tariff problem:
  // the tariff agent warns, it blocks only a plan that makes money today and loses it with a small tariff rise
  const consLoses = cons.profitEur <= 0;
  const tariffStatus: DeskStatus = consLoses ? "ATENCION" : cushion !== null && cushion < policy.tariff.blockCushion ? "BLOQUEA" : cushion !== null && cushion < policy.tariff.warnCushion ? "ATENCION" : "OK";
  const dutiesPerUnit = l.duty + l.additionalTariff + l.mpf + l.hmf;
  const tariffFindings = [
    `Valor en aduana ${r2(l.customsValue)} ${d.currency}/ud (${us ? "FOB, como cobra EE. UU." : "CIF"}); arancel ${pct(market.dutyRate)} + adicional ${pct(market.additionalTariffRate)}${us ? " + MPF y HMF" : ""} = ${r2(dutiesPerUnit)} ${d.currency}/ud (${eur(toEur(dutiesPerUnit * d.units))} el lote).`,
    consLoses ? "El escenario conservador ya pierde dinero sin ninguna subida de aranceles: no hay colchón arancelario (el Director lo trata en sus condiciones)."
      : cushion === null ? "Aunque el arancel adicional subiera 300 pp, el escenario conservador seguiría ganando dinero."
      : `El escenario conservador deja de ganar dinero si el arancel adicional sube ${pp(cushion)} más (colchón arancelario).`,
    ...stress.map((s) => `Con +${pp(s.extraPoints)} de arancel: coste aterrizado ${s.landedPerUnit} ${d.currency}/ud, margen ${pct(s.netMargin)}, beneficio base ${eur(s.baseProfitEur)} y conservador ${eur(s.conservativeProfitEur)}.`),
    "La evaluación no trae el código arancelario (HTS): el tipo aplicado es el del formulario y hay que confirmarlo con la clasificación oficial.",
  ];
  if (tariffStatus === "BLOQUEA") blockers.push(`Aranceles: el colchón arancelario es de solo ${pp(cushion ?? 0)}; una subida pequeña hace perder dinero al escenario conservador.`);
  steps.push({ day: 0, step: "Confirmar el código arancelario (HTS) y el arancel total", owner: "CEO", kind: "TRAMITE", costEur: null, agent: "TARIFF_AGENT",
    detail: `Con el agente de aduanas, antes del pedido: código HTS del producto, arancel general y adicionales vigentes para origen ${c.sourcing.originCountry}. El plan usa ${pct(market.dutyRate)} + ${pct(market.additionalTariffRate)}; si es más, el Director recalcula.` });
  const tariffAgent: DeskAgent = {
    key: "TARIFF_AGENT", name: "Agente de Aranceles", status: tariffStatus,
    summary: consLoses ? `Aranceles ${r2(dutiesPerUnit)} ${d.currency}/ud; sin colchón: el caso malo ya pierde dinero.` : cushion === null ? `Aranceles ${r2(dutiesPerUnit)} ${d.currency}/ud; el plan aguanta cualquier subida razonable.` : `Aranceles ${r2(dutiesPerUnit)} ${d.currency}/ud; colchón de ${pp(cushion)} antes de perder dinero en el caso malo.`,
    findings: tariffFindings, confirmWith: "Un agente de aduanas con licencia (customs broker) confirma la clasificación HTS y los aranceles vigentes.",
  };

  // ── Importación y Aduanas · Agente de Aduanas y Trámites ──
  const customsFindings: string[] = [];
  if (us) {
    steps.push({ day: 0, step: "Dar de alta al importador (IOR) en EE. UU.", owner: "CEO", kind: "TRAMITE", costEur: null, agent: "CUSTOMS_AGENT",
      detail: "Amazon no actúa como importador: tu empresa figura como Importer of Record con un EIN del IRS o un número de importador de la CBP (formulario 5106). El agente de aduanas lo tramita." });
    steps.push({ day: d.days.po, step: "Contratar agente de aduanas y fianza de importación", owner: "CEO", kind: "TRAMITE", costEur: null, agent: "CUSTOMS_AGENT",
      detail: `Poder al agente (CBP 5291) y fianza (single-entry para un envío o continua si habrá más). Sus honorarios van en los costes fijos del envío de la evaluación (${r2(l.fixedShipmentCosts * d.units)} ${d.currency}); confírmalos con su presupuesto.` });
    if (seaFreight) steps.push({ day: Math.max(d.days.po + 1, d.days.shipped - policy.customs.isfDaysBeforeShipping), step: "Presentar el ISF (10+2)", owner: "CEO", kind: "TRAMITE", costEur: null, agent: "CUSTOMS_AGENT",
      detail: "Lo presenta el agente de aduanas al menos 24 h antes de cargar el contenedor en China (sin él, multa de la CBP). Necesita los datos del proveedor y del transitario." });
    customsFindings.push("Importador: tu empresa (IOR), nunca Amazon.", seaFreight ? "Marítimo: ISF 10+2 antes de cargar; despacho con la entrada CBP 7501 al llegar." : "Aéreo o DDP: sin ISF; confirma quién despacha.");
  } else {
    customsFindings.push(`Despacho en ${d.region}: el agente de aduanas presenta la declaración y se paga el IVA de importación (recuperable).`);
  }
  steps.push({ day: Math.max(d.days.po + 1, d.days.shipped - policy.customs.documentsDaysBeforeShipping), step: "Documentos del envío y etiquetas FBA", owner: "CEO", kind: "TRAMITE", costEur: null, agent: "CUSTOMS_AGENT",
    detail: "Factura comercial y packing list del proveedor (con el valor real), conocimiento de embarque del transitario; plan de envío en Seller Central y etiquetas FNSKU en cada unidad y en las cajas." });
  customsFindings.push(`Calendario: pedido día ${d.days.po}, salida de China día ${d.days.shipped}, llegada día ${d.days.arrival}, a la venta día ${d.days.onSale}.`,
    "El despacho y el pago de aranceles ya están en el plan del Director (paso «Aduana: aranceles e impuestos»).");
  const customsAgent: DeskAgent = { key: "CUSTOMS_AGENT", name: "Agente de Aduanas y Trámites de Importación", status: "OK",
    summary: us ? `Importador, agente, fianza${seaFreight ? ", ISF" : ""} y documentos con fecha en el plan.` : "Despacho y documentos con fecha en el plan.",
    findings: customsFindings, confirmWith: "El agente de aduanas presenta los trámites ante la CBP en tu nombre (el sistema no puede hacerlo)." };

  // ── Importación y Aduanas · Agente de Compras ──
  const moqOk = d.units >= d.moq;
  const purchasingFindings = moqOk
    ? [`El lote de ${d.units} uds cumple el pedido mínimo (${d.moq}).`, "Pide precio por tramos (1×, 2× y 3× el lote) para el segundo pedido y pago 30/70 con Trade Assurance."]
    : [`El proveedor pide ${d.moq} uds y el presupuesto llega a ${d.units}: negociar un primer pedido de ${d.units} (habitual con un recargo pequeño por unidad) o subir el presupuesto a ~${eur(d.budgetEur * (d.moq / d.units))}.`,
       `Mensaje propuesto: «We would like to start with a trial order of ${d.units} units at the quoted price. If the first order sells as planned we will reorder at ${d.moq}+ units. Can you accept it, or tell us the unit price for ${d.units} units?»`,
       "Si no acepta: otro proveedor del radar con un pedido mínimo menor, antes que subir la inversión."];
  if (!moqOk) steps.push({ day: d.days.negotiation, step: `Negociar el pedido mínimo (${d.units} en vez de ${d.moq})`, owner: "SISTEMA", kind: "AUTO", costEur: null, agent: "PURCHASING_AGENT",
    detail: "El Agente de Compras deja el mensaje preparado; lo envía una persona al proveedor por Alibaba o correo." });
  const purchasingAgent: DeskAgent = { key: "PURCHASING_AGENT", name: "Agente de Compras (proveedor y pedido mínimo)", status: moqOk ? "OK" : "ATENCION",
    summary: moqOk ? "El lote cumple el pedido mínimo del proveedor." : `Negociar el pedido mínimo: ${d.units} frente a ${d.moq}.`, findings: purchasingFindings, confirmWith: null };

  // ── Logística · Agente de Logística (transitario y envío a FBA) ──
  const dim = c.product.dimensions;
  const unitCbm = (dim.lengthCm * dim.widthCm * dim.heightCm) / 1e6;
  const cbm = unitCbm * d.units;
  const weightKg = dim.weightKg * d.units;
  const mode = c.sourcing.incoterm === "DDP" ? "DDP" : c.sourcing.freight?.mode ?? "SIN_FLETE";
  const sea = mode === "SEA_LCL" || mode === "SEA_FCL";
  const chargeable = sea ? `${n2(Math.max(cbm, weightKg / 1000))} m³ facturables (regla peso/volumen 1 m³ = 1000 kg)` : mode === "AIR" || mode === "EXPRESS" ? `${n2(Math.max(weightKg, (cbm * 1e6) / 6000))} kg facturables (peso volumétrico ÷ 6000)` : "incluido en el precio DDP";
  const freightEur = toEur((l.freight + l.insurance) * d.units);
  const suggestFcl = mode === "SEA_LCL" && cbm >= policy.logistics.fclQuoteFromCbm;
  const dangerous = c.product.attributes.lithiumBattery || c.product.attributes.aerosol || c.product.attributes.containsChemicals;
  let logisticsStatus: DeskStatus = "OK";
  const logisticsFindings = [
    `Lote: ${d.units} uds × ${n2(unitCbm * 1000)} litros = ${n2(cbm)} m³ y ${n2(weightKg)} kg; ${chargeable}.`,
    mode === "DDP" ? "Incoterm DDP: el proveedor entrega en destino con aranceles pagados; confirma por escrito quién figura como importador." :
      `Flete ${mode === "SEA_LCL" ? "marítimo en grupaje (LCL)" : mode === "SEA_FCL" ? "marítimo en contenedor completo (FCL)" : mode === "AIR" ? "aéreo" : mode === "EXPRESS" ? "exprés" : "sin cotizar"}: ${eur(freightEur)} el lote con seguro (${n2(c.sourcing.freight?.transitDays ?? 0)} días puerto a almacén).`,
    suggestFcl ? `Con ${n2(cbm)} m³ pide también precio de un contenedor de 20' (≈ ${policy.logistics.container20Cbm} m³): a partir de ~${policy.logistics.fclQuoteFromCbm} m³ suele salir más barato que el grupaje.` :
      `Ocupa el ${Math.round((cbm / policy.logistics.container20Cbm) * 100)} % de un contenedor de 20': el grupaje es lo razonable.`,
    "Envío a FBA: plan de envío en Seller Central antes de la salida; Amazon asigna los almacenes (la tarifa de distribución del envío puede variar según la opción elegida).",
  ];
  if (dangerous) { logisticsStatus = "ATENCION"; logisticsFindings.push("Mercancía peligrosa (litio, aerosol o químicos): el transitario debe aceptarla (hoja de seguridad, UN38.3 si hay litio) y Amazon la revisa como hazmat antes de recibirla."); }
  if (c.product.attributes.fragile) { logisticsStatus = "ATENCION"; logisticsFindings.push("Frágil: cajas máster con separadores y prueba de caída antes de enviar (Amazon cobra o rechaza las unidades dañadas)."); }
  if (mode === "SIN_FLETE") { logisticsStatus = "ATENCION"; logisticsFindings.push("La evaluación no trae cotización de flete: pídela al transitario antes del pedido."); }
  if (mode !== "DDP") steps.push({ day: Math.max(d.days.po + 1, d.days.shipped - policy.logistics.bookFreightDaysBeforeShipping), step: `Reservar el flete con el transitario (${n2(cbm)} m³${suggestFcl ? ", pedir también FCL" : ""})`, owner: "CEO", kind: "TRAMITE", costEur: null, agent: "FREIGHT_AGENT",
    detail: `Reserva de ${mode === "SEA_LCL" ? "grupaje" : mode === "SEA_FCL" ? "contenedor" : "espacio aéreo"} desde ${c.sourcing.originCountry} hasta el almacén de Amazon que asigne el plan de envío; el pago va en el saldo del día de salida.` });
  const freightAgent: DeskAgent = { key: "FREIGHT_AGENT", name: "Agente de Logística (transitario y envío a FBA)", status: logisticsStatus,
    summary: `${n2(cbm)} m³ y ${n2(weightKg)} kg; ${mode === "DDP" ? "DDP" : `${eur(freightEur)} de flete`}${suggestFcl ? "; pedir precio de contenedor" : ""}${dangerous ? "; mercancía peligrosa" : ""}.`,
    findings: logisticsFindings, confirmWith: mode === "DDP" ? null : "El transitario (freight forwarder) confirma el precio, la salida y si acepta la mercancía." };

  // ── Calidad · Agente de Calidad (muestras e inspección) ──
  const aqlRow = policy.quality.aql.find((r) => d.units <= r.maxLot) ?? policy.quality.aql[policy.quality.aql.length - 1]!;
  const sample = Math.min(aqlRow.sample, d.units);
  const clusters = [...(c.reviews?.defectClusters ?? [])].sort((a, b) => b.shareOfNegativeReviews - a.shareOfNegativeReviews || a.theme.localeCompare(b.theme));
  const mustFix = clusters.filter((x) => x.shareOfNegativeReviews >= policy.quality.mustFixShare);
  let qualityStatus: DeskStatus = "OK";
  const qualityFindings: string[] = [];
  if (!clusters.length) { qualityStatus = "ATENCION"; qualityFindings.push("Sin reseñas 1-3★ minadas: la lista de las muestras no sabe qué fallos tiene la competencia (el piloto automático las mina si hay Xray con ASIN)."); }
  for (const x of mustFix) {
    qualityFindings.push(x.solvable
      ? `Exigir en la muestra: corregir «${x.theme}» (${pct(x.shareOfNegativeReviews)} de las quejas de la competencia; +${n2(x.fixCostPerUnit)} ${c.sourcing.currency}/ud).`
      : `«${x.theme}» (${pct(x.shareOfNegativeReviews)} de las quejas) no tiene arreglo de fábrica: no lo prometas en el listing y diferénciate en otra cosa.`);
    if (!x.solvable && qualityStatus === "OK") qualityStatus = "ATENCION";
  }
  if (clusters.length && !mustFix.length) qualityFindings.push(`Ningún defecto de la competencia pasa del ${pct(policy.quality.mustFixShare)} de las quejas: revisa los ${clusters.length} temas en la muestra.`);
  qualityFindings.push(`Inspección del lote (${d.units} uds, ANSI/ASQ Z1.4 nivel II): ${sample} unidades al azar; críticos 0, graves ≤ ${aqlRow.major} (AQL 2,5), leves ≤ ${aqlRow.minor} (AQL 4,0). Si se supera, el lote no sale hasta que el proveedor lo repase.`,
    `En la inspección: medidas y peso (${n2(dim.lengthCm)}×${n2(dim.widthCm)}×${n2(dim.heightCm)} cm, ${n2(dim.weightKg)} kg; un cambio puede subir la tarifa FBA), etiquetas FNSKU, embalaje${c.product.attributes.fragile ? ", prueba de caída" : ""} y los arreglos exigidos en la muestra.`);
  steps.push({ day: 0, step: "Enviar a las fábricas la lista de lo que debe corregir la muestra", owner: "SISTEMA", kind: "AUTO", costEur: null, agent: "QUALITY_AGENT",
    detail: mustFix.length ? `Con la petición de muestras: ${mustFix.filter((x) => x.solvable).map((x) => x.theme).join(" · ") || "sin arreglos posibles"}.` : "Con la petición de muestras: medidas, materiales y embalaje." });
  if (d.days.inspection !== undefined) steps.push({ day: Math.max(d.days.po + 1, d.days.inspection - policy.quality.criteriaDaysBeforeInspection), step: `Criterios de inspección al inspector (muestra de ${sample})`, owner: "SISTEMA", kind: "AUTO", costEur: null, agent: "QUALITY_AGENT",
    detail: `AQL 2,5 / 4,0, críticos 0; lista de defectos de la muestra aprobada. El inspector externo los aplica en la fábrica.` });
  const qualityAgent: DeskAgent = { key: "QUALITY_AGENT", name: "Agente de Calidad (muestras e inspección)", status: qualityStatus,
    summary: `${mustFix.length ? `${mustFix.length} defecto(s) frecuente(s) de la competencia para la muestra` : clusters.length ? "Sin defectos dominantes en la competencia" : "Sin reseñas minadas"}; inspección de ${sample} uds (graves ≤ ${aqlRow.major}).`,
    findings: qualityFindings, confirmWith: "Una empresa de inspección externa aplica los criterios en la fábrica antes de pagar el saldo." };

  // ── Marca y Legal · Agente de Marca ──
  const playbook = policy.sectors[d.sector];
  const niceClass = playbook?.niceClasses[0] ?? null;
  const trademarkFindings: string[] = [];
  let trademarkStatus: DeskStatus = "OK";
  if (c.legal.trademarkConflict) {
    trademarkStatus = "BLOQUEA";
    blockers.push("Marca: la evaluación marca un conflicto de marca; hace falta otro nombre antes de registrar y fabricar el embalaje.");
    trademarkFindings.push("La evaluación indica conflicto de marca: no registres ni imprimas el embalaje con ese nombre.");
  }
  if (d.trademark) {
    trademarkFindings.push(`Oficina: ${d.trademark.office} (la que pide Amazon Brand Registry en ${d.region === "US" ? "EE. UU." : d.region}); tasa oficial ${eur(d.trademark.feeEur)} por clase.`,
      niceClass ? `Clase de Niza ${niceClass} para ${d.sector.toLowerCase()}${playbook!.niceClasses.length > 1 ? ` (otras posibles: ${playbook!.niceClasses.slice(1).join(", ")})` : ""}.` : "Sector sin clase de referencia: la elige el abogado según el producto.");
    if (d.trademark.office === "USPTO") {
      trademarkFindings.push("Base de la solicitud: intención de uso (1(b)) si aún no vendes en EE. UU.; después se presenta la declaración de uso (tiene su propia tasa).",
        "Una empresa con sede fuera de EE. UU. debe presentar la solicitud con un abogado colegiado en EE. UU. (norma de la USPTO): sus honorarios no están en el plan.");
      if (trademarkStatus === "OK") trademarkStatus = "ATENCION";
    }
    steps.push({ day: 0, step: "Buscar el nombre de la marca antes de registrarlo", owner: "CEO", kind: "TRAMITE", costEur: null, agent: "TRADEMARK_AGENT",
      detail: `Búsqueda en la base de datos de la ${d.trademark.office} y en Amazon del nombre y de nombres parecidos en la clase ${niceClass ?? "elegida"}; si hay uno igual o parecido, otro nombre.` });
    steps.push({ day: policy.trademark.brandRegistryAfterDays, step: "Inscribir la marca en Amazon Brand Registry", owner: "CEO", kind: "TRAMITE", costEur: null, agent: "TRADEMARK_AGENT",
      detail: "Con el número de solicitud basta (no hace falta esperar a la concesión): desbloquea contenido A+, vídeo, Sponsored Brands y la protección del listing." });
  }
  const trademarkAgent: DeskAgent = { key: "TRADEMARK_AGENT", name: `Agente de Marca${d.trademark ? ` (${d.trademark.office} y Brand Registry)` : ""}`, status: trademarkStatus,
    summary: c.legal.trademarkConflict ? "Conflicto de marca: hace falta otro nombre." : d.trademark ? `Marca en la ${d.trademark.office}, clase ${niceClass ?? "por definir"}, y Brand Registry con el número de solicitud.` : "Sin oficina de marca de referencia para este mercado.",
    findings: trademarkFindings, confirmWith: d.trademark?.office === "USPTO" ? "Un abogado de marcas colegiado en EE. UU. presenta la solicitud." : "Un agente de marcas revisa la búsqueda y la clase." };

  // ── Fiscal · Agente de Impuestos ──
  const rate = policy.tax.incomeTaxRate;
  const afterTax = d.scenarios.map((s) => { const tax = s.profitEur > 0 ? s.profitEur * rate : 0; return { key: s.key, label: s.label, profitEur: r2(s.profitEur), taxEur: r2(tax), afterTaxEur: r2(s.profitEur - tax) }; });
  const baseAfter = afterTax.find((a) => a.key === "BASE") ?? afterTax[0]!;
  const taxFindings = us
    ? ["Impuesto de ventas (sales tax): lo cobra y lo ingresa Amazon como facilitador del marketplace; no afecta a tu margen.",
       "En Seller Central, entrevista fiscal con el formulario W-8BEN-E (empresa no estadounidense): evita retenciones en los pagos.",
       "Impuesto sobre el beneficio: con el convenio España–EE. UU. el beneficio de la empresa tributa en España salvo que haya establecimiento permanente en EE. UU.; confírmalo con el asesor (el stock en almacenes de Amazon se revisa caso a caso).",
       "La mercancía va de China a EE. UU. sin pasar por España: esas ventas no llevan IVA español.",
       `Beneficio base ${eur(baseAfter.profitEur)} − ${rate * 100} % de impuesto de referencia = ${eur(baseAfter.afterTaxEur)} después de impuestos.`,
       "Guarda los informes de liquidación de Amazon y las facturas del proveedor, del flete y de aduanas: son el soporte contable."]
    : ["IVA: el precio de venta lo incluye y el sistema lo descuenta; el de importación se recupera en la declaración.",
       ...(market.marketplace === "AMAZON_PT"
         ? ["Portugal se vende en amazon.es: con el stock en España son ventas a distancia dentro de la UE. Por encima de 10.000 € al año de esas ventas se cobra el IVA portugués (23 %, el que usa el sistema) y se declara en España por la ventanilla única (OSS); el asesor fiscal da de alta la OSS."]
         : []),
       `Beneficio base ${eur(baseAfter.profitEur)} − ${rate * 100} % de impuesto de referencia = ${eur(baseAfter.afterTaxEur)} después de impuestos.`];
  if (us) steps.push({ day: 0, step: "Entrevista fiscal en Seller Central (W-8BEN-E)", owner: "CEO", kind: "TRAMITE", costEur: null, agent: "TAX_AGENT",
    detail: "Datos de la empresa española y su NIF; con el convenio España–EE. UU. evita retenciones. El asesor fiscal lo revisa." });
  const taxAgent: DeskAgent = { key: "TAX_AGENT", name: "Agente de Impuestos (EE. UU. y España)", status: "OK",
    summary: `Después de impuestos (${rate * 100} % de referencia): base ${eur(baseAfter.afterTaxEur)}.`, findings: taxFindings,
    confirmWith: "El asesor fiscal confirma el tipo del Impuesto sobre Sociedades que aplica a tu empresa y que no hay establecimiento permanente en EE. UU." };

  // ── Sectores · one specialist per sector in the pipeline ──
  const sectors = new Map<string, number>();
  for (const s of d.pipelineSectors) sectors.set(s.sector, (sectors.get(s.sector) ?? 0) + s.products);
  if (!sectors.has(d.sector)) sectors.set(d.sector, 1);
  const requirements = deriveComplianceRequirements(c.product.attributes, [d.region === "UK" ? "UK" : d.region === "EU" ? "EU" : "US"], c.legal);
  const specialists: DeskReport["specialists"] = [];
  const sectorAgents: DeskAgent[] = [...sectors.entries()].sort((a, b) => Number(b[0] === d.sector) - Number(a[0] === d.sector) || a[0].localeCompare(b[0])).map(([sector, products]) => {
    const pb = policy.sectors[sector];
    const key = `SECTOR_${slug(sector) || "GENERAL"}`;
    const isChosen = sector === d.sector;
    specialists.push({ key, sector, products, hasPlaybook: Boolean(pb), isChosen });
    if (!isChosen) {
      return { key, name: `Especialista de ${sector}`, status: "OK" as DeskStatus, summary: `Vigila ${products} producto(s) del pipeline en ${sector.toLowerCase()}${pb ? ` (${pb.focus})` : ""}.`,
        findings: pb ? pb.checks.map((x) => `Lo revisará en cada producto del sector: ${x}.`) : ["Sector sin manual propio: aplica las reglas generales y las de Compliance."], confirmWith: null };
    }
    const findings: string[] = [];
    let status: DeskStatus = "OK";
    if (pb) findings.push(`Foco del sector: ${pb.focus}.`, ...pb.checks.map((x) => `Comprobar: ${x}.`));
    else findings.push("Sector sin manual propio: el Head de Sectores aplica las reglas generales y pide a Compliance la revisión normativa.");
    for (const r of requirements) {
      findings.push(`${r.title} (${r.authority}): ${r.status === "OBTAINED" ? "obtenido" : r.status === "FEASIBLE" ? "pendiente, factible" : "NO factible"}.`);
      if (r.status === "NOT_FEASIBLE") { status = "BLOQUEA"; blockers.push(`Sector ${sector}: «${r.title}» no es factible para este producto.`); }
      else if (r.status === "FEASIBLE" && status === "OK") status = "ATENCION";
    }
    if (c.legal.gatedCategory) { findings.push("Categoría restringida en Amazon: pide la aprobación antes de enviar el stock."); if (status === "OK") status = "ATENCION"; }
    const pending = requirements.filter((r) => r.status === "FEASIBLE");
    if (pending.length) steps.push({ day: d.days.po, step: `Certificados del sector (${pending.length}) antes de enviar`, owner: "CEO", kind: "TRAMITE", costEur: null, agent: key,
      detail: `Pide al proveedor o a un laboratorio: ${pending.map((r) => r.title).join(" · ")}. Sin ellos Amazon puede bloquear el listing o el envío.` });
    return { key, name: `Especialista de ${sector}`, status,
      summary: `${pending.length ? `${pending.length} requisito(s) pendiente(s) antes de enviar` : "Sin requisitos pendientes"}${pb ? ` · ${pb.focus}` : ""}.`, findings,
      confirmWith: requirements.length ? "Un laboratorio acreditado emite los informes; Compliance verifica los documentos." : null };
  });

  const departments: DeskDepartment[] = [
    { key: "IMPORT", name: "Importación y Aduanas", headKey: "HEAD_IMPORT", headName: "Head of Import & Customs", status: "OK", agents: [tariffAgent, customsAgent, purchasingAgent] },
    { key: "LOGISTICS", name: "Logística", headKey: "HEAD_LOGISTICS", headName: "Head of Logistics", status: "OK", agents: [freightAgent] },
    { key: "QUALITY", name: "Calidad", headKey: "HEAD_QUALITY", headName: "Head of Quality", status: "OK", agents: [qualityAgent] },
    { key: "LEGAL", name: "Marca y Legal", headKey: "HEAD_LEGAL", headName: "Head of Brand & Legal", status: "OK", agents: [trademarkAgent] },
    { key: "TAX", name: "Fiscal", headKey: "HEAD_TAX", headName: "Head of Tax", status: "OK", agents: [taxAgent] },
    { key: "SECTORS", name: "Sectores", headKey: "HEAD_SECTORS", headName: "Head of Sector Specialists", status: "OK", agents: sectorAgents },
  ].map((dep) => ({ ...dep, status: worst(dep.agents.map((a) => a.status)) })) as DeskDepartment[];
  const status = worst(departments.map((x) => x.status));
  const attention = departments.flatMap((x) => x.agents).filter((a) => a.status === "ATENCION").length;
  const agentsCount = departments.reduce((s, x) => s + x.agents.length, 0);
  const headline = status === "BLOQUEA" ? `Mesa de lanzamiento: ${blockers.length} bloqueo(s) — ${blockers[0]}`
    : `Mesa de lanzamiento: ${departments.length} departamentos y ${agentsCount} agentes trabajan en el plan; ${attention ? `${attention} punto(s) a vigilar` : "todo en orden"} y ${steps.length} trámites con fecha.`;
  return {
    policyVersion: policy.version, status, headline, departments, steps: steps.sort((a, b) => a.day - b.day), blockers,
    tariff: { customsValuePerUnit: r2(l.customsValue), dutyRate: market.dutyRate, additionalTariffRate: market.additionalTariffRate, dutiesPerUnit: r2(dutiesPerUnit), cushionPoints: cushion === null ? null : r4(cushion), stress },
    tax: { rate, label: policy.tax.incomeTaxLabel, afterTax },
    logistics: { cbm: r2(cbm), weightKg: r2(weightKg), chargeable, freightEur: r2(freightEur), mode, suggestFcl },
    quality: { lot: d.units, sample, acceptMajor: aqlRow.major, acceptMinor: aqlRow.minor, mustFix: mustFix.map((x) => ({ theme: x.theme, share: x.shareOfNegativeReviews, solvable: x.solvable, fixCostPerUnit: x.fixCostPerUnit })) },
    specialists,
  };
}
