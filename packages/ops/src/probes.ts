/**
 * «Probar conexión» (F10): one light, read-only call per source with the configured credentials. It proves
 * the credentials and permissions work; it never reads market data into the system (that only happens in
 * LIVE through the regular connectors, behind the data contracts). Runs with credentials in either mode,
 * so the CEO can check the keys before switching EVOLVIX_MODE to LIVE. Secrets are never part of a result.
 */
import {
  ADS_LWA_TOKEN_URLS, AmazonAdsClient, HttpError, LwaTokenProvider, AMAZON_MARKETPLACES, parseJson, TikTokAdsClient, TikTokShopClient, TikTokTokenProvider, WalmartClient,
  type Clock, type Transport,
} from "@evolvix/marketplaces";
import { CONNECTIONS, connectionStatus, type ConnectionKey } from "./connections.js";

type Env = Record<string, string | undefined>;

export interface ProbeCheck { name: string; ok: boolean; detail: string }

export interface ProbeResult {
  key: ConnectionKey;
  /** true = works · false = configured but failing · null = not checked (missing variables or no automatic check). */
  ok: boolean | null;
  latencyMs: number | null;
  detail: string;
  checks: ProbeCheck[];
  /** EVOLVIX_MODE when the check ran (keys can be checked in SANDBOX before going LIVE). */
  mode: "LIVE" | "SANDBOX";
}

export interface ProbeDeps {
  transport: Transport;
  clock: Clock;
  /** Elapsed-time source (ms). */
  now: () => number;
  metaGraphVersion: string;
  /** AI API check (OpenAI by default, or Claude; lives in @evolvix/agents): returns a short description. */
  openai?: (env: Env) => Promise<string>;
  /** Embeddings check (OpenAI or Voyage; lives in @evolvix/jarvis): returns a short description. */
  embeddings?: (env: Env) => Promise<string>;
}

const APIFY = "https://api.apify.com";

function describe(e: unknown): string {
  if (e instanceof HttpError) {
    const hint = e.status === 401 || e.status === 403 ? " → credenciales rechazadas o sin permiso" : e.status === 404 ? " → no existe (revisa el id)" : e.status === 429 ? " → límite de peticiones; prueba en un minuto" : "";
    return `${e.message.slice(0, 240)}${hint}`;
  }
  return e instanceof Error ? e.message.slice(0, 240) : String(e).slice(0, 240);
}

async function getJson<T>(transport: Transport, service: string, url: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await transport({ method: "GET", url, headers: { accept: "application/json", ...headers } });
  if (res.status >= 400) throw new HttpError(service, res.status, "HTTP_ERROR", res.body.slice(0, 160));
  return parseJson<T>(service, res);
}

