import { describe, expect, it } from "vitest";
import { AMAZON_MARKETPLACES, createMarketplaceGateway, HttpError, SpApiClient, LwaTokenProvider, MarketplaceGateway, type Transport } from "../src/index.js";
import { DAY1, DAY2 } from "./helpers.js";

const AMAZON = ["AMAZON_US", "AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES"] as const;
const ASINS = ["B0C7K2M4QX", "B0CN7T5VXD", "B0BZ3QK8RM", "B0D2W4H6PJ"];

async function views(asin: string, at: Date) {
  const { gateway } = createMarketplaceGateway({}, { clock: () => at });
  return Promise.all(AMAZON.map((m) => gateway.amazonMarketView(asin, m)));
}

describe("Amazon cross-market view (market study)", () => {
  it("covers the 4 reference ASINs in the 6 Amazon marketplaces without SANDBOX gaps", async () => {
    for (const asin of ASINS) {
      for (const v of await views(asin, DAY2)) {
        expect(v.errors, `${asin} ${v.marketplace}`).toEqual([]);
        expect(["LISTED", "NOT_LISTED"]).toContain(v.presence);
        if (v.presence === "LISTED") {
          expect(v.observation!.images!.map((i) => i.variant)).toEqual(["MAIN", "PT01"]);
          expect(v.fees!.price).toBe(v.feePrice);
          expect(v.fees!.currency).toBe(AMAZON_MARKETPLACES[v.marketplace]!.currency);
        }
      }
    }
  });

  it("estimates fees at each marketplace's own Buy Box price", async () => {
    const [us, uk, de, fr, it_, es] = await views("B0C7K2M4QX", DAY2);
    // US Buy Box 20.99 on D2 → referral 15 % = 3.1485 → 3.15; FBA 5.31
    expect(us!).toMatchObject({ presence: "LISTED", feePrice: 20.99, fees: { referralFee: 3.15, fulfillmentFee: 5.31 } });
    expect(us!.fees!.referralRate).toBeCloseTo(3.15 / 20.99, 12);
    // UK FBA rose 3.08 → 3.41 on D2; Buy Box 21.99 → referral 3.2985 → 3.30
    expect(uk!).toMatchObject({ feePrice: 21.99, fees: { currency: "GBP", referralFee: 3.3, fulfillmentFee: 3.41 } });
    expect(de!.fees).toMatchObject({ currency: "EUR", price: 25.99, referralFee: 3.9, fulfillmentFee: 3.69 });
    expect(fr!.observation).toMatchObject({ price: 26.99, lowestPrice: 25.49, offerCount: 4, bsr: 6120, bsrCategory: "Cuisine et Maison", amazonRetailOffer: false });
    expect(it_!.fees).toMatchObject({ referralFee: 4.12, fulfillmentFee: 3.71 });
    expect(es!.observation!.title).toMatch(/Recipientes plegables/);

    const usD1 = (await views("B0C7K2M4QX", DAY1))[0]!;
    expect(usD1).toMatchObject({ feePrice: 23.99, fees: { referralFee: 3.6 } });
  });

  it("a catalog 404 means the ASIN is not sold there (not an error)", async () => {
    const chair = await views("B0BZ3QK8RM", DAY2);
    expect(chair.map((v) => v.presence)).toEqual(["LISTED", "NOT_LISTED", "LISTED", "LISTED", "NOT_LISTED", "LISTED"]);
    const gummies = await views("B0D2W4H6PJ", DAY2);
    expect(gummies.filter((v) => v.presence === "LISTED").map((v) => v.marketplace)).toEqual(["AMAZON_US", "AMAZON_UK"]);
    const fan = await views("B0CN7T5VXD", DAY2);
    expect(fan.find((v) => v.marketplace === "AMAZON_DE")!.observation!.amazonRetailOffer).toBe(true);
    // an unknown ASIN is NOT_LISTED everywhere and makes one call per marketplace (catalog only)
    const unknown = await views("B000000000", DAY2);
    expect(unknown.every((v) => v.presence === "NOT_LISTED" && v.calls === 1 && !v.fees)).toBe(true);
  });

  it("other failures are ERROR with the step, and LIVE without credentials is UNCONFIGURED", async () => {
    const clock = () => DAY2;
    const failing: Transport = async (req) => req.url.includes("/auth/o2/token")
      ? { status: 200, headers: {}, body: JSON.stringify({ access_token: "t", expires_in: 3600 }) }
      : { status: 503, headers: {}, body: JSON.stringify({ errors: [{ code: "ServiceUnavailable", message: "try later" }] }) };
    const lwa = new LwaTokenProvider({ clientId: "a", clientSecret: "b", refreshToken: "c" }, failing, clock);
    const gw = new MarketplaceGateway({ amazon: { NA: { client: new SpApiClient("NA", lwa, failing), mode: "LIVE" } }, tiktok: null, walmart: null, unconfigured: { AMAZON_EU: "faltan credenciales EU" } }, clock);
    const us = await gw.amazonMarketView("B0C7K2M4QX", "AMAZON_US");
    expect(us).toMatchObject({ presence: "ERROR", mode: "LIVE", errors: [{ step: "catalog" }] });
    expect(us.errors[0]!.message).toMatch(/503 ServiceUnavailable/);
    expect(await gw.amazonMarketView("B0C7K2M4QX", "AMAZON_FR")).toMatchObject({ presence: "UNCONFIGURED", errors: [{ message: "faltan credenciales EU" }] });
    expect(new HttpError("SP-API", 404, "NotFound", "x").status).toBe(404);
  });
});
