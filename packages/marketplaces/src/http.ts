import { gunzipSync } from "node:zlib";

/**
 * Minimal HTTP port. Every connector talks through a `Transport`, so the same client code runs
 * against the real API (`fetchTransport`) or against recorded responses (`ReplayTransport`, SANDBOX).
 */
export interface HttpRequest {
  method: "GET" | "POST";
  url: string;
  headers: Record<string, string>;
  body?: string;
  /** The response body is gzip-compressed (Amazon Ads report files): the transport returns it decompressed. */
  decode?: "gzip";
}

export interface HttpResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export type Transport = (req: HttpRequest) => Promise<HttpResponse>;
export type Sleep = (ms: number) => Promise<void>;
export type Clock = () => Date;

export const realSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function fetchTransport(timeoutMs = 30_000): Transport {
  return async (req) => {
    const res = await fetch(req.url, {
      method: req.method, headers: req.headers, body: req.body, signal: AbortSignal.timeout(timeoutMs),
    });
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    if (req.decode === "gzip" && res.ok) {
      const raw = Buffer.from(await res.arrayBuffer());
      // S3 may already have inflated it (content-encoding) — gunzip only real gzip bytes
      const body = raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw).toString("utf8") : raw.toString("utf8");
      return { status: res.status, headers, body };
    }
    return { status: res.status, headers, body: await res.text() };
  };
}

export interface RetryOptions {
  retries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  sleep: Sleep;
}

const RETRYABLE = new Set([429, 500, 502, 503, 504]);

/**
 * Retries throttling (429) and transient 5xx responses with exponential backoff
 * (base × 2^attempt, capped), honouring `Retry-After` (seconds) when the server sends it.
 * Network errors are retried the same way; the last error/response is returned.
 */
export function withRetry(transport: Transport, opts: RetryOptions): Transport {
  return async (req) => {
    for (let attempt = 0; ; attempt++) {
      let res: HttpResponse | undefined;
      let error: unknown;
      try {
        res = await transport(req);
        if (!RETRYABLE.has(res.status)) return res;
      } catch (e) {
        error = e;
      }
      if (attempt >= opts.retries) {
        if (res) return res;
        throw error;
      }
      const retryAfter = res ? Number(res.headers["retry-after"]) : Number.NaN;
      const delay = Number.isFinite(retryAfter) && retryAfter >= 0
        ? Math.min(retryAfter * 1000, opts.maxDelayMs)
        : Math.min(opts.baseDelayMs * 2 ** attempt, opts.maxDelayMs);
      await opts.sleep(delay);
    }
  };
}

export class HttpError extends Error {
  constructor(
    readonly service: string,
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(`${service} ${status} ${code}: ${message}`);
    this.name = "HttpError";
  }
}

export function parseJson<T>(service: string, res: HttpResponse): T {
  try {
    return JSON.parse(res.body) as T;
  } catch {
    throw new HttpError(service, res.status, "INVALID_JSON", res.body.slice(0, 200));
  }
}

export const formEncode = (o: Record<string, string>): string =>
  Object.entries(o).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");

export const query = (o: Record<string, string | number | undefined>): string => {
  const parts = Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
};
