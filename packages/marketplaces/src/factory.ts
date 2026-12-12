import { randomUUID } from "node:crypto";
import amazonAdsFixture from "../fixtures/amazon-ads.json";
import amazonFixture from "../fixtures/amazon.json";
import amazonGlobalFixture from "../fixtures/amazon-global.json";
import amazonSalesFixture from "../fixtures/amazon-sales.json";
import amazonInventoryFixture from "../fixtures/amazon-inventory.json";
import tiktokAdsFixture from "../fixtures/tiktok-ads.json";
import tiktokFixture from "../fixtures/tiktok.json";
import walmartFixture from "../fixtures/walmart.json";
import { ADS_LWA_TOKEN_URLS, AmazonAdsClient } from "./amazon/ads.js";
import { LwaTokenProvider } from "./amazon/lwa.js";
import { SpApiClient } from "./amazon/sp-api.js";
import type { SpApiRegion } from "./amazon/endpoints.js";
import { MarketplaceGateway, type MarketplaceConnectors } from "./gateway.js";
import { fetchTransport, realSleep, withRetry, type Clock, type Sleep, type Transport } from "./http.js";
import { MARKETPLACES_POLICY } from "./policy.js";
import { ReplayTransport, type Recording } from "./sandbox/replay.js";
import { TikTokAdsClient } from "./tiktok/ads.js";
import { TikTokShopClient, TikTokTokenProvider } from "./tiktok/client.js";
import { WalmartClient } from "./walmart/client.js";

export const SANDBOX_RECORDINGS: Record<"amazon" | "tiktok" | "walmart", Recording[]> = {
  // Global (market study) and sales (F11) recordings go last: their price-specific fee estimates win ties.
  // Amazon Ads (F11·E2) lives on its own hosts and shares the replay (same LWA host for NA).
  amazon: [...(amazonFixture.recordings as Recording[]), ...(amazonGlobalFixture.recordings as Recording[]), ...(amazonSalesFixture.recordings as Recording[]), ...(amazonAdsFixture.recordings as Recording[]), ...(amazonInventoryFixture.recordings as Recording[])],
  // TikTok API for Business (mejora 7) lives on its own host and shares the TikTok replay.
  tiktok: [...(tiktokFixture.recordings as Recording[]), ...(tiktokAdsFixture.recordings as Recording[])],
  walmart: walmartFixture.recordings as Recording[],
};

type Env = Record<string, string | undefined>;

export interface GatewayOptions {
  clock: Clock;
  /** LIVE only: network transport (default fetch with retry/backoff). */
  transport?: Transport;
  sleep?: Sleep;
  correlationId?: () => string;
  /** Wraps every channel's transport, in both modes (F12: anonymised capture of a go-live check). */
  wrap?: (t: Transport) => Transport;
  /** SANDBOX only: replay these recordings instead of the versioned fixtures (an anonymised real capture). */
  recordings?: Partial<Record<"amazon" | "tiktok" | "walmart", Recording[]>>;
}

/**
 * Connectors per channel.
 *  - EVOLVIX_MODE != LIVE → every channel replays the recorded SANDBOX responses through the real clients.
 *  - EVOLVIX_MODE = LIVE  → a channel with credentials uses the official API; one without them is
 *    UNCONFIGURED (its listings fail with an explicit error — never fall back to sandbox data in LIVE).
 */
