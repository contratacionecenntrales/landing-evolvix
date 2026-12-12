import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseHelium10 } from "@evolvix/connectors";
import { createIntelligenceConnectors, evaluationDefaults, MemorySwarmStore, SwarmEngine, type FactoryOffer, type Helium10Data } from "../src/index.js";

const NOW = new Date("2026-12-06T09:00:00Z");
const clock = () => NOW;
const h10Dir = fileURLToPath(new URL("../../connectors/fixtures/helium10/", import.meta.url));
const helium10 = async (id: string): Promise<Helium10Data | null> => id !== "pets" ? null : {
  projectName: "Accesorios para mascotas",
  xray: parseHelium10(readFileSync(h10Dir + "xray-pet-accessories.csv", "utf8"), { fileName: "xray.csv" }).rows,
  cerebro: parseHelium10(readFileSync(h10Dir + "cerebro-pet-accessories.csv", "utf8"), { fileName: "cerebro.csv" }).rows,
};
const PETS = "Investiga el nicho de accesorios para mascotas en USA y Europa";

function engine(env: Record<string, string | undefined> = {}, extra: Partial<ConstructorParameters<typeof SwarmEngine>[0]> = {}) {
  const store = new MemorySwarmStore();
  const connectors = createIntelligenceConnectors(env, { clock, latency: false });
  return { store, engine: new SwarmEngine({ store, connectors, now: clock, helium10, ...extra }) };
}

