import { evaluateCandidate, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { describe, expect, it } from "vitest";
import {
  awaitsDecision, buildBriefing, chunks, InMemoryJarvisData, matchProducts, matchStem, memoryFromMessage, proposeDecision,
  routeMessage, summarizeEvaluation, type DelegatedOutcome,
} from "../src/index.js";
import { AS_OF, silicone } from "./helpers.js";

describe("routeMessage", () => {
  it("routes the CEO's reference order to Hunter + Sourcing + CFO, US and EU", () => {
    const r = routeMessage("Analiza este nicho de suplementos para USA y Europa, dime si pasa nuestros 12 filtros y prepárame el escandallo");
    expect(r.agents).toEqual(["HUNTER", "SOURCING", "CFO"]);
    expect(r.regions).toEqual(["US", "EU"]);
    expect(r.matched.HUNTER).toEqual(expect.arrayContaining(["12 filtros", "nicho"]));
    expect(r.matched.CFO).toContain("escandallo");
  });

  it("analysis verb without a department → default agents", () => {
    const r = routeMessage("Evalúa la silla ergonómica");
    expect(r.agents).toEqual(["HUNTER", "CFO"]);
    expect(r.matched.DEFAULT).toEqual(["HUNTER", "CFO"]);
  });

  it("department words route precisely", () => {
    expect(routeMessage("Prepárame el listing y los guiones de TikTok").agents).toEqual(["LISTING"]);
    expect(routeMessage("¿Qué ACOS esperamos en la campaña PPC?").agents).toEqual(["MEDIA_BUYER"]);
    expect(routeMessage("¿Necesita marcado CE o GPSR?").agents).toEqual(["COMPLIANCE"]);
  });

  it("remembering a criterion is not a work order; briefing/pipeline intents", () => {
    const r = routeMessage("Recuerda que el margen mínimo para suplementos es 35 %");
    expect(r.intents).toContain("REMEMBER");
    expect(r.agents).toEqual([]);
    expect(routeMessage("Buenos días, ¿qué hay hoy?").intents).toEqual(["BRIEFING"]);
    expect(routeMessage("¿Cómo está el pipeline?").intents).toEqual(["PIPELINE"]);
    const recall = routeMessage("¿Qué decidimos sobre este producto?");
    expect(recall.intents).toEqual(["RECALL", "DECISION"]);
    expect(recall.agents).toEqual([]);
  });

  it("short stems are whole words (eu ≠ euros)", () => {
    expect(matchStem("cuesta 20 euros", "eu")).toBe(false);
    expect(matchStem("lanzar en la eu", "eu")).toBe(true);
    expect(matchStem("rentabilidad", "rentab")).toBe(true);
  });
});

describe("matchProducts", () => {
  const products = [
    { productId: "a", name: "Collapsible Silicone Food Storage Containers (4-pack)", projectName: "Contenedores de silicona plegables (SANDBOX)", evaluatedAt: "2026-12-01" },
    { productId: "b", name: "Ergonomic Mesh Office Chair", projectName: null, evaluatedAt: "2026-12-01" },
    { productId: "c", name: "Silicone Baking Mat", projectName: null, evaluatedAt: "2026-12-02" },
  ];

  it("Spanish words match English names by 5-letter stem and the niche name", () => {
    // silicona ≈ silicone (stem, 1) + contenedores → containers (glossary, 1) over min(3, 6 name tokens) = 0.6667
    expect(matchProducts("analiza los contenedores de silicona", products)[0]).toEqual({ productId: "a", name: products[0]!.name, score: 0.6667 });
    // An adjective alone is not enough: plegables → collapsible is a modifier, 0.5 / 3 = 0.1667 < 0.3
    expect(matchProducts("analiza los drones plegables", products)).toEqual([]);
    expect(matchProducts("la silla ergonomic de oficina", products).map((m) => m.productId)).toEqual(["b"]);
  });

  it("Spanish product words count as their English catalogue terms, once per word", () => {
    const fan = [{ productId: "f", name: "Bladeless Rechargeable Neck Fan", projectName: null, evaluatedAt: null }, ...products];
    // ventilador → fan, cuello → neck: 2 hits over min(3, 4) = 0.6667
    expect(matchProducts("analiza el ventilador de cuello", fan)[0]).toEqual({ productId: "f", name: fan[0]!.name, score: 0.6667 });
    // silla → chair, oficina → office: 2/3
    expect(matchProducts("prepara el lanzamiento de la silla de oficina", fan).map((m) => m.productId)).toEqual(["b"]);
  });

  it("returns every candidate above the threshold (ambiguity is visible)", () => {
    // "silicona" alone: a → 1/3, c → 1/3 → tie, newest evaluation first
    expect(matchProducts("silicona", products).map((m) => [m.productId, m.score])).toEqual([["c", 0.3333], ["a", 0.3333]]);
    expect(matchProducts("drones", products)).toEqual([]);
  });
});

describe("memoryFromMessage", () => {
  it("strips the trigger words and classifies the note", () => {
    expect(memoryFromMessage("Jarvis, recuerda que el margen mínimo para suplementos es 35 %", false)).toEqual({ kind: "RISK_CRITERIA", content: "El margen mínimo para suplementos es 35 %" });
    expect(memoryFromMessage("Apunta: el proveedor Ningbo entrega tarde en febrero", false)!.kind).toBe("SUPPLIER_NOTE");
    expect(memoryFromMessage("Recuerda que el cliente pide tapa azul", true)!.kind).toBe("PRODUCT_NOTE");
    expect(memoryFromMessage("recuerda", false)).toBeNull();
  });
});

describe("chunks", () => {
  it("splits at whitespace and concatenates back exactly", () => {
    const t = "**Agentes**\n- Agente Hunter · Revisar: 79,2/100 en el Gatekeeper.\n\nSiguiente paso.";
    const c = chunks(t, 12);
    expect(c.join("")).toBe(t);
    expect(c.length).toBeGreaterThan(3);
  });
});

describe("proposeDecision", () => {
  const e = (verdict: "PASS" | "REVIEW" | "REJECT") => ({
    ...summarizeEvaluation("ev", evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: AS_OF }), "AMAZON_US"),
    verdict, verdictReasons: ["Faltan datos de M05."], knockouts: verdict === "REJECT" ? ["M03_UNIT_ECONOMICS: margen 22 %"] : [],
  });
  const o = (recommendation: DelegatedOutcome["recommendation"], status: DelegatedOutcome["status"] = "SUCCEEDED"): DelegatedOutcome =>
    ({ agent: "CFO", runId: "r", status, recommendation, summary: "Caja insuficiente." });

  it("REJECT on Gatekeeper REJECT or any NO_GO", () => {
    expect(proposeDecision(e("REJECT"), [o("GO")]).type).toBe("REJECT");
    expect(proposeDecision(e("REJECT"), []).rationale).toContain("M03_UNIT_ECONOMICS: margen 22 %");
    const r = proposeDecision(e("PASS"), [o("NO_GO")]);
    expect(r).toEqual({ type: "REJECT", rationale: "Agente CFO desaconseja: Caja insuficiente" });
  });

  it("APPROVE only with PASS and every agent GO/INFO", () => {
    expect(proposeDecision(e("PASS"), [o("GO"), o("INFO")]).type).toBe("APPROVE");
    expect(proposeDecision(e("PASS"), [o("REVIEW")]).type).toBe("HOLD");
    expect(proposeDecision(e("PASS"), [o(null, "FAILED")]).rationale).toContain("sin informe: Agente CFO");
    expect(proposeDecision(e("REVIEW"), [o("GO")])).toEqual({ type: "HOLD", rationale: "Gatekeeper REVIEW (78,6/100): Faltan datos de M05" });
    // Manager briefs: any NO_GO vetoes, APPROVE needs every brief GO, REVIEW points become HOLD reasons
    const growth = (recommendation: "GO" | "NO_GO" | "REVIEW") => ({ managerKey: "HEAD_GROWTH", recommendation, headline: "h", conflicts: [{ title: "El PPC de lanzamiento pierde dinero por pedido", effect: "CONDITION" }] });
    expect(proposeDecision(e("PASS"), [o("GO")], [growth("NO_GO")])).toEqual({ type: "REJECT", rationale: "Head of Growth & Launch: El PPC de lanzamiento pierde dinero por pedido" });
    expect(proposeDecision(e("PASS"), [o("GO")], [{ ...growth("GO"), conflicts: [] }, { managerKey: "HEAD_PRODUCT_SUPPLY", recommendation: "GO", headline: "s" }]).type).toBe("APPROVE");
    expect(proposeDecision(e("PASS"), [o("GO")], [growth("REVIEW")]).rationale).toBe("Gatekeeper PASS (78,6/100) · Head of Growth & Launch pide resolver: El PPC de lanzamiento pierde dinero por pedido");
  });
});

