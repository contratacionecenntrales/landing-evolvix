import { describe, expect, it } from "vitest";
import { createMarketplaceGateway, type AmazonMarketView } from "@evolvix/marketplaces";
import {
  assessAds, assessHelium10, assessScrapers, assessTikTokSettlements, assessWalmartItems, coverageFindings,
  readinessOverview, runReadiness, READINESS_KEYS, type ReadinessDeps,
} from "../src/index.js";

const AT = new Date("2026-12-07T06:00:00Z");
const deps = (over: Partial<ReadinessDeps> = {}): ReadinessDeps => {
  let t = 0;
  return {
    mode: "SANDBOX", gateway: createMarketplaceGateway({}, { clock: () => AT }).gateway, clock: () => AT, now: () => (t += 5),
    samples: { amazon: { AMAZON_US: "B0C7K2M4QX", AMAZON_DE: "B0C7K2M4QX" }, walmartQuery: "Collapsible Silicone Food Storage Containers (4-pack)", keyword: "pet accessories", adsMarketplaces: ["ATVPDKIKX0DER"] },
    ...over,
  };
};

describe("coverage", () => {
  it("counts filled fields per record and flags the ones under the minimum", () => {
    // 2 of 3 records carry price → 67 % < 95 % (critical) · title in 2/3 ≥ 60 % (important)
    const f = coverageFindings([{ p: 1, t: "a" }, { p: "2.5", t: "" }, { t: "c" }], [
      { path: "p", label: "precio", level: "critical", numeric: true },
      { path: "t", label: "título", level: "important" },
    ]);
    expect(f.map((x) => [x.ok, x.observed])).toEqual([[false, "2/3 (67 %)"], [true, "2/3 (67 %)"]]);
    expect(f[0]!.fix).toBeTruthy();
  });
});

describe("assessors", () => {
  it("TikTok: a renamed fee field is a mismatch and an unmapped fee is flagged", () => {
    const lines = [{ product_id: "1", sku_id: "s", quantity: 1, revenue_amount: "20", platform_commission_amount: "1.6", transaction_fee_amount: "0.6", shipping_fee_subsidy_amount: "0.3" }];
    const a = assessTikTokSettlements({ orders: 1, lines: lines as never, truncated: false });
    expect(a.status).toBe("MISMATCH");
    const bad = a.findings.filter((f) => f.ok === false).map((f) => f.aspect);
    expect(bad).toContain("«comisión» (referral_fee_amount)");
    expect(bad).toContain("Tarifas sin mapear");
    expect(a.observedFields).toContain("platform_commission_amount");
    expect(assessTikTokSettlements({ orders: 0, lines: [], truncated: false }).status).toBe("INCONCLUSIVE");
  });

  it("Walmart: missing prices are a mismatch; an empty search is inconclusive", () => {
    expect(assessWalmartItems([{ itemId: "1", title: "x", salePrice: 10 } as never]).status).toBe("MISMATCH");
    expect(assessWalmartItems([]).status).toBe("INCONCLUSIVE");
  });

  it("Ads: a missing seller profile for a followed marketplace blocks; no spend is inconclusive", () => {
    const us = { profileId: 1, countryCode: "US", currencyCode: "USD", timezone: "America/Los_Angeles", accountInfo: { marketplaceStringId: "ATVPDKIKX0DER", id: "A", type: "seller" } };
    expect(assessAds({ profiles: [us] as never, rows: [] }, null, ["A1PA6795UKMFR9"]).status).toBe("MISMATCH");
    expect(assessAds({ profiles: [us] as never, rows: [] }, null, ["ATVPDKIKX0DER"]).status).toBe("INCONCLUSIVE");
    const row = { date: "2026-12-06", advertisedAsin: "B0", impressions: 10, clicks: 1, cost: 1.2, purchases7d: 0, sales7d: 0, unitsSoldClicks7d: 0 };
    expect(assessAds({ profiles: [us] as never, rows: [row] as never }, null, ["ATVPDKIKX0DER"]).status).toBe("READY");
    const { cost: _c, ...renamed } = row;
    const m = assessAds({ profiles: [us] as never, rows: [{ ...renamed, spend: 1.2 }] as never }, null, ["ATVPDKIKX0DER"]);
    expect(m.status).toBe("MISMATCH");
    expect(m.observedFields).toContain("spend");
  });

  it("Scrapers: a contract failure names the field; all errors → FAILED; none configured → NOT_CONFIGURED", () => {
    const fail = { source: "TikTok Shop", configured: true, items: 10, error: "contrato", observedFields: ["title"],
      contract: { fields: [{ label: "precio", level: "critical", coverage: 0.4, min: 0.95, ok: false }] } };
    expect(assessScrapers([fail]).findings[0]!.aspect).toBe("TikTok Shop: «precio»");
    expect(assessScrapers([fail]).status).toBe("MISMATCH");
    expect(assessScrapers([{ ...fail, contract: null, error: "401" }]).status).toBe("FAILED");
    expect(assessScrapers([{ ...fail, configured: false, error: "sin token" }]).status).toBe("NOT_CONFIGURED");
    expect(assessScrapers([{ ...fail, contract: null, error: null }]).status).toBe("READY");
  });

  it("Helium 10: too many rejected rows or no Xray is a mismatch", () => {
    const x = { source: "HELIUM10_XRAY", niche: "Mascotas", rowsTotal: 100, rowsOk: 98, rowsRejected: 2 };
    expect(assessHelium10([x]).status).toBe("READY");
    expect(assessHelium10([{ ...x, rowsRejected: 20, rowsOk: 80 }]).status).toBe("MISMATCH");
    expect(assessHelium10([{ ...x, source: "HELIUM10_CEREBRO" }]).status).toBe("MISMATCH");
    expect(assessHelium10([]).status).toBe("NOT_CONFIGURED");
  });
});

