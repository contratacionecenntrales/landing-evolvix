/**
 * Mejora 10 · what each role may do (pure; used by the middleware and the server-action guard).
 *  - OWNER: everything, including money (approve a product), the Gatekeeper policy, the delegation switch and users.
 *  - OPERATOR: runs the system (uploads, evaluations, jobs, missions, results), never money, policy or users.
 *  - VIEWER: reads only.
 */
import type { SessionRole } from "./session";

export const ROLE_RANK: Record<SessionRole, number> = { VIEWER: 0, OPERATOR: 1, OWNER: 2 };
export const ROLE_NAME: Record<SessionRole, string> = { OWNER: "Propietario", OPERATOR: "Operador", VIEWER: "Lector" };
export const allows = (role: SessionRole, min: SessionRole) => ROLE_RANK[role] >= ROLE_RANK[min];

/** Rooms only the owner sees. */
export const OWNER_PATHS = ["/usuarios", "/auditoria", "/claves"];

/**
 * Middleware decision for a signed-in request. A server action is a POST with the `Next-Action` header; an API write
 * is any non-GET to /api/. Sign-out is always allowed.
 */
export function requestAllowed(r: { path: string; method: string; isAction: boolean; role: SessionRole }): { ok: true } | { ok: false; reason: string } {
  if (OWNER_PATHS.some((p) => r.path === p || r.path.startsWith(`${p}/`)) && !allows(r.role, "OWNER")) return { ok: false, reason: "Solo el propietario puede abrir esta sala." };
  const write = r.isAction || (r.path.startsWith("/api/") && r.method !== "GET" && r.method !== "HEAD");
  if (write && r.role === "VIEWER" && r.path !== "/acceso") return { ok: false, reason: "Tu rol es de lectura: no puede cambiar nada." };
  return { ok: true };
}
