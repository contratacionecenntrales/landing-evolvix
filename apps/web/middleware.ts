import { NextResponse, type NextRequest } from "next/server";
import { requestAllowed } from "./lib/roles";
import { accessConfig, readSession, SESSION_COOKIE } from "./lib/session";

/**
 * Access protection (F12). Every page, server action and API route goes through here, except the sign-in page and
 * static assets. LIVE without a password refuses to serve; SANDBOX without one stays open (local demo data).
 */
export async function middleware(req: NextRequest) {
  const cfg = accessConfig(process.env);
  const path = req.nextUrl.pathname;
  const isApi = path.startsWith("/api/");
  // Mejora 9: public liveness for an external uptime monitor (status words only, no data)
  if (path === "/api/health") return NextResponse.next();
  // Agente de Contacto con Proveedores: supplier replies come in with their own bearer token (checked by the route)
  if (path === "/api/proveedores/respuesta" && req.method === "POST") return NextResponse.next();
  if (!cfg.enabled) {
    if (!cfg.required && !cfg.misconfigured) return NextResponse.next();
    const why = cfg.misconfigured
      ? "EVOLVIX_ACCESS_PASSWORD (≥ 12 caracteres) o EVOLVIX_SESSION_SECRET (≥ 32) son demasiado cortas."
      : "En modo LIVE la web no se sirve sin contraseña: define EVOLVIX_ACCESS_PASSWORD (≥ 12 caracteres) y EVOLVIX_SESSION_SECRET (≥ 32).";
    if (isApi) return NextResponse.json({ error: `Acceso sin configurar. ${why}` }, { status: 503 });
    return new NextResponse(
      `<!doctype html><html lang="es"><meta charset="utf-8"><title>Acceso sin configurar · Evolvix</title><body style="font-family:system-ui;max-width:40rem;margin:4rem auto;padding:0 1rem;line-height:1.5"><h1 style="font-size:1.25rem">Acceso sin configurar</h1><p>${why}</p><p>Después reinicia la web. <code>pnpm ops:preflight</code> comprueba el servidor.</p></body></html>`,
      { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }
  if (path === "/acceso") return NextResponse.next();
  const user = await readSession(req.cookies.get(SESSION_COOKIE)?.value, process.env, Date.now());
  if (user) {
    // Mejora 10 · roles: readers never write; owner-only rooms (users, audit trail)
    const verdict = requestAllowed({ path, method: req.method, isAction: req.method === "POST" && req.headers.has("next-action"), role: user.role });
    if (verdict.ok) {
      // Permisos por área: the layout reads the path (areas live in the user table, checked in Node, not here)
      const headers = new Headers(req.headers);
      headers.set("x-evx-path", path);
      return NextResponse.next({ request: { headers } });
    }
    if (isApi || req.method !== "GET") return NextResponse.json({ error: verdict.reason }, { status: 403 });
    return new NextResponse(`<!doctype html><html lang="es"><meta charset="utf-8"><title>Sin permiso · Evolvix</title><body style="font-family:system-ui;max-width:40rem;margin:4rem auto;padding:0 1rem;line-height:1.5"><h1 style="font-size:1.25rem">Sin permiso</h1><p>${verdict.reason}</p><p><a href="/jarvis">Volver</a></p></body></html>`, { status: 403, headers: { "content-type": "text/html; charset=utf-8" } });
  }
  if (isApi) return NextResponse.json({ error: "Sesión caducada o sin iniciar." }, { status: 401 });
  const to = new URL("/acceso", req.url);
  to.searchParams.set("next", path + req.nextUrl.search);
  return NextResponse.redirect(to, 303);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sandbox/).*)"],
};