export function createMarketplaceGateway(env: Env, opts: GatewayOptions): { gateway: MarketplaceGateway; replay: ReplayTransport[] } {
  const { clock } = opts;
  const correlationId = opts.correlationId ?? randomUUID;
  if (env.EVOLVIX_MODE !== "LIVE") {
    const rec = { ...SANDBOX_RECORDINGS, ...opts.recordings };
    const replayOf = (r: Recording[]) => {
      const replay = new ReplayTransport(r, clock);
      return { replay, transport: opts.wrap ? opts.wrap(replay.transport) : replay.transport };
    };
    const replays = { amazon: replayOf(rec.amazon), tiktok: replayOf(rec.tiktok), walmart: replayOf(rec.walmart) };
    const lwa = new LwaTokenProvider({ clientId: "sandbox", clientSecret: "sandbox", refreshToken: "sandbox" }, replays.amazon.transport, clock);
    const tiktokCreds = { appKey: "sandbox", appSecret: "sandbox", accessToken: "sandbox" };
    const connectors: MarketplaceConnectors = {
      amazon: {
        NA: { client: new SpApiClient("NA", lwa, replays.amazon.transport), mode: "SANDBOX" },
        EU: { client: new SpApiClient("EU", lwa, replays.amazon.transport), mode: "SANDBOX" },
      },
      ads: Object.fromEntries((["NA", "EU"] as SpApiRegion[]).map((region) => [region, {
        client: new AmazonAdsClient(region, "sandbox", new LwaTokenProvider({ clientId: "sandbox", clientSecret: "sandbox", refreshToken: "sandbox" }, replays.amazon.transport, clock, ADS_LWA_TOKEN_URLS[region]), replays.amazon.transport, opts.sleep ?? realSleep),
        mode: "SANDBOX" as const,
      }])),
      tiktok: { client: new TikTokShopClient(tiktokCreds, new TikTokTokenProvider(tiktokCreds, replays.tiktok.transport, clock), replays.tiktok.transport, clock), mode: "SANDBOX" },
      walmart: { client: new WalmartClient({ clientId: "sandbox", clientSecret: "sandbox" }, replays.walmart.transport, clock, () => "sandbox-correlation"), mode: "SANDBOX" },
      tiktokAds: { client: new TikTokAdsClient({ accessToken: "sandbox", advertiserId: "7300000000000000001" }, replays.tiktok.transport), mode: "SANDBOX" },
      unconfigured: {},
    };
    return { gateway: new MarketplaceGateway(connectors, clock), replay: Object.values(replays).map((r) => r.replay) };
  }

  const p = MARKETPLACES_POLICY.http;
  const base = opts.transport ?? withRetry(fetchTransport(), { ...p, sleep: opts.sleep ?? realSleep });
  const transport = opts.wrap ? opts.wrap(base) : base;
  const connectors: MarketplaceConnectors = { amazon: {}, ads: {}, tiktok: null, walmart: null, unconfigured: {} };

  for (const region of ["NA", "EU"] as SpApiRegion[]) {
    const refreshToken = env[`SPAPI_REFRESH_TOKEN_${region}`];
    if (env.SPAPI_LWA_CLIENT_ID && env.SPAPI_LWA_CLIENT_SECRET && refreshToken) {
      const lwa = new LwaTokenProvider({ clientId: env.SPAPI_LWA_CLIENT_ID, clientSecret: env.SPAPI_LWA_CLIENT_SECRET, refreshToken }, transport, clock);
      connectors.amazon[region] = { client: new SpApiClient(region, lwa, transport), mode: "LIVE" };
    } else {
      connectors.unconfigured[`AMAZON_${region}`] = `faltan SPAPI_LWA_CLIENT_ID, SPAPI_LWA_CLIENT_SECRET o SPAPI_REFRESH_TOKEN_${region}`;
    }
    // Amazon Ads: its own LWA app (Ads API access is granted per app) and the advertiser's refresh token per region
    const adsRefresh = env[`AMAZON_ADS_REFRESH_TOKEN_${region}`];
    if (env.AMAZON_ADS_CLIENT_ID && env.AMAZON_ADS_CLIENT_SECRET && adsRefresh) {
      const lwa = new LwaTokenProvider({ clientId: env.AMAZON_ADS_CLIENT_ID, clientSecret: env.AMAZON_ADS_CLIENT_SECRET, refreshToken: adsRefresh }, transport, clock, ADS_LWA_TOKEN_URLS[region]);
      connectors.ads![region] = { client: new AmazonAdsClient(region, env.AMAZON_ADS_CLIENT_ID, lwa, transport, opts.sleep ?? realSleep), mode: "LIVE" };
    } else {
      connectors.unconfigured[`ADS_${region}`] = `faltan AMAZON_ADS_CLIENT_ID, AMAZON_ADS_CLIENT_SECRET o AMAZON_ADS_REFRESH_TOKEN_${region}: el TACoS se introduce a mano`;
    }
  }
  if (env.TIKTOK_SHOP_APP_KEY && env.TIKTOK_SHOP_APP_SECRET && (env.TIKTOK_SHOP_ACCESS_TOKEN || env.TIKTOK_SHOP_REFRESH_TOKEN)) {
    const creds = {
      appKey: env.TIKTOK_SHOP_APP_KEY, appSecret: env.TIKTOK_SHOP_APP_SECRET,
      ...(env.TIKTOK_SHOP_ACCESS_TOKEN ? { accessToken: env.TIKTOK_SHOP_ACCESS_TOKEN } : {}),
      ...(env.TIKTOK_SHOP_REFRESH_TOKEN ? { refreshToken: env.TIKTOK_SHOP_REFRESH_TOKEN } : {}),
      ...(env.TIKTOK_SHOP_CIPHER ? { shopCipher: env.TIKTOK_SHOP_CIPHER } : {}),
    };
    connectors.tiktok = { client: new TikTokShopClient(creds, new TikTokTokenProvider(creds, transport, clock), transport, clock), mode: "LIVE" };
  } else {
    connectors.unconfigured.TIKTOK = "faltan TIKTOK_SHOP_APP_KEY, TIKTOK_SHOP_APP_SECRET y un token (ACCESS o REFRESH)";
  }
  // Mejora 7 · TikTok API for Business: the advertiser's long-lived access token and its advertiser id
  if (env.TIKTOK_ADS_ACCESS_TOKEN && env.TIKTOK_ADS_ADVERTISER_ID) {
    connectors.tiktokAds = { client: new TikTokAdsClient({ accessToken: env.TIKTOK_ADS_ACCESS_TOKEN, advertiserId: env.TIKTOK_ADS_ADVERTISER_ID }, transport), mode: "LIVE" };
  } else {
    connectors.unconfigured.TIKTOK_ADS = "faltan TIKTOK_ADS_ACCESS_TOKEN y TIKTOK_ADS_ADVERTISER_ID: el TACoS de TikTok Shop se introduce a mano";
  }
  if (env.WALMART_CLIENT_ID && env.WALMART_CLIENT_SECRET) {
    connectors.walmart = { client: new WalmartClient({ clientId: env.WALMART_CLIENT_ID, clientSecret: env.WALMART_CLIENT_SECRET }, transport, clock, correlationId), mode: "LIVE" };
  } else {
    connectors.unconfigured.WALMART = "faltan WALMART_CLIENT_ID y WALMART_CLIENT_SECRET";
  }
  return { gateway: new MarketplaceGateway(connectors, clock), replay: [] };
}
