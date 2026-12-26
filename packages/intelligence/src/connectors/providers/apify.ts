import { HttpError, parseJson, query, type Transport } from "@evolvix/marketplaces";

export const APIFY_API = "https://api.apify.com";

/**
 * Apify: runs an actor synchronously and returns its dataset items
 * (`POST /v2/acts/{actor}/run-sync-get-dataset-items`, token as Bearer). The actor and its input
 * shape are configuration (each scraper names its inputs differently): `{{query}}`, `{{country}}`
 * and `{{maxItems}}` placeholders in the template are filled per call.
 */
export class ApifyClient {
  constructor(private readonly token: string, private readonly transport: Transport, private readonly base = APIFY_API) {}

  async run(actor: string, input: Record<string, unknown>): Promise<Record<string, unknown>[]> {
    const id = actor.replace("/", "~");
    const res = await this.transport({
      method: "POST",
      url: `${this.base}/v2/acts/${encodeURIComponent(id).replace("%7E", "~")}/run-sync-get-dataset-items${query({ format: "json", clean: "true" })}`,
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(input),
    });
    if (res.status >= 400) {
      let code = "HTTP_ERROR";
      let message = res.body.slice(0, 200);
      try { const e = (JSON.parse(res.body) as { error?: { type?: string; message?: string } }).error; if (e) { code = e.type ?? code; message = e.message ?? message; } } catch { /* raw */ }
      throw new HttpError("Apify", res.status, code, message);
    }
    const items = parseJson<unknown>("Apify", res);
    if (!Array.isArray(items)) throw new HttpError("Apify", res.status, "UNEXPECTED", "la respuesta no es una lista de items");
    return items as Record<string, unknown>[];
  }
}

/** Fill `{{query}}`/`{{country}}`/`{{maxItems}}` in an input template (JSON string from env) or use the default shape. */
export function apifyInput(template: string | undefined, vars: { query: string; country: string; maxItems: number }): Record<string, unknown> {
  if (!template) return { keyword: vars.query, country: vars.country, maxItems: vars.maxItems };
  const filled = template
    .replaceAll("{{query}}", vars.query.replace(/"/g, '\\"'))
    .replaceAll("{{country}}", vars.country)
    .replaceAll('"{{maxItems}}"', String(vars.maxItems))
    .replaceAll("{{maxItems}}", String(vars.maxItems));
  return JSON.parse(filled) as Record<string, unknown>;
}
