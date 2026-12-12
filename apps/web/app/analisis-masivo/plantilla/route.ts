import { sandboxBatch } from "@/lib/portfolio";

/** Downloadable template: the SANDBOX batch (one row per candidate × marketplace, lists separated by |). */
export async function GET() {
  return new Response(await sandboxBatch(), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="plantilla-analisis-masivo.csv"' },
  });
}