describe("buildBriefing", () => {
  it("F11: the learning loop's pending decisions come first among the CEO's next steps", async () => {
    const d = await InMemoryJarvisData.sandbox(AS_OF);
    const b = buildBriefing(await d.pipeline(), [], AS_OF, undefined, undefined, {
      pendingCalibration: { runId: "cal-1", version: "evolvix-2026.12-cal.abcd1234", changes: 6, createdAt: AS_OF.toISOString() },
      awaitingTacos: [{ readingId: "rd-1", trackingId: "t-1", productId: "p-1", name: "Contenedores", marketplace: "AMAZON_US", readAt: "2026-12-06T06:53:00.000Z" }],
    });
    expect(b.nextSteps.slice(0, 2).map((n) => [n.owner, n.severity, n.title])).toEqual([
      ["CEO", "WARN", "Decidir la calibración evolvix-2026.12-cal.abcd1234"],
      ["CEO", "INFO", "Confirmar el TACoS de Contenedores (AMAZON_US)"],
    ]);
    expect(b.nextSteps[1]!.detail).toMatch(/2026-12-06.*falta el gasto en publicidad/);
    // F11·E2: with Amazon Ads the TACoS is already there, the CEO only confirms it
    const ads = buildBriefing(await d.pipeline(), [], AS_OF, undefined, undefined, {
      pendingCalibration: null,
      awaitingTacos: [{ readingId: "rd-1", trackingId: "t-1", productId: "p-1", name: "Contenedores", marketplace: "AMAZON_US", readAt: "2026-12-06T06:53:00.000Z", suggestedTacos: 0.083 }],
    });
    expect(ads.nextSteps[0]!.detail).toMatch(/Amazon Ads da un TACoS de 8,3/);
    expect(buildBriefing(await d.pipeline(), [], AS_OF).nextSteps.some((n) => n.title.startsWith("Decidir la calibración"))).toBe(false);
  });

  it("SANDBOX pipeline: two products await the CEO, ranked by score", async () => {
    const d = await InMemoryJarvisData.sandbox(AS_OF);
    const b = buildBriefing(await d.pipeline(), [], AS_OF);
    expect(b.date).toBe("2026-12-06");
    expect(b.counts).toEqual({ products: 4, awaitingDecision: 2, inExecution: 0, rejected: 2 });
    expect(b.opportunities.map((x) => [x.title, x.verdict])).toEqual([
      ["Magnesium Glycinate Gummies 60ct", "REVIEW"],
      ["Collapsible Silicone Food Storage Containers (4-pack)", "PASS"],
    ]);
    expect(b.opportunities[1]!.detail).toBe("78,6/100 · PASS · margen 39,3 % · ROI 180 % · Pendiente de decisión");
    expect(b.nextSteps.filter((n) => n.owner === "CEO")).toHaveLength(2);
    expect(b.headline).toBe("2 producto(s) esperan tu decisión · 0 alerta(s) · 2 oportunidad(es) activas");
  });

  it("decisions clear the queue; approved products get the next owner's step", async () => {
    const d = await InMemoryJarvisData.sandbox(AS_OF);
    d.decide(silicone(d).productId, "APPROVE", "ok", AS_OF);
    const pipeline = await d.pipeline();
    expect(pipeline.filter(awaitsDecision).map((p) => p.name)).toEqual(["Magnesium Glycinate Gummies 60ct"]);
    const b = buildBriefing(pipeline, [], AS_OF);
    expect(b.counts.inExecution).toBe(1);
    expect(b.nextSteps.find((n) => n.owner === "SOURCING")!.title).toContain("Lanzar RFQ");
  });

  it("alerts: margin erosion between evaluations, margin near the floor, failed runs in the window", async () => {
    const d = await InMemoryJarvisData.sandbox(AS_OF);
    // Re-evaluate the silicone containers at $20.99 instead of $24.99.
    const cheaper = { ...SILICONE_CONTAINERS, markets: SILICONE_CONTAINERS.markets.map((m) => (m.marketplace === "AMAZON_US" ? { ...m, sellingPrice: 20.99 } : m)) };
    const r = evaluateCandidate(cheaper, { evaluatedAt: AS_OF });
    d.add(cheaper, r);
    const margin = r.unitEconomics.AMAZON_US!.netMargin;
    d.runs.push(
      { runId: "run_x", agent: "CFO", status: "FAILED", task: "t", startedAt: "2026-12-06T08:00:00.000Z", productName: "Neck fan", recommendation: null, error: "Sin cotizaciones" },
      { runId: "run_old", agent: "CFO", status: "FAILED", task: "t", startedAt: "2026-12-04T08:00:00.000Z", productName: null, recommendation: null, error: "viejo" },
    );
    const b = buildBriefing(await d.pipeline(), d.runs, AS_OF);
    const titles = b.alerts.map((a) => a.title);
    expect(titles).toContain("Erosión de margen en Collapsible Silicone Food Storage Containers (4-pack)");
    expect(b.alerts.find((a) => a.title.startsWith("Erosión"))!.detail).toBe(`Margen neto 39,3 % → ${(Math.round(margin * 1000) / 10).toFixed(1).replace(".", ",")} % entre las dos últimas evaluaciones.`);
    expect(margin).toBeLessThan(0.33);
    expect(margin).toBeGreaterThanOrEqual(0.3);
    expect(titles).toContain("Margen al límite en Collapsible Silicone Food Storage Containers (4-pack)");
    expect(titles).toContain("Falló Agente CFO (Neck fan)");
    expect(titles.some((t) => t.includes("viejo"))).toBe(false);
  });
});
