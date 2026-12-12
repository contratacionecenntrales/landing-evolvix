import { getRepos } from "@/lib/niche";

export const dynamic = "force-dynamic";

/** Full stored evaluation (input snapshot + result) for audit / agent consumption. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const e = await getRepos().evaluations.get(id);
  if (!e) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ id: e.id, productId: e.productId, triggeredBy: e.triggeredBy, input: e.input, result: e.result });
}