export async function probeConnection(key: ConnectionKey, env: Env, deps: ProbeDeps): Promise<ProbeResult> {
  const def = CONNECTIONS.find((c) => c.key === key);
  if (!def) throw new Error(`Conexión desconocida: ${key}`);
  const mode: ProbeResult["mode"] = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const status = connectionStatus(def, env);
  const base = { key, mode, checks: [] as ProbeCheck[] };
  if (!def.probe) return { ...base, ok: null, latencyMs: null, detail: def.noProbeReason ?? "Sin comprobación automática." };
  if (status.state !== "READY") return { ...base, ok: null, latencyMs: null, detail: `Sin configurar: faltan ${status.missing.join(", ")}.` };

  const v = (k: string) => env[k]!.trim();
  const t0 = deps.now();
  const checks: ProbeCheck[] = [];
  try {
    let detail: string;
    switch (def.probe) {
      case "LWA": {
        const region = key === "AMAZON_EU" ? "EU" : "NA";
        await new LwaTokenProvider({ clientId: v("SPAPI_LWA_CLIENT_ID"), clientSecret: v("SPAPI_LWA_CLIENT_SECRET"), refreshToken: v(`SPAPI_REFRESH_TOKEN_${region}`) }, deps.transport, deps.clock).token();
        detail = `Amazon emitió un token de acceso LWA para la región ${region}: la aplicación y el refresh token son válidos.`;
        break;
      }
      case "ADS": {
        const marketplaces = new Map(Object.entries(AMAZON_MARKETPLACES).map(([k, m]) => [m!.id, k]));
        for (const region of ["NA", "EU"] as const) {
          if (!env[`AMAZON_ADS_REFRESH_TOKEN_${region}`]?.trim()) continue;
          try {
            const lwa = new LwaTokenProvider({ clientId: v("AMAZON_ADS_CLIENT_ID"), clientSecret: v("AMAZON_ADS_CLIENT_SECRET"), refreshToken: v(`AMAZON_ADS_REFRESH_TOKEN_${region}`) }, deps.transport, deps.clock, ADS_LWA_TOKEN_URLS[region]);
            const profiles = await new AmazonAdsClient(region, v("AMAZON_ADS_CLIENT_ID"), lwa, deps.transport, async () => {}).profiles();
            const sellers = profiles.filter((p) => p.accountInfo?.type === "seller");
            const ours = sellers.map((p) => marketplaces.get(p.accountInfo.marketplaceStringId) ?? p.countryCode);
            checks.push({ name: `Región ${region}`, ok: sellers.length > 0, detail: sellers.length ? `${sellers.length} perfil(es) de vendedor: ${ours.join(", ")}` : "sin perfiles de vendedor (¿campañas creadas con esta cuenta?)" });
          } catch (e) {
            checks.push({ name: `Región ${region}`, ok: false, detail: describe(e) });
          }
        }
        const bad = checks.filter((c) => !c.ok);
        detail = checks.map((c) => `${c.name}: ${c.detail}`).join(" · ");
        if (bad.length) throw new Error(detail);
        break;
      }
      case "TIKTOK_ADS": {
        const adv = await new TikTokAdsClient({ accessToken: v("TIKTOK_ADS_ACCESS_TOKEN"), advertiserId: v("TIKTOK_ADS_ADVERTISER_ID") }, deps.transport).advertiser();
        detail = `TikTok Ads autorizó el anunciante (moneda ${adv.currency || "—"}, zona horaria ${adv.timezone || "—"}).`;
        break;
      }
      case "WALMART":
        await new WalmartClient({ clientId: v("WALMART_CLIENT_ID"), clientSecret: v("WALMART_CLIENT_SECRET") }, deps.transport, deps.clock, () => "evolvix-connection-check").token();
        detail = "Walmart emitió un token de acceso (client credentials).";
        break;
      case "EBAY": {
        const res = await deps.transport({
          method: "POST", url: "https://api.ebay.com/identity/v1/oauth2/token",
          headers: { authorization: `Basic ${Buffer.from(`${v("EBAY_CLIENT_ID")}:${v("EBAY_CLIENT_SECRET")}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
          body: "grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope",
        });
        if (res.status !== 200 || !/"access_token"/.test(res.body)) throw new Error(`eBay ${res.status}: no emitió el token de aplicación (revisa el keyset de Production).`);
        detail = "eBay emitió un token de aplicación (Browse API, solo lectura).";
        break;
      }
      case "ETSY": {
        const ping = await getJson<{ application_id?: number }>(deps.transport, "Etsy", "https://openapi.etsy.com/v3/application/openapi-ping", { "x-api-key": v("ETSY_API_KEY") });
        detail = `Etsy aceptó la clave (aplicación ${ping.application_id ?? "—"}).`;
        break;
      }
      case "TIKTOK": {
        const creds = {
          appKey: v("TIKTOK_SHOP_APP_KEY"), appSecret: v("TIKTOK_SHOP_APP_SECRET"),
          ...(env.TIKTOK_SHOP_ACCESS_TOKEN?.trim() ? { accessToken: v("TIKTOK_SHOP_ACCESS_TOKEN") } : {}),
          ...(env.TIKTOK_SHOP_REFRESH_TOKEN?.trim() ? { refreshToken: v("TIKTOK_SHOP_REFRESH_TOKEN") } : {}),
          ...(env.TIKTOK_SHOP_CIPHER?.trim() ? { shopCipher: v("TIKTOK_SHOP_CIPHER") } : {}),
        };
        const client = new TikTokShopClient(creds, new TikTokTokenProvider(creds, deps.transport, deps.clock), deps.transport, deps.clock);
        const shops = await client.authorizedShops();
        detail = `${shops.length} tienda(s) autorizada(s) para la app.`;
        if (!shops.length) throw new Error("La app no tiene ninguna tienda autorizada: autorízala desde Seller Center.");
        break;
      }
      case "APIFY": {
        const auth = { authorization: `Bearer ${v("APIFY_TOKEN")}` };
        const me = await getJson<{ data?: { username?: string } }>(deps.transport, "Apify", `${APIFY}/v2/users/me`, auth);
        const actors = def.optional!.filter((k) => env[k]?.trim());
        for (const k of actors) {
          const id = v(k).replace("/", "~");
          try {
            await getJson(deps.transport, "Apify", `${APIFY}/v2/acts/${encodeURIComponent(id).replace("%7E", "~")}`, auth);
            checks.push({ name: k, ok: true, detail: `actor ${v(k)} accesible` });
          } catch (e) {
            checks.push({ name: k, ok: false, detail: describe(e) });
          }
        }
        const bad = checks.filter((c) => !c.ok);
        detail = `Token válido (usuario ${me.data?.username ?? "—"}); ${actors.length - bad.length}/${actors.length} actor(es) accesibles.`;
        if (bad.length) throw new Error(`${detail} Revisa: ${bad.map((c) => c.name).join(", ")}.`);
        break;
      }
      case "META": {
        const me = await getJson<{ id?: string; name?: string }>(deps.transport, "Meta Graph", `https://graph.facebook.com/${deps.metaGraphVersion}/me?fields=id,name&access_token=${encodeURIComponent(v("META_ADS_ACCESS_TOKEN"))}`);
        detail = `Token válido (${me.name ?? me.id ?? "cuenta"}). El acceso a la Ad Library se confirma en la primera misión (ads_archive).`;
        break;
      }
      case "OPENAI":
        if (!deps.openai) throw new Error("Comprobación de la API de OpenAI no disponible en este proceso.");
        detail = await deps.openai(env);
        break;
      case "EMBEDDINGS":
        if (!deps.embeddings) throw new Error("Comprobación de los embeddings no disponible en este proceso.");
        detail = await deps.embeddings(env);
        break;
    }
    return { ...base, checks, ok: true, latencyMs: Math.round(deps.now() - t0), detail };
  } catch (e) {
    return { ...base, checks, ok: false, latencyMs: Math.round(deps.now() - t0), detail: describe(e) };
  }
}
