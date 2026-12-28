import { describe, expect, it } from "vitest";
import { SPEND_POLICY, spendConfig, spendStatus } from "../src/spend.js";

const usage = (o: Partial<Parameters<typeof spendStatus>[0]> = {}) => ({ llmTokensIn: 0, llmTokensOut: 0, llmRuns: 0, scraperItems: 0, scraperReports: 0, ...o });

describe("spendConfig", () => {
  it("uses the policy caps unless the server overrides them; prices only when set", () => {
    const d = spendConfig({});
    expect(d.caps).toEqual({ llmTokens: SPEND_POLICY.caps.llmTokens, scraperItems: SPEND_POLICY.caps.scraperItems, eur: null });
    expect(d.prices).toEqual({ llmInPerMTok: null, llmOutPerMTok: null, scraperPer1000Items: null });
    const c = spendConfig({ EVOLVIX_DAILY_CAP_LLM_TOKENS: "500000", EVOLVIX_DAILY_CAP_EUR: "12,5", EVOLVIX_LLM_EUR_PER_MTOK_IN: "abc", EVOLVIX_DAILY_CAP_SCRAPER_ITEMS: "-3" });
    expect(c.caps).toEqual({ llmTokens: 500_000, scraperItems: SPEND_POLICY.caps.scraperItems, eur: 12.5 });
    expect(c.prices.llmInPerMTok).toBeNull(); // not a number → not a price (never guessed)
  });
});

describe("spendStatus", () => {
  const caps = { llmTokens: 1_000_000, scraperItems: 1_000, eur: null };
  const noPrices = { llmInPerMTok: null, llmOutPerMTok: null, scraperPer1000Items: null };

  it("warns from 80 % and blocks at the cap, per kind", () => {
    const warn = spendStatus(usage({ llmTokensIn: 700_000, llmTokensOut: 100_000, llmRuns: 9 }), caps, noPrices, "2026-12-09", "LIVE");
    expect(warn.llm).toMatchObject({ used: 800_000, state: "WARN", runs: 9 });
    expect(warn.blocked).toEqual({ llm: false, scrapers: false });
    const capped = spendStatus(usage({ scraperItems: 1_000, scraperReports: 4 }), caps, noPrices, "2026-12-09", "LIVE");
    expect(capped.scrapers.state).toBe("CAPPED");
    expect(capped.blocked).toEqual({ llm: false, scrapers: true });
    expect(capped.lines.join(" ")).toMatch(/no lanza misiones/);
  });

  it("computes euros only with every price, and the euro cap blocks both", () => {
    const none = spendStatus(usage({ llmTokensIn: 1_000_000 }), { ...caps, llmTokens: 10_000_000, eur: 5 }, noPrices, "2026-12-09", "LIVE");
    expect(none.eur).toMatchObject({ used: null, state: null });
    expect(none.eur.missingPrices).toHaveLength(3);
    expect(none.blocked.llm).toBe(false);
    // 1 MTok in × 3 € + 0.2 MTok out × 15 € + 500 items × 2 €/1000 = 3 + 3 + 1 = 7 € ≥ 5 € cap
    const priced = spendStatus(usage({ llmTokensIn: 1_000_000, llmTokensOut: 200_000, scraperItems: 500 }), { ...caps, llmTokens: 10_000_000, eur: 5 },
      { llmInPerMTok: 3, llmOutPerMTok: 15, scraperPer1000Items: 2 }, "2026-12-09", "LIVE");
    expect(priced.eur).toMatchObject({ used: 7, cap: 5, state: "CAPPED" });
    expect(priced.blocked).toEqual({ llm: true, scrapers: true });
  });

  it("says SANDBOX costs nothing; a zero cap blocks (never divides by zero)", () => {
    const s = spendStatus(usage(), { llmTokens: 0, scraperItems: 10, eur: null }, noPrices, "2026-12-09", "SANDBOX");
    expect(s.lines[0]).toMatch(/SANDBOX/);
    expect(s.blocked.llm).toBe(true);
  });
});
