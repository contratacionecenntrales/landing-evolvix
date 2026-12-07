import { randomUUID } from "node:crypto";
import amazonFixture from "../fixtures/amazon.json";
import amazonGlobalFixture from "../fixtures/amazon-global.json";
import amazonSalesFixture from "../fixtures/amazon-sales.json";
import tiktokFixture from "../fixtures/tiktok.json";
import walmartFixture from "../fixtures/walmart.json";
import { LwaTokenProvider } from "./amazon/lwa.js";
import { SpApiClient } from "./amazon/sp-api.js";
import type { SpApiRegion } from "./amazon/endpoints.js";
import { MarketplaceGateway, type MarketplaceConnectors } from "./gateway.js";
import { fetchTransport, realSleep, withRetry, type Clock, type Sleep, type Transport } from "./http.js";
import { MARKETPLACES_POLICY } from "./policy.js";
import { ReplayTransport, type Recording } from "./sandbox/replay.js";
import { TikTokShopClient, TikTokTokenProvider } from "./tiktok/client.js";
import { WalmartClient } from "./walmart/client.js";

export const SANDBOX_RECORDINGS: Record<"amazon" | "tiktok" | "walmart", Recording[]> = {
  // Global (market study) and sales (F11) recordings go last: their price-specific fee estimates win ties.
  amazon: [...(amazonFixture.recordings as Recording[]), ...(amazonGlobalFixture.recordings as Recording[]), ...(amazonSalesFixture.recordings as Recording[])],
  tiktok: tiktokFixture.recordings as Recording[],
  walmart: walmartFixture.recordings as Recording[],
};

type Env = Record<string, string | undefined>;

export interface GatewayOptions {
  clock: Clock;
  /** LIVE only: network transport (default fetch with retry/backoff). */
  transport?: Transport;
  sleep?: Sleep;
  correlationId?: () => string;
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
    const replays = { amazon: new ReplayTransport(SANDBOX_RECORDINGS.amazon, clock), tiktok: new ReplayTransport(SANDBOX_RECORDINGS.tiktok, clock), walmart: new ReplayTransport(SANDBOX_RECORDINGS.walmart, clock) };
    const lwa = new LwaTokenProvider({ clientId: "sandbox", clientSecret: "sandbox", refreshToken: "sandbox" }, replays.amazon.transport, clock);
    const tiktokCreds = { appKey: "sandbox", appSecret: "sandbox", accessToken: "sandbox" };
    const connectors: MarketplaceConnectors = {
      amazon: {
        NA: { client: new SpApiClient("NA", lwa, replays.amazon.transport), mode: "SANDBOX" },
        EU: { client: new SpApiClient("EU", lwa, replays.amazon.transport), mode: "SANDBOX" },
      },
      tiktok: { client: new TikTokShopClient(tiktokCreds, new TikTokTokenProvider(tiktokCreds, replays.tiktok.transport, clock), replays.tiktok.transport, clock), mode: "SANDBOX" },
      walmart: { client: new WalmartClient({ clientId: "sandbox", clientSecret: "sandbox" }, replays.walmart.transport, clock, () => "sandbox-correlation"), mode: "SANDBOX" },
      unconfigured: {},
    };
    return { gateway: new MarketplaceGateway(connectors, clock), replay: Object.values(replays) };
  }

  const p = MARKETPLACES_POLICY.http;
  const transport = opts.transport ?? withRetry(fetchTransport(), { ...p, sleep: opts.sleep ?? realSleep });
  const connectors: MarketplaceConnectors = { amazon: {}, tiktok: null, walmart: null, unconfigured: {} };

  for (const region of ["NA", "EU"] as SpApiRegion[]) {
    const refreshToken = env[`SPAPI_REFRESH_TOKEN_${region}`];
    if (env.SPAPI_LWA_CLIENT_ID && env.SPAPI_LWA_CLIENT_SECRET && refreshToken) {
      const lwa = new LwaTokenProvider({ clientId: env.SPAPI_LWA_CLIENT_ID, clientSecret: env.SPAPI_LWA_CLIENT_SECRET, refreshToken }, transport, clock);
      connectors.amazon[region] = { client: new SpApiClient(region, lwa, transport), mode: "LIVE" };
    } else {
      connectors.unconfigured[`AMAZON_${region}`] = `faltan SPAPI_LWA_CLIENT_ID, SPAPI_LWA_CLIENT_SECRET o SPAPI_REFRESH_TOKEN_${region}`;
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
  if (env.WALMART_CLIENT_ID && env.WALMART_CLIENT_SECRET) {
    connectors.walmart = { client: new WalmartClient({ clientId: env.WALMART_CLIENT_ID, clientSecret: env.WALMART_CLIENT_SECRET }, transport, clock, correlationId), mode: "LIVE" };
  } else {
    connectors.unconfigured.WALMART = "faltan WALMART_CLIENT_ID y WALMART_CLIENT_SECRET";
  }
  return { gateway: new MarketplaceGateway(connectors, clock), replay: [] };
}
