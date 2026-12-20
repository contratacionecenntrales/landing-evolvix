import { describe, expect, it } from "vitest";
import { allowedMarkets, inMarket, marketCards, marketFilter, marketplaceLabel, marketSpace, marketTarget, normalizeMarkets, productInMarket, resolveMarket } from "../src/markets.js";

describe("mercados", () => {
  it("el propietario y los usuarios sin restricción ven todo, con la vista global primero", () => {
    expect(allowedMarkets({ role: "OWNER", markets: ["ES"] }).map((m) => m.key)[0]).toBe("GLOBAL");
    expect(allowedMarkets({ role: "OPERATOR", markets: [] })).toHaveLength(8);
  });
  it("un usuario restringido solo ve sus países y no puede abrir otro aunque lo pida", () => {
    const allowed = allowedMarkets({ role: "OPERATOR", markets: ["DE", "ES", "XX", "ES"] });
    expect(allowed.map((m) => m.key)).toEqual(["ES", "DE"]);
    expect(resolveMarket("US", allowed).key).toBe("ES");
    expect(resolveMarket("GLOBAL", allowed).key).toBe("ES");
    expect(resolveMarket("DE", allowed).key).toBe("DE");
    expect(normalizeMarkets(["GLOBAL", "it", "IT"])).toEqual(["IT"]);
  });
  it("cada mercado filtra sus marketplaces; la UE agrupa sus países", () => {
    const es = marketSpace("ES")!; const eu = marketSpace("EU")!; const gl = marketSpace("GLOBAL")!;
    expect(inMarket(es, "AMAZON_ES")).toBe(true);
    expect(inMarket(es, "AMAZON_DE")).toBe(false);
    expect(inMarket(eu, "TIKTOK_IT")).toBe(true);
    expect(inMarket(gl, null)).toBe(true);
    expect(marketFilter(gl)).toBeNull();
    expect(productInMarket(es, { primaryMarketplace: "AMAZON_US", listings: [{ marketplace: "AMAZON_ES" }] })).toBe(true);
    expect(productInMarket(es, { primaryMarketplace: "AMAZON_US", listings: [{ marketplace: "WALMART_US" }] })).toBe(false);
  });
  it("las tarjetas cuentan exactamente lo de cada mercado", () => {
    const spaces = allowedMarkets({ role: "OWNER" }).filter((m) => ["GLOBAL", "US", "ES"].includes(m.key));
    const cards = marketCards(spaces, {
      niches: [{ marketplace: "AMAZON_US" }, { marketplace: "AMAZON_ES" }],
      products: [
        { primaryMarketplace: "AMAZON_US", stage: "LAUNCHED", verdict: "PASS", score: 81 },
        { primaryMarketplace: "AMAZON_US", stage: "REVIEW", verdict: "REVIEW", score: 60, listings: [{ marketplace: "AMAZON_ES" }] },
      ],
      alerts: [{ marketplace: null, productMarketplace: "AMAZON_US", severity: "CRITICAL" }, { marketplace: "AMAZON_ES", productMarketplace: "AMAZON_US", severity: "INFO" }],
      launches: [],
    });
    const [gl, us, es] = cards;
    expect(gl).toMatchObject({ niches: 2, products: 2, pass: 1, alerts: 2, best: 81 });
    expect(us).toMatchObject({ niches: 1, products: 2, launched: 1, critical: 1, alerts: 1, state: "1 lanzado(s)" });
    expect(es).toMatchObject({ niches: 1, products: 1, pass: 0, review: 1, alerts: 1, best: 60, state: "En investigación" });
  });
  it("el Director planifica cada país en su Amazon (la UE, donde hay más candidatos evaluados)", () => {
    expect(marketTarget(marketSpace("GLOBAL")!, [["AMAZON_US"]])).toBeNull();
    expect(marketTarget(marketSpace("UK")!, [])).toBe("AMAZON_UK");
    expect(marketTarget(marketSpace("ES")!, [["AMAZON_US"]])).toBe("AMAZON_ES");
    // EU: the Amazon with most candidates evaluated; ties keep the preference order (DE, FR, IT, ES)
    expect(marketTarget(marketSpace("EU")!, [])).toBe("AMAZON_DE");
    expect(marketTarget(marketSpace("EU")!, [["AMAZON_ES", "AMAZON_FR"], ["AMAZON_ES"], ["AMAZON_ES", "AMAZON_DE"], ["AMAZON_FR"]])).toBe("AMAZON_ES");
    expect(marketTarget(marketSpace("EU")!, [["AMAZON_FR"], ["AMAZON_IT"]])).toBe("AMAZON_FR");
    expect(marketplaceLabel("AMAZON_DE")).toBe("Amazon Alemania");
    expect(marketplaceLabel("TIKTOK_US")).toBe("TikTok Shop EE. UU.");
  });
});
