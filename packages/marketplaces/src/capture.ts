/**
 * F12 · Anonymised capture of real API responses. During a go-live check the transport is wrapped so every
 * exchange is kept in memory; `anonymizeCapture` turns them into replayable `Recording`s that keep what the
 * mapping needs (field names, types, shapes, ratios) and drop what identifies the account:
 *
 *  - request headers are never kept (they carry the tokens); token exchanges keep their shape with "REDACTED";
 *  - signature/credential query parameters are dropped, presigned URLs lose their query;
 *  - account identifiers (seller, shop, order, statement, profile, report… ids) get a stable pseudonym, applied
 *    everywhere the same value appears (bodies, paths, queries), so the capture still replays end to end;
 *  - personal data (buyer, recipient, e-mail, phone, address) is redacted;
 *  - on private endpoints (settlements, orders, sales, advertising) amounts and counts are multiplied by one
 *    factor derived from the data itself and never stored: rates (commission, ACOS, TACoS) and averages survive,
 *    volumes do not;
 *  - before anything is returned, the result is scanned for the configured secret values, e-mails and LWA
 *    tokens: a hit throws `CaptureLeakError` (naming the variable, never the value) and nothing is produced.
 *
 * Public market data (catalog, offers, search, scrapers) keeps its values: it is the same for every seller.
 */
import { createHash } from "node:crypto";
import type { HttpRequest, HttpResponse, Transport } from "./http.js";
import type { Recording } from "./sandbox/replay.js";

export const CAPTURE_POLICY = {
  version: "evolvix-capture-2026.12",
  /** Query parameters that are credentials, signatures or volatile: never stored. */
  secretQuery: /^(sign|signature|timestamp|access_token|app_key|app_secret|token|api_key|key|x-amz-.*|awsaccesskeyid|expires|client_secret|refresh_token)$/i,
  /** Token endpoints: the body keeps its shape, every credential-like value becomes "REDACTED". */
  tokenPath: /\/(auth\/o2\/token|api\/v2\/token\/(get|refresh)|v3\/token|oauth\/access_token)$/,
  tokenKey: /token|secret|password|code$/i,
  /** Private endpoints: account data whose volumes are scaled and whose ids are all pseudonymised. */
  privateEndpoint: [/^open-api\.tiktokglobalshop\.com$/, /^auth\.tiktok-shops\.com$/, /^advertising-api(-eu|-fe)?\.amazon\.com$/, /amazonaws\.com$/] as RegExp[],
  privatePath: /^\/(sales|orders|finances|reports)\//,
  /** Ids that identify the account on any endpoint (also public ones: the fee estimate echoes the seller id). */
  accountIdKey: /^(seller_?id|merchant_?id|shop_?id|cipher|shop_cipher|profile_?id|account_?id|advertiser_?id|marketplaceUserId)$/i,
  /** Ids pseudonymised on private endpoints. */
  privateIdKey: /^(id|code|.*_id|.*Id|reportId|request_id)$/,
  /** Never pseudonymised: catalog/market constants the mapping and the replay need as they are. */
  keepKey: /asin|marketplace|currency|category|browse|classification|itemId|country|region|type|status/i,
  /** Account endpoints (shops, profiles, seller participations): their «name» is the seller's own name. */
  accountPath: /\/(authorization\/\d+\/shops|v2\/profiles|sellers\/v1\/marketplaceParticipations)/,
  /** Personal data: always redacted. */
  piiKey: /e-?mail|phone|buyer|recipient|address|postal|zip|first_?name|last_?name|full_?name|user_?name|nickname/i,
  /** Money (scaled on private endpoints) — unless an ancestor key is a per-unit price. */
  amountKey: /amount|fee|revenue|sales|cost|spend|value|commission|subsidy|tax|refund|settlement|payout|total/i,
  /** Counts (scaled and rounded on private endpoints). */
  countKey: /quantity|units|unit_?count|order_?count|orderItemCount|clicks|impressions|purchases|unitsSold/i,
  perUnitKey: /price|per_?unit|rate|percent|acos|roas|ctr|cvr/i,
  /** Range of the private-volume factor (derived from a hash of the data, not stored). */
  scale: [0.55, 1.65] as const,
  /** Shortest value replaced inside other strings (shorter ones only as exact matches). */
  minSubstring: 6,
} as const;

