import "server-only";
/**
 * Mejora 10 · every server action starts here: who is acting (signed session, re-checked against the user table so a
 * deactivated user loses access at once), whether the role allows the action, and an audit event either way.
 */
import { cookies, headers } from "next/headers";
import { createAccessRuntime, summarizeArgs } from "@evolvix/db";
import { allows, ROLE_NAME } from "./roles";
import { areaAllowed, areaOf } from "./nav";
import { accessConfig, readSession, SESSION_COOKIE, type SessionRole, type SessionUser } from "./session";

/** Access without a password (SANDBOX, local demo): everything is allowed and recorded under this name. */
export const OPEN_ACCESS: SessionUser = { id: null, name: "Acceso abierto (sin contraseña)", role: "OWNER" };

export async function sessionUser(): Promise<SessionUser | null> {
  if (!accessConfig(process.env).enabled) return OPEN_ACCESS;
  const s = await readSession((await cookies()).get(SESSION_COOKIE)?.value, process.env, Date.now());
  if (!s || !s.id) return s;
  // a named user: current role and still active?
  const u = await createAccessRuntime().current(s.id);
  return u ? { id: u.id, name: u.name, role: u.role, markets: u.markets, areas: u.areas } : null;
}

async function requestMeta() {
  const h = await headers();
  const ref = h.get("referer");
  let path: string | null = null;
  try { path = ref ? new URL(ref).pathname : null; } catch { path = null; }
  return { ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null, path };
}

export class ForbiddenError extends Error {}

/** Checks the role and records the action (OK or DENIED). Returns the acting user. */
export async function guard(action: string, min: SessionRole, args: ArrayLike<unknown>): Promise<SessionUser> {
  const user = await sessionUser();
  const meta = await requestMeta();
  const access = createAccessRuntime();
  const detail = summarizeArgs(Array.from(args));
  if (!user) {
    await access.record({ actorName: "Sesión no válida", role: "—", action, outcome: "DENIED", detail, ...meta });
    throw new ForbiddenError("Tu sesión ha caducado o el usuario está desactivado: vuelve a entrar.");
  }
  if (!allows(user.role, min)) {
    await access.record({ actorId: user.id, actorName: user.name, role: user.role, action, outcome: "DENIED", detail, ...meta });
    throw new ForbiddenError(`Tu rol (${ROLE_NAME[user.role]}) no permite esta acción: necesita ${ROLE_NAME[min]}.`);
  }
  if (meta.path && !areaAllowed(meta.path, user.role, user.areas)) {
    await access.record({ actorId: user.id, actorName: user.name, role: user.role, action, outcome: "DENIED", detail, ...meta });
    throw new ForbiddenError(`No tienes permiso para el área «${areaOf(meta.path)}».`);
  }
  await access.record({ actorId: user.id, actorName: user.name, role: user.role, action, outcome: "OK", detail, ...meta });
  return user;
}
