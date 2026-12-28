import { describe, expect, it } from "vitest";
import { buildSources, checkContract, DataContractError, INTEL_RECORDINGS, type SourceConfig } from "../src/index.js";
import type { Transport } from "@evolvix/marketplaces";

const product = (i: number, extra: Record<string, unknown> = {}) => ({
  product_id: `p${i}`, title: `Self-cleaning slicker brush ${i}`, price: { amount: 19.99, currency: "USD" },
  sold_count_7d: 1200 + i, commission_rate: "18%", creator_count: 40 + i, ...extra,
});

describe("data contracts of the scraped sources (F10)", () => {
  it("every SANDBOX recording of a scraped source meets its contract (normaliser aliases and contract stay in step)", () => {
    const keyOf = (path: string) =>
      /tiktok/i.test(path) ? "TIKTOK_SHOP" : /facebook-ads/i.test(path) ? "META_ADS_SCRAPER" : /alibaba|1688|snapshot/i.test(path) ? "FACTORY" : /temu|aliexpress/i.test(path) ? "SCRAPED_LISTING" : null;
    const checked = new Set<string>();
    for (const r of INTEL_RECORDINGS as unknown as Array<{ host: string; path: string; body: unknown }>) {
      if (r.host !== "api.apify.com" && r.host !== "api.brightdata.com") continue;
      const key = keyOf(r.path);
      const items = typeof r.body === "string" ? (() => { try { return JSON.parse(r.body as string) as unknown; } catch { return null; } })() : r.body;
      if (!key || !Array.isArray(items) || !items.length) continue;
      const c = checkContract(key, items as Record<string, unknown>[]);
      expect(c.ok, `${r.path}: ${c.reason}`).toBe(true);
      checked.add(key);
    }
    expect([...checked].sort()).toEqual(["FACTORY", "META_ADS_SCRAPER", "SCRAPED_LISTING", "TIKTOK_SHOP"]);
  });

  it("a renamed price field fails the batch with the field, its coverage and what to do", () => {
    const raw = Array.from({ length: 20 }, (_, i) => { const { price, ...rest } = product(i); void price; return { ...rest, precio_venta: 19.99 }; });
    const c = checkContract("TIKTOK_SHOP", raw);
    expect(c.ok).toBe(false);
    expect(c.fields.find((f) => f.field === "price")).toMatchObject({ present: 0, coverage: 0, ok: false, level: "critical" });
    expect(c.reason).toMatch(/«precio» solo en 0\/20 items \(mínimo 95 %\)/);
    expect(c.reason).toMatch(/añade el alias/);
  });

  it("tolerates a few broken rows on critical fields, but not a missing important field across the batch", () => {
    const few = Array.from({ length: 40 }, (_, i) => (i === 0 ? product(i, { price: "Contact supplier" }) : product(i)));
    expect(checkContract("TIKTOK_SHOP", few).ok).toBe(true); // 39/40 = 97.5 % ≥ 95 %
    const noCommission = Array.from({ length: 10 }, (_, i) => { const { commission_rate, ...rest } = product(i); void commission_rate; return rest; });
    const c = checkContract("TIKTOK_SHOP", noCommission);
    expect(c.ok).toBe(false);
    expect(c.fields.filter((f) => !f.ok).map((f) => f.field)).toEqual(["commission"]);
    expect(checkContract("TIKTOK_SHOP", []).ok).toBe(true); // no results is a valid answer
  });

  it("factory offers accept price tiers for price and MOQ", () => {
    const raw = [{ offer_id: "o1", subject: "Brush", price_tiers: [{ min_qty: 300, price: 1.2 }], company_name: "Ningbo Pet" }];
    expect(checkContract("FACTORY", raw).ok).toBe(true);
  });

  it("the scout's source rejects a non-conforming batch instead of scoring $0 products", async () => {
    const body = JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ ...product(i), price: undefined, cost: 19.99 })));
    const transport: Transport = async () => ({ status: 200, headers: { "content-type": "application/json" }, body });
    const cfg: SourceConfig = {
      mode: "LIVE", apify: { token: "t", actors: { TIKTOK: { actor: "acme/tiktok-shop" } } }, brightData: null, metaToken: null,
      factoryProvider: { ALIBABA: "APIFY", "1688": "APIFY" }, amazon: {}, walmart: null, unconfigured: {},
    };
    const sources = buildSources(cfg, transport, () => {}, { clock: () => new Date("2026-12-07T10:00:00Z"), sleep: async () => {}, correlationId: () => "c" });
    const err = await sources.tiktok("pet brush", "US").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DataContractError);
    expect((err as Error).message).toMatch(/^Contrato de datos incumplido · TikTok Shop \(scraper\): «precio» solo en 0\/12/);
  });
});