export interface CapturedExchange { req: HttpRequest; res: HttpResponse; latencyMs: number }

/** Wraps a transport and keeps every exchange (request headers included, in memory only: anonymisation drops them). */
export function capturingTransport(inner: Transport, sink: CapturedExchange[], now: () => number): Transport {
  return async (req) => {
    const t0 = now();
    const res = await inner(req);
    sink.push({ req, res, latencyMs: Math.round(now() - t0) });
    return res;
  };
}

export class CaptureLeakError extends Error {
  constructor(readonly leaks: string[]) {
    super(`La captura no se guarda: contiene ${leaks.join(", ")}. Nada se ha escrito.`);
    this.name = "CaptureLeakError";
  }
}

export interface CaptureReport {
  version: string;
  exchanges: number;
  recordings: number;
  pseudonymised: number;
  redacted: number;
  scaledValues: number;
  droppedQuery: number;
  /** Non-JSON responses kept only as their status (e.g. HTML errors). */
  nonJson: number;
}

export interface AnonymisedCapture { recordings: Recording[]; report: CaptureReport }

type Json = unknown;
type Obj = Record<string, Json>;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A pseudonym of the same shape: digits stay digits (same length), UUIDs stay UUIDs. */
function pseudonym(value: string): string {
  const h = sha(`evolvix-capture:${value}`);
  if (/^\d+$/.test(value)) {
    const digits = h.replace(/[a-f]/g, (c) => String(c.charCodeAt(0) % 10));
    return (digits.replace(/^0+/, "") + digits).slice(0, value.length).padStart(value.length, "1");
  }
  if (UUID.test(value)) return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
  return `anon_${h.slice(0, Math.max(8, Math.min(24, value.length)))}`;
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** E-mails inside public text (a brand's support address in a scraped description) are redacted, not refused. */
const redactEmails = (s: string) => s.replace(EMAIL, "[e-mail redactado]");

const isPrivate = (host: string, path: string) =>
  CAPTURE_POLICY.privateEndpoint.some((r) => r.test(host)) || CAPTURE_POLICY.privatePath.test(path);

const parse = (body: string | undefined): { ok: true; v: Json } | { ok: false } => {
  if (body === undefined || body === "") return { ok: false };
  try { return { ok: true, v: JSON.parse(body) as Json }; } catch { return { ok: false }; }
};

/** Collects the id values to pseudonymise (pass 1). */
function collectIds(v: Json, priv: boolean, out: Set<string>, key = ""): void {
  if (Array.isArray(v)) { for (const x of v) collectIds(x, priv, out, key); return; }
  if (v && typeof v === "object") { for (const [k, x] of Object.entries(v as Obj)) collectIds(x, priv, out, k); return; }
  if ((typeof v !== "string" && typeof v !== "number") || key === "") return;
  if (CAPTURE_POLICY.keepKey.test(key) && !CAPTURE_POLICY.accountIdKey.test(key)) return;
  const isId = CAPTURE_POLICY.accountIdKey.test(key) || (priv && CAPTURE_POLICY.privateIdKey.test(key));
  if (!isId) return;
  const s = String(v);
  if (s.length >= 4 && !/^(true|false|null|0)$/.test(s)) out.add(s);
}

/**
 * Turns raw exchanges into anonymised, replayable recordings. `secrets` are the configured credential values
 * by variable name (checked, never written); `recordedAt` stamps the recordings.
 */
export function anonymizeCapture(exchanges: CapturedExchange[], opts: { recordedAt: string; secrets: Record<string, string> }): AnonymisedCapture {
  const P = CAPTURE_POLICY;
  const report: CaptureReport = { version: P.version, exchanges: exchanges.length, recordings: 0, pseudonymised: 0, redacted: 0, scaledValues: 0, droppedQuery: 0, nonJson: 0 };
  const parsed = exchanges.map((e) => {
    const url = new URL(e.req.url);
    return { e, url, priv: isPrivate(url.host, url.pathname), token: P.tokenPath.test(url.pathname), res: parse(e.res.body), reqBody: parse(e.req.body) };
  });

  // pass 1: ids from responses and from the requests' JSON bodies / private paths' numeric segments
  const ids = new Set<string>();
  for (const p of parsed) {
    if (p.token) continue;
    if (p.res.ok) collectIds(p.res.v, p.priv, ids);
    if (p.reqBody.ok) collectIds(p.reqBody.v, p.priv, ids);
    for (const [k, v] of p.url.searchParams) if (!P.secretQuery.test(k)) collectIds({ [k]: v }, p.priv, ids);
    // ids that only travel in the URL of a private endpoint (a statement or order id; API versions like 202309 stay)
    if (p.priv) for (const seg of p.url.pathname.split("/")) if (/^\d{8,}$/.test(seg) || UUID.test(seg)) ids.add(seg);
  }
  // secrets are never pseudonymised into the output: they must not be there at all
  for (const s of Object.values(opts.secrets)) ids.delete(s);
  const map = new Map([...ids].map((v) => [v, pseudonym(v)]));
  const long = [...map.keys()].filter((v) => v.length >= P.minSubstring).sort((a, b) => b.length - a.length);
  report.pseudonymised = map.size;

  const replaceIn = (s: string): string => {
    const exact = map.get(s);
    if (exact !== undefined) return exact;
    let out = s;
    for (const v of long) if (out.includes(v)) out = out.split(v).join(map.get(v)!);
    return out;
  };

  // private-volume factor: from a hash of the private bodies themselves (deterministic, not stored, not reversible
  // without the raw data)
  const privBodies = parsed.filter((p) => p.priv && !p.token).map((p) => p.e.res.body).join("\u0000");
  const [lo, hi] = P.scale;
  const factor = lo + (parseInt(sha(`evolvix-capture-scale:${privBodies}`).slice(0, 8), 16) / 0xffffffff) * (hi - lo);

  const scaleNumber = (n: number, count: boolean) => {
    report.scaledValues++;
    return count ? Math.round(n * factor) : Math.round(n * factor * 100) / 100;
  };

  const walk = (v: Json, ctx: { priv: boolean; token: boolean; perUnit: boolean; account?: boolean }, key = ""): Json => {
    if (Array.isArray(v)) return v.map((x) => walk(x, ctx, key));
    if (v && typeof v === "object") {
      const out: Obj = {};
      for (const [k, x] of Object.entries(v as Obj)) out[k] = walk(x, { ...ctx, perUnit: ctx.perUnit || P.perUnitKey.test(k) }, k);
      return out;
    }
    if (ctx.token && P.tokenKey.test(key) && !/_type$/.test(key) && typeof v === "string") { report.redacted++; return "REDACTED"; }
    if ((P.piiKey.test(key) || (ctx.account && key === "name")) && (typeof v === "string" || typeof v === "number")) { report.redacted++; return "REDACTED"; }
    if (typeof v === "string") {
      if (/^https?:\/\//.test(v)) {
        try {
          const u = new URL(v);
          if ([...u.searchParams.keys()].some((k) => P.secretQuery.test(k))) { report.droppedQuery++; u.search = ""; }
          return replaceIn(u.toString());
        } catch { return replaceIn(v); }
      }
      if (ctx.priv && !ctx.perUnit && /^-?\d+(\.\d+)?$/.test(v) && (P.amountKey.test(key) || P.countKey.test(key))) {
        const decimals = v.split(".")[1]?.length ?? 0;
        const n = scaleNumber(Number(v), P.countKey.test(key) && decimals === 0);
        return n.toFixed(decimals);
      }
      return redactEmails(replaceIn(v));
    }
    if (typeof v === "number") {
      if (map.has(String(v))) return Number(map.get(String(v)));
      if (ctx.priv && !ctx.perUnit && (P.amountKey.test(key) || P.countKey.test(key))) return scaleNumber(v, Number.isInteger(v) && P.countKey.test(key));
    }
    return v;
  };

  // paths and kept query parameters
  const recordings: Recording[] = parsed.map((p) => {
    const query: Record<string, string | null> = {};
    for (const [k, v] of p.url.searchParams) {
      if (P.secretQuery.test(k)) { report.droppedQuery++; continue; }
      query[k] = replaceIn(v);
    }
    const body = p.res.ok ? walk(p.res.v, { priv: p.priv, token: p.token, perUnit: false, account: P.accountPath.test(p.url.pathname) }) : (report.nonJson++, { nonJson: true, status: p.e.res.status });
    const reqBody = p.token || !p.e.req.body ? undefined
      : p.reqBody.ok ? JSON.stringify(walk(p.reqBody.v, { priv: p.priv, token: false, perUnit: false })) : replaceIn(p.e.req.body);
    const contentType = p.e.res.headers["content-type"];
    return {
      recordedAt: opts.recordedAt, method: p.e.req.method, host: p.url.host,
      path: p.url.pathname.split("/").map((seg) => {
        const raw = decodeURIComponent(seg);
        const out = replaceIn(raw);
        return out === raw ? seg : encodeURIComponent(out);
      }).join("/"),
      ...(Object.keys(query).length ? { query } : {}),
      ...(reqBody !== undefined ? { bodyIncludes: reqBody } : {}),
      status: p.e.res.status, body,
      ...(contentType && !/json/.test(contentType) ? { headers: { "content-type": contentType } } : {}),
      latencyMs: p.e.latencyMs,
    };
  });

  // replay disambiguation: a query parameter some exchanges of the same endpoint carry and others don't is
  // required-absent (null) in the others (first page vs cursor pages); a POST body only matters when the same
  // endpoint was called with different bodies
  const byEndpoint = new Map<string, Recording[]>();
  for (const r of recordings) byEndpoint.set(`${r.method} ${r.host}${r.path}`, [...(byEndpoint.get(`${r.method} ${r.host}${r.path}`) ?? []), r]);
  for (const group of byEndpoint.values()) {
    const keys = new Set(group.flatMap((r) => Object.keys(r.query ?? {})));
    for (const r of group) for (const k of keys) if (!(r.query && k in r.query)) r.query = { ...r.query, [k]: null };
    if (new Set(group.map((r) => r.bodyIncludes)).size <= 1) for (const r of group) delete r.bodyIncludes;
  }
  report.recordings = recordings.length;

  const leaks = findLeaks(JSON.stringify(recordings), opts.secrets);
  if (leaks.length) throw new CaptureLeakError(leaks);
  return { recordings, report };
}

/** Secret values (reported by variable name), e-mails and LWA tokens in a serialised capture. */
export function findLeaks(text: string, secrets: Record<string, string>): string[] {
  const out: string[] = [];
  for (const [name, value] of Object.entries(secrets)) if (value && value.length >= 6 && text.includes(value)) out.push(`el valor de ${name}`);
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text)) out.push("una dirección de e-mail");
  if (/Atz[ar]\|/.test(text)) out.push("un token de Amazon (LWA)");
  if (/Bearer\s+[A-Za-z0-9._-]{12,}/.test(text)) out.push("un token Bearer");
  return out;
}

