import { createHeartbeatRuntime, getPrisma } from "@evolvix/db";

export const dynamic = "force-dynamic";

/**
 * Mejora 9 · GET /api/health — public, for an external uptime monitor (UptimeRobot, Better Stack…).
 * Only status words: no data, no names, no variables. 200 when the web, the database and (with Redis) the worker
 * are alive; 503 otherwise.
 */
export async function GET() {
  let database = "ok";
  let worker = "unknown";
  try {
    await getPrisma().$queryRaw`SELECT 1`;
    worker = (await createHeartbeatRuntime().health()).status;
  } catch {
    database = "down";
  }
  const ok = database === "ok" && worker !== "DOWN" && worker !== "NEVER";
  return Response.json({ ok, web: "ok", database, worker }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
