/**
 * Sign-out (mejora 10). A plain POST route, not a server action: the middleware lets it through for every role
 * (a viewer cannot run server actions), records the logout and clears the session cookie.
 */
import { NextResponse, type NextRequest } from "next/server";
import { createAccessRuntime } from "@evolvix/db";
import { sessionUser } from "@/lib/guard";
import { accessConfig, SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const who = await sessionUser().catch(() => null);
  if (who && accessConfig(process.env).enabled) {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
    await createAccessRuntime().record({ actorId: who.id, actorName: who.name, role: who.role, action: "logout", outcome: "OK", ip }).catch(() => undefined);
  }
  const res = NextResponse.redirect(new URL("/acceso", req.url), 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