/** Values of the credential variables in an environment, by name (for the leak check; never written). */
export function secretValues(env: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    if (v && /TOKEN|SECRET|KEY|PASSWORD|CLIENT_ID|CIPHER|DATABASE_URL|WEBHOOK/i.test(k) && v.length >= 6) out[k] = v;
  }
  return out;
}

/** Splits recordings by the gateway's replay channel (SANDBOX `recordings` option). */
export function recordingGroups(recordings: Recording[]): Record<"amazon" | "tiktok" | "walmart", Recording[]> {
  const out = { amazon: [] as Recording[], tiktok: [] as Recording[], walmart: [] as Recording[] };
  for (const r of recordings) (/tiktok/.test(r.host) ? out.tiktok : /walmart/.test(r.host) ? out.walmart : out.amazon).push(r);
  return out;
}

/** What `pnpm ops:readiness --record` writes per source, and what `--replay` reads back. */
export interface CaptureFile {
  format: "evolvix-capture";
  version: string;
  /** The capture's clock (a replay runs at this instant: report windows and "yesterday" stay the same). */
  capturedAt: string;
  key: string;
  mode: string;
  /** The samples the check used (ASIN, keyword…), so a replay asks for the same things. */
  samples: unknown;
  report: CaptureReport;
  recordings: Recording[];
}

export function parseCaptureFile(text: string, name: string): CaptureFile {
  const f = JSON.parse(text) as Partial<CaptureFile>;
  if (f.format !== "evolvix-capture" || !Array.isArray(f.recordings) || !f.capturedAt || !f.key) {
    throw new Error(`${name} no es una captura de Evolvix (falta format, capturedAt, key o recordings).`);
  }
  return f as CaptureFile;
}