describe("SwarmEngine (SANDBOX)", () => {
  it("misión completa: 5 scouts en paralelo → Head of Market Intelligence → Jarvis", async () => {
    const { store, engine: e } = engine();
    const r = await e.launch(PETS, { projectId: "pets" });
    expect(r.status).toBe("SUCCEEDED");
    expect(r.outcomes.map((o) => [o.agentKey, o.status])).toEqual([
      ["SCOUT_TIKTOK", "OK"], ["SCOUT_META", "OK"], ["SCOUT_FACTORY", "OK"], ["SCOUT_ARBITRAGE", "OK"], ["HUNTER", "OK"],
    ]);
    // every task done, the hierarchy wired (scouts → manager → Jarvis)
    const tasks = [...store.tasks.values()];
    expect(tasks.every((t) => t.status === "SUCCEEDED")).toBe(true);
    const jarvis = tasks.find((t) => t.agentKey === "JARVIS")!;
    const mgr = tasks.find((t) => t.agentKey === "HEAD_MARKET_INTEL")!;
    expect(mgr.parentTaskId).toBe(jarvis.id);
    expect(tasks.filter((t) => t.level === 1).every((t) => t.parentTaskId === mgr.id)).toBe(true);

    // concurrency: all scouts start before the first one finishes
    const types = store.events.map((ev) => `${ev.agentKey}:${ev.type}`);
    const firstDone = types.findIndex((t) => t.endsWith(":task.completed"));
    for (const k of ["SCOUT_TIKTOK", "SCOUT_META", "SCOUT_FACTORY", "SCOUT_ARBITRAGE", "HUNTER"]) expect(types.indexOf(`${k}:task.started`)).toBeLessThan(firstDone);
    // the manager only starts once every scout delivered; Jarvis after the brief
    const lastScout = Math.max(...["SCOUT_TIKTOK", "SCOUT_META", "SCOUT_FACTORY", "SCOUT_ARBITRAGE", "HUNTER"].map((k) => types.lastIndexOf(`${k}:task.completed`)));
    expect(types.indexOf("HEAD_MARKET_INTEL:task.started")).toBeGreaterThan(lastScout);
    expect(types.indexOf("JARVIS:task.started")).toBeGreaterThan(types.indexOf("HEAD_MARKET_INTEL:brief.ready"));
    expect(types.at(-1)).toBe("null:mission.completed");
    expect(store.events.map((ev) => ev.id)).toEqual(store.events.map((_, i) => i + 1));

    // reports and brief persisted; evidence of every finding exists in its report
    expect(store.reports).toHaveLength(5);
    for (const { report } of store.reports) {
      expect(report.inputHash).toMatch(/^[0-9a-f]{64}$/);
      expect(report.mode).toBe("SANDBOX");
      const ids = new Set(report.items.map((i) => i.id));
      for (const f of report.findings) for (const ev of f.evidence) expect(ids.has(ev)).toBe(true);
    }
    expect(store.briefs).toHaveLength(1);
  });

  it("el Manager cruza fuentes, resuelve contradicciones y filtra ruido; Jarvis propone", async () => {
    const { engine: e } = engine();
    const { brief, review } = await e.launch(PETS, { projectId: "pets" });
    const top = brief!.opportunities[0]!;
    expect(top.name).toMatch(/Self-Cleaning Slicker Brush/);
    // the same brush seen by TikTok (US+UK), Meta (US, UK, DE/FR), Alibaba+1688 and Amazon US/UK/DE
    expect(top.evidence.tiktok.length).toBeGreaterThanOrEqual(2);
    expect(top.ads?.countries).toEqual(expect.arrayContaining(["US", "DE"]));
    expect(top.factory?.offers).toBe(2);
    expect(top.arbitrage?.direction).toBe("US_TO_EU");
    expect(top.confidence).toBe("HIGH");
    expect(top.margins.every((m) => m.estimated)).toBe(true);
    // contradictions resolved by rule
    const types = brief!.conflicts.map((c) => c.type);
    expect(types).toEqual(expect.arrayContaining(["VIRAL_NOT_PROFITABLE", "MARGIN_KILL", "EU_WINDOW_CLOSING", "AMAZON_RETAIL", "TEMU_PRICE_PRESSURE", "COMPLIANCE_REVIEW"]));
    const paw = brief!.opportunities.find((o) => /Paw Cleaner/.test(o.name))!;
    expect(paw.conflicts.some((c) => c.startsWith("VIRAL_NOT_PROFITABLE"))).toBe(true); // viral, but the only ad ran 6 days (noise)
    // noise with reasons
    expect(brief!.noise.reasons["SCOUT_TIKTOK: menos de 30 ventas/día"]).toBeGreaterThan(0);
    expect(brief!.noise.reasons["SCOUT_FACTORY: MOQ > 2000"]).toBe(1);
    expect(brief!.nicheContext.helium10?.competitors).toBe(9);
    // Jarvis
    const prop = (re: RegExp) => review!.proposals.find((p) => re.test(p.name))!;
    expect(prop(/Slicker Brush/).action).toBe("VALIDATE");
    expect(prop(/GPS Dog Tracker/).action).toBe("DISCARD");
    expect(prop(/Snuffle Mat/).action).toBe("MORE_DATA");
  });

  it("determinista: misma orden y mismo reloj → mismo Executive Brief", async () => {
    const a = await engine().engine.launch(PETS, { projectId: "pets" });
    const b = await engine().engine.launch(PETS, { projectId: "pets" });
    expect(JSON.stringify(b.brief)).toBe(JSON.stringify(a.brief));
    expect(b.brief!.inputHash).toBe(a.brief!.inputHash);
  });

  it("un scout que falla no detiene a los demás: misión PARCIAL y fuente ausente en el debate", async () => {
    const { engine: e, store } = engine({}, { scouts: { SCOUT_META: { kind: "META_ADS", run: async () => { throw new Error("Meta Graph 500"); } } } });
    const r = await e.launch(PETS, { projectId: "pets" });
    expect(r.status).toBe("PARTIAL");
    expect([...store.tasks.values()].find((t) => t.agentKey === "SCOUT_META")!.status).toBe("FAILED");
    expect(r.brief!.conflicts.find((c) => c.type === "MISSING_SOURCE")!.positions[0]!.says).toBe("Meta Graph 500");
    expect(r.brief!.opportunities.length).toBeGreaterThan(0);
    expect(r.brief!.opportunities.every((o) => o.components.ads === null)).toBe(true);
  });

  it("sin nicho, el Hunter queda SKIPPED con su motivo", async () => {
    const { engine: e, store } = engine();
    const r = await e.launch("Analiza utensilios de cocina en Estados Unidos, Reino Unido y Alemania");
    expect(r.status).toBe("SUCCEEDED");
    const hunter = [...store.tasks.values()].find((t) => t.agentKey === "HUNTER")!;
    expect(hunter.status).toBe("SKIPPED");
    expect(hunter.message).toContain("Helium 10");
    expect(r.brief!.opportunities[0]!.name).toMatch(/Oil Sprayer/);
  });

  it("palabra clave sin grabación: error explícito, nunca datos inventados", async () => {
    const { engine: e } = engine();
    const r = await e.launch("Investiga sillas gamer en USA", { keywords: ["gaming chairs"] });
    expect(r.status).toBe("FAILED");
    expect(r.outcomes.filter((o) => o.status === "FAILED").map((o) => o.detail).join(" ")).toContain("SANDBOX: sin grabación");
  });

  it("LIVE sin credenciales: cada fuente «sin configurar», la misión falla sin mezclar SANDBOX", async () => {
    const { engine: e } = engine({ EVOLVIX_MODE: "LIVE" });
    const r = await e.launch(PETS);
    expect(r.status).toBe("FAILED");
    const failed = r.outcomes.filter((o) => o.status === "FAILED");
    expect(failed.length).toBe(4);
    expect(failed.every((o) => /sin configurar/.test(o.detail ?? ""))).toBe(true);
  });

  it("«Enviar a validación de 12 puntos»: el formulario se prerrellena solo con lo que el enjambre sabe", async () => {
    const { engine: e, store } = engine();
    const { brief } = await e.launch(PETS, { projectId: "pets" });
    const o = brief!.opportunities.find((x) => /Water Fountain/.test(x.name))!;
    const fac = store.reports.find((r) => r.report.kind === "FACTORY")!.report.items.find((i) => i.id === o.factory!.offerId) as unknown as FactoryOffer;
    const d = evaluationDefaults(o, fac);
    expect(d).toMatchObject({ unitCost: "7.90", moq: "100", incoterm: "FOB", manufacturingDays: "20", sellingPrice: "32.99", referralRate: "15", fulfillmentFee: "6.42",
      lengthCm: "20", weightKg: "0.95", attr_isElectrical: "on", attr_lithiumBattery: "on", attr_foodContact: "on" });
    expect(Number(d.demoability3s)).toBeGreaterThanOrEqual(3);
    for (const k of ["freightRate", "dutyRate", "returnRate", "bsr90dAvg", "monthlySales12m"]) expect(d[k]).toBeUndefined();
  });
});
