import { getAdBrain } from "@/lib/adbrain";

export const dynamic = "force-dynamic";

const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** The editor's sheet: one line per ad with its code (the ad name must carry it) and the three pieces. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("ronda");
  if (!id) return new Response("Falta la ronda.", { status: 400 });
  let round;
  try { round = await getAdBrain().get(id); } catch { return new Response("Esa ronda no existe.", { status: 404 }); }
  const p = round.plan;
  const hooks = new Map(p.hooks.map((h) => [h.id, h]));
  const meats = new Map(p.meats.map((m) => [m.id, m]));
  const ctas = new Map(p.ctas.map((c) => [c.id, c]));
  const lines = [["ad_name", "role", "hook", "hook_background", "body", "call_to_action"].join(",")];
  for (const a of p.ads) {
    const h = hooks.get(a.hookId)!;
    lines.push([`${p.product.slice(0, 30)} · ${a.id}`, a.challenger ? "challenger" : p.control?.adId === a.id ? "control" : "test", h.text, h.background ?? "", meats.get(a.meatId)!.text, ctas.get(a.ctaId)!.text].map(cell).join(","));
  }
  return new Response("\uFEFF" + lines.join("\n") + "\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="anuncios-ronda-${p.round}.csv"` },
  });
}
