import { HttpError, parseJson, query, type Sleep, type Transport } from "@evolvix/marketplaces";

export const BRIGHTDATA_API = "https://api.brightdata.com";

/**
 * Bright Data Datasets API v3: trigger a collection (`POST /datasets/v3/trigger`), poll its progress
 * (`GET /datasets/v3/progress/{snapshot}`) and download the snapshot (`GET /datasets/v3/snapshot/{id}`).
 */
export class BrightDataClient {
  constructor(
    private readonly token: string,
    private readonly transport: Transport,
    private readonly sleep: Sleep,
    private readonly opts: { pollMs: number; maxPolls: number } = { pollMs: 5_000, maxPolls: 60 },
    private readonly base = BRIGHTDATA_API,
  ) {}

  async collect(datasetId: string, inputs: Array<Record<string, unknown>>, onProgress?: (status: string, n: number) => void): Promise<Record<string, unknown>[]> {
    const trig = await this.call("POST", `/datasets/v3/trigger${query({ dataset_id: datasetId, include_errors: "true" })}`, JSON.stringify(inputs));
    const snapshot = parseJson<{ snapshot_id?: string }>("Bright Data", trig).snapshot_id;
    if (!snapshot) throw new HttpError("Bright Data", trig.status, "NO_SNAPSHOT", "la respuesta no trae snapshot_id");
    for (let i = 0; i < this.opts.maxPolls; i++) {
      const p = parseJson<{ status: string }>("Bright Data", await this.call("GET", `/datasets/v3/progress/${encodeURIComponent(snapshot)}`));
      onProgress?.(p.status, i + 1);
      if (p.status === "ready") break;
      if (p.status === "failed") throw new HttpError("Bright Data", 200, "FAILED", `la colección ${snapshot} falló`);
      if (i === this.opts.maxPolls - 1) throw new HttpError("Bright Data", 200, "TIMEOUT", `la colección ${snapshot} no terminó a tiempo`);
      await this.sleep(this.opts.pollMs);
    }
    const data = parseJson<unknown>("Bright Data", await this.call("GET", `/datasets/v3/snapshot/${encodeURIComponent(snapshot)}${query({ format: "json" })}`));
    if (!Array.isArray(data)) throw new HttpError("Bright Data", 200, "UNEXPECTED", "el snapshot no es una lista");
    return data as Record<string, unknown>[];
  }

  private async call(method: "GET" | "POST", path: string, body?: string) {
    const res = await this.transport({
      method, url: `${this.base}${path}`,
      headers: { authorization: `Bearer ${this.token}`, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body } : {}),
    });
    if (res.status >= 400) throw new HttpError("Bright Data", res.status, "HTTP_ERROR", res.body.slice(0, 200));
    return res;
  }
}
