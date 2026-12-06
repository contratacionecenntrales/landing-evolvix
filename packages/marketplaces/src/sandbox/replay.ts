import type { Clock, HttpRequest, HttpResponse, Sleep, Transport } from "../http.js";

/**
 * A recorded API exchange. Replays go through the real clients and mappers (token exchange,
 * signing, parsing), so SANDBOX exercises the same code as LIVE — only the network is swapped.
 */
export interface Recording {
  /** The response is valid from this instant on (lets fixtures model a time series). */
  recordedAt: string;
  method: "GET" | "POST";
  host: string;
  path: string;
  /** Subset of query parameters that must match (signature/timestamp params are ignored); null = must be absent (first page vs `after=` cursor pages). */
  query?: Record<string, string | null>;
  /** Substring the request body must contain (e.g. the marketplace id of a POST). */
  bodyIncludes?: string;
  status: number;
  body: unknown;
  headers?: Record<string, string>;
  /** Response time measured when the exchange was recorded; replayed only when a `sleep` is given. */
  latencyMs?: number;
}

export interface ReplayLogEntry { method: string; host: string; path: string; status: number; latencyMs: number }

export class ReplayTransport {
  readonly log: ReplayLogEntry[] = [];

  /**
   * @param sleep when given, each response waits its recorded `latencyMs` (SANDBOX UIs show real
   *              concurrent work); tests omit it and replay instantly.
   */
  constructor(private readonly recordings: Recording[], private readonly clock: Clock, private readonly sleep?: Sleep) {}

  readonly transport: Transport = async (req: HttpRequest): Promise<HttpResponse> => {
    const url = new URL(req.url);
    const candidates = this.recordings.filter((r) =>
      r.method === req.method && r.host === url.host && r.path === url.pathname &&
      Object.entries(r.query ?? {}).every(([k, v]) => (v === null ? !url.searchParams.has(k) : url.searchParams.get(k) === v)) &&
      (r.bodyIncludes === undefined || (req.body ?? "").includes(r.bodyIncludes)),
    );
    const now = this.clock().getTime();
    const sorted = [...candidates].sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
    const valid = sorted.filter((r) => Date.parse(r.recordedAt) <= now);
    const hit = valid[valid.length - 1] ?? sorted[0];
    const res: HttpResponse = hit
      ? { status: hit.status, headers: { "content-type": "application/json", ...hit.headers }, body: JSON.stringify(hit.body) }
      : { status: 404, headers: { "content-type": "application/json" }, body: JSON.stringify({ errors: [{ code: "NotFound", message: `SANDBOX: sin grabación para ${req.method} ${url.pathname}` }] }) };
    const latencyMs = hit?.latencyMs ?? 0;
    if (this.sleep && latencyMs > 0) await this.sleep(latencyMs);
    this.log.push({ method: req.method, host: url.host, path: url.pathname, status: res.status, latencyMs });
    return res;
  };
}