describe("runReadiness on the SANDBOX recordings", () => {
  it("Amazon, TikTok, Walmart and Ads read as the system expects (never production in SANDBOX)", async () => {
    const d = deps();
    const r = Object.fromEntries(await Promise.all(["AMAZON_NA", "AMAZON_EU", "TIKTOK_SHOP", "WALMART", "AMAZON_ADS"].map(async (k) => [k, await runReadiness(k as never, d)])));
    for (const k of Object.keys(r)) {
      expect(r[k].status, `${k}: ${r[k].summary}`).toBe("READY");
      expect(r[k].production).toBe(false);
      expect(r[k].summary).toMatch(/^SANDBOX/);
      expect(r[k].calls).toBeGreaterThan(0);
    }
    expect(r.TIKTOK_SHOP.observedFields).toContain("referral_fee_amount");
    expect(r.AMAZON_ADS.observedFields).toContain("sales7d");
  });

  it("an ASIN not sold in the marketplace is inconclusive; non-data sources are not applicable", async () => {
    const view = { asin: "B0X", marketplace: "AMAZON_US", presence: "NOT_LISTED", mode: "SANDBOX", observation: null, fees: null, feePrice: null, errors: [], calls: 1 } as unknown as AmazonMarketView;
    const gw = { amazonMarketView: async () => view } as never;
    expect((await runReadiness("AMAZON_NA", deps({ gateway: gw }))).status).toBe("INCONCLUSIVE");
    const n = await runReadiness("ANTHROPIC", deps());
    expect([n.status, n.latencyMs]).toEqual(["NOT_APPLICABLE", null]);
  });

  it("LIVE without keys → NOT_CONFIGURED, nothing mixed with recordings", async () => {
    const live = deps({ mode: "LIVE", gateway: createMarketplaceGateway({ EVOLVIX_MODE: "LIVE" }, { clock: () => AT }).gateway });
    for (const k of ["AMAZON_NA", "TIKTOK_SHOP", "WALMART", "AMAZON_ADS"] as const) {
      const r = await runReadiness(k, live);
      expect(r.status, k).toBe("NOT_CONFIGURED");
      expect(r.production).toBe(false);
    }
  });

  it("the overview counts only LIVE + READY as verified", () => {
    const base = { mode: "LIVE" as const, summary: "", sample: null, findings: [], observedFields: [], calls: 1, latencyMs: 1 };
    const o = readinessOverview([
      { ...base, key: "WALMART", status: "READY", production: true },
      { ...base, key: "TIKTOK_SHOP", status: "MISMATCH", production: false },
      { ...base, key: "AMAZON_NA", status: "READY", production: false, mode: "SANDBOX" },
    ]);
    expect([o.verified, o.total, o.mismatches]).toEqual([1, READINESS_KEYS.length, ["TIKTOK_SHOP"]]);
  });
});
