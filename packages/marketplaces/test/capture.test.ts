import { describe, expect, it } from "vitest";
import {
  anonymizeCapture, CaptureLeakError, capturingTransport, createMarketplaceGateway, findLeaks, recordingGroups, secretValues,
  type CapturedExchange,
} from "../src/index.js";

const AT = new Date("2026-12-07T06:00:00Z");
const ex = (url: string, body: unknown, reqBody?: unknown, method: "GET" | "POST" = "GET"): CapturedExchange => ({
  req: { method, url, headers: { authorization: "Bearer secret-token-123456789", "x-amz-access-token": "Atza|abcdef" }, ...(reqBody ? { body: JSON.stringify(reqBody) } : {}) },
  res: { status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
  latencyMs: 120,
});

describe("anonymizeCapture", () => {
  it("drops credentials, pseudonymises account ids everywhere and scales private volumes keeping the rates", () => {
    const capture = [
      ex("https://open-api.tiktokglobalshop.com/authorization/202309/shops?app_key=APPKEY123&sign=abc&timestamp=1", { code: 0, data: { shops: [{ id: "7495012345678901234", name: "Mi tienda", cipher: "ROW_REAL_CIPHER" }] } }),
      ex("https://open-api.tiktokglobalshop.com/finance/202309/statements/7712345678/statement_transactions?shop_cipher=ROW_REAL_CIPHER&page_size=50&sign=x", {
        code: 0, data: { transactions: [{ order_id: "576543210987654321", buyer_email: "ana@example.com", revenue_amount: "200.00", referral_fee_amount: "-16.00", quantity: 4, unit_price: "50.00" }] },
      }),
      ex("https://open-api.tiktokglobalshop.com/finance/202309/statements/7712345678/statement_transactions?shop_cipher=ROW_REAL_CIPHER&page_size=50&page_token=NEXT", { code: 0, data: { transactions: [] } }),
      ex("https://api.amazon.com/auth/o2/token", { access_token: "Atza|real-token", expires_in: 3600, token_type: "bearer" }, { refresh_token: "Atzr|refresh" }, "POST"),
      ex("https://sellingpartnerapi-na.amazon.com/catalog/2022-04-01/items/B0C7K2M4QX?marketplaceIds=ATVPDKIKX0DER", { asin: "B0C7K2M4QX", summaries: [{ itemName: "Contenedores" }] }),
    ];
    const { recordings, report } = anonymizeCapture(capture, { recordedAt: AT.toISOString(), secrets: { TIKTOK_SHOP_APP_KEY: "APPKEY123" } });
    const text = JSON.stringify(recordings);
    for (const hidden of ["APPKEY123", "ROW_REAL_CIPHER", "7495012345678901234", "7712345678", "576543210987654321", "ana@example.com", "Mi tienda", "Atza|", "Atzr|", "Bearer"]) expect(text, hidden).not.toContain(hidden);

    const [shops, page1, page2, token, catalog] = recordings;
    const shop = (shops!.body as { data: { shops: Array<{ id: string; cipher: string }> } }).data.shops[0]!;
    expect(shop.id).toMatch(/^\d{19}$/); // same shape: digits stay digits
    expect(page1!.query).toEqual({ shop_cipher: shop.cipher, page_size: "50", page_token: null }); // first page: cursor must be absent
    expect(page2!.query!.page_token).toBe("NEXT");
    expect(page1!.path).toContain(`/statements/${page1!.path.split("/")[4]}/`);
    expect(page1!.path).not.toContain("7712345678");

    const line = (page1!.body as { data: { transactions: Array<Record<string, unknown>> } }).data.transactions[0]!;
    // one factor for every volume: the commission rate (16 / 200 = 8 %) and the unit price survive
    expect(Number(line.referral_fee_amount) / Number(line.revenue_amount)).toBeCloseTo(-0.08, 3);
    expect(line.unit_price).toBe("50.00");
    expect(line.revenue_amount).not.toBe("200.00");
    expect(line.revenue_amount).toMatch(/^\d+\.\d{2}$/); // same format as the API
    expect(Number.isInteger(line.quantity)).toBe(true);
    expect(line.buyer_email).toBe("REDACTED");

    expect(token!.body).toEqual({ access_token: "REDACTED", expires_in: 3600, token_type: "bearer" });
    expect(token!.bodyIncludes).toBeUndefined(); // the token request (refresh token) is never stored
    expect(catalog!.body).toEqual({ asin: "B0C7K2M4QX", summaries: [{ itemName: "Contenedores" }] }); // public data as it is
    expect(report).toMatchObject({ exchanges: 5, recordings: 5 });
    expect(report.droppedQuery).toBeGreaterThanOrEqual(4);
  });

  it("refuses to produce anything when a secret survives, naming the variable and never the value", () => {
    const capture = [ex("https://api.example.com/v1/thing", { note: "copied key sk-live-ABCDEFGH into a field" })];
    expect(() => anonymizeCapture(capture, { recordedAt: AT.toISOString(), secrets: { APIFY_TOKEN: "sk-live-ABCDEFGH" } })).toThrow(CaptureLeakError);
    try { anonymizeCapture(capture, { recordedAt: AT.toISOString(), secrets: { APIFY_TOKEN: "sk-live-ABCDEFGH" } }); } catch (e) {
      expect((e as Error).message).toContain("APIFY_TOKEN");
      expect((e as Error).message).not.toContain("sk-live-ABCDEFGH");
    }
    expect(findLeaks('{"a":"Atzr|x"}', {})).toEqual(["un token de Amazon (LWA)"]);
    expect(Object.keys(secretValues({ APIFY_TOKEN: "abcdefgh", EVOLVIX_MODE: "LIVE", WALMART_CLIENT_SECRET: "xyz" }))).toEqual(["APIFY_TOKEN"]);
  });
});

describe("capture → anonymise → replay (the capture is a working fixture)", () => {
  it("TikTok settlements, Walmart search, Amazon catalog/fees and Amazon Ads replay through the real clients", async () => {
    const sink: CapturedExchange[] = [];
    let t = 0;
    const live = createMarketplaceGateway({}, { clock: () => AT, wrap: (tr) => capturingTransport(tr, sink, () => (t += 7)) }).gateway;
    const tk = await live.tiktokSettlementSample(30);
    const wm = await live.walmartSample("Collapsible Silicone Food Storage Containers (4-pack)");
    const view = await live.amazonMarketView("B0C7K2M4QX", "AMAZON_US");
    const ads = await live.adsSample("NA", "2026-12-06");

    const { recordings } = anonymizeCapture(sink, { recordedAt: "2026-12-07T00:00:00Z", secrets: {} });
    const replayed = createMarketplaceGateway({}, { clock: () => AT, recordings: recordingGroups(recordings) }).gateway;
    const tk2 = await replayed.tiktokSettlementSample(30);
    const wm2 = await replayed.walmartSample("Collapsible Silicone Food Storage Containers (4-pack)");
    const view2 = await replayed.amazonMarketView("B0C7K2M4QX", "AMAZON_US");
    const ads2 = await replayed.adsSample("NA", "2026-12-06");

    // TikTok: same lines and field names, other ids and volumes, same commission rate
    expect(tk2.error).toBeNull();
    expect(tk2.data!.lines.length).toBe(tk.data!.lines.length);
    expect(Object.keys(tk2.data!.lines[0]!).sort()).toEqual(Object.keys(tk.data!.lines[0]!).sort());
    expect(tk2.data!.lines[0]!.product_id).not.toBe(tk.data!.lines[0]!.product_id);
    const rate = (l: { revenue_amount: string; referral_fee_amount?: string }) => Number(l.referral_fee_amount) / Number(l.revenue_amount);
    expect(rate(tk2.data!.lines[0]!)).toBeCloseTo(rate(tk.data!.lines[0]!), 3);
    // Walmart and the catalog are public: identical
    expect(wm2.data).toEqual(wm.data);
    expect(view2.observation).toEqual(view.observation);
    expect(view2.fees?.referralRate).toBeCloseTo(view.fees!.referralRate, 9);
    // Ads: same rows and columns, same ACOS
    expect(ads2.error).toBeNull();
    expect(ads2.data!.rows!.length).toBe(ads.data!.rows!.length);
    const acos = (rows: Array<{ cost: number; sales7d: number }>) => rows.reduce((s, r) => s + r.cost, 0) / rows.reduce((s, r) => s + r.sales7d, 0);
    expect(acos(ads2.data!.rows!)).toBeCloseTo(acos(ads.data!.rows!), 2);
    expect(ads2.data!.profiles[0]!.profileId).not.toBe(ads.data!.profiles[0]!.profileId);
  });
});
