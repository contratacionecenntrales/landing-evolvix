import { describe, expect, it } from "vitest";
import { SANDBOX_CANDIDATES } from "@evolvix/gatekeeper";
import { adIdOf, adResultsFromRows, analyzeAdRound, nextAdRound, planAdRound, sandboxAdResults, type AdBrainInput, type AdResult } from "../src/ad-brain.js";

const containers = SANDBOX_CANDIDATES.find((c) => /Container/i.test(c.product.name))!;
const input: AdBrainInput = { productId: "p1", product: containers.product.name, candidate: containers, price: 24.99, profitPerUnit: 9.5, currency: "USD" };
const num = (s: string) => { const n = Number(s.replace(/[$,]/g, "")); return Number.isFinite(n) ? n : null; };

describe("cerebro de anuncios", () => {
  it("50 ganchos × 3 cuerpos × 3 llamadas = 450 anuncios, deterministas", () => {
    const p = planAdRound(input);
    expect(p.hooks).toHaveLength(50);
    expect(p.meats).toHaveLength(3);
    expect(p.ctas).toHaveLength(3);
    expect(p.ads).toHaveLength(450);
    expect(new Set(p.ads.map((a) => a.id)).size).toBe(450);
    expect(new Set(p.hooks.map((h) => h.text)).size).toBe(50);
    expect(p.production.clips).toBe(56);
    expect(p.maxCpa).toBe(9.5);
    expect(planAdRound(input)).toEqual(p);
  });

  it("no promete un defecto sin arreglo y sin defectos usa las medidas y el precio", () => {
    const unsolvable = { ...containers, reviews: { ...containers.reviews!, defectClusters: containers.reviews!.defectClusters.map((d) => ({ ...d, solvable: false })) } };
    const p = planAdRound({ ...input, candidate: unsolvable });
    expect(p.meats).toHaveLength(3);
    expect(p.meats.map((m) => m.text).join(" ")).toContain("$24.99");
    const text = p.hooks.map((h) => h.text).join(" ").toLowerCase();
    expect(text).not.toContain("leak-proof");
  });

  it("encuentra los 5 mejores ganchos, el mejor cuerpo y la mejor llamada, y elige un control", () => {
    const p = planAdRound(input);
    const a = analyzeAdRound(p, sandboxAdResults(p));
    expect(a.matched).toBe(450);
    expect(a.topHooks).toHaveLength(5);
    expect(a.bestMeat?.kind).toBe("Demostración");
    expect(a.bestCta?.id).toBe(p.ctas.find((c) => c.type === "OFFER")!.id);
    expect(a.bestAngles.length).toBeGreaterThan(0);
    expect(a.control).not.toBeNull();
    expect(a.lessons.at(-1)).toMatch(/Correlación/);
    expect(analyzeAdRound(p, sandboxAdResults(p))).toEqual(a);
  });

  it("la siguiente ronda: control, ganadores con otro fondo y ganchos nuevos de los mejores ángulos", () => {
    const p = planAdRound(input);
    const a = analyzeAdRound(p, sandboxAdResults(p));
    const n = nextAdRound(input, p, a);
    expect(n.round).toBe(2);
    expect(n.control?.adId).toBe(a.control!.adId);
    const winners = n.hooks.filter((h) => h.origin === "GANADOR");
    expect(winners.length).toBe(10);
    for (const w of winners) {
      expect(w.background).not.toBeNull();
      expect(w.text).toBe(p.hooks.find((h) => h.id === w.parentId)!.text);
    }
    const fresh = n.hooks.filter((h) => h.origin === "NUEVO" && !p.hooks.some((x) => x.id === h.id));
    for (const f of fresh) expect(Number(f.id.slice(1))).toBeGreaterThan(50);
    if (fresh.length) expect(a.bestAngles).toContain(fresh[0]!.angle);
    expect(n.ads.filter((x) => x.challenger).every((x) => x.meatId === a.bestMeat!.id && x.ctaId === a.bestCta!.id)).toBe(true);
  });

  it("un retador sustituye al control solo si lo supera con significación", () => {
    const p = planAdRound(input);
    const a = analyzeAdRound(p, sandboxAdResults(p));
    const n = nextAdRound(input, p, a);
    const [ctrl, strong, weak] = [n.ads[0]!, n.ads.find((x) => x.challenger)!, n.ads.filter((x) => x.challenger)[1]!];
    const r = (adId: string, purchases: number): AdResult => ({ adId, impressions: 4000, views3s: 1000, holds: 300, clicks: 60, purchases, spend: 40 });
    const out = analyzeAdRound(n, [r(ctrl.id, 8), r(strong.id, 30), r(weak.id, 11)]);
    expect(out.newControl).toBe(true);
    expect(out.control?.adId).toBe(strong.id);
    expect(out.challengers.find((c) => c.adId === weak.id)?.beats).toBe(false);
    const same = analyzeAdRound(n, [r(ctrl.id, 8), r(weak.id, 11)]);
    expect(same.newControl).toBe(false);
    expect(same.control?.adId).toBe(ctrl.id);
  });

  it("lee el export de Meta: código en el nombre, alias de columnas y errores por fila", () => {
    expect(adIdOf("Contenedores · h07-m2-c1 · v2")).toBe("H07-M2-C1");
    expect(adIdOf("H07-B1-M2-C3")).toBe("H07-B1-M2-C3");
    expect(adIdOf("Anuncio sin código")).toBeNull();
    const { results, errors } = adResultsFromRows([
      { "Ad name": "H01-M1-C1", Impressions: "1,200", "3-second video plays": "300", ThruPlays: "90", "Link clicks": "12", Purchases: "2", "Amount spent (USD)": "$12.40" },
      { "Nombre del anuncio": "Sin código", Impresiones: "10" },
      { "Ad name": "H02-M1-C1", Impressions: "abc" },
      { "Ad name": "H03-M1-C1", Impressions: "" },
    ], num);
    expect(results).toEqual([{ adId: "H01-M1-C1", impressions: 1200, views3s: 300, holds: 90, clicks: 12, purchases: 2, spend: 12.4 }]);
    expect(errors).toHaveLength(3);
    expect(errors[0]).toMatch(/Fila 3/);
  });
});
