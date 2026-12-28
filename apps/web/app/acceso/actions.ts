"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createAccessRuntime } from "@evolvix/db";
import { accessConfig, checkPassword, issueSession, loginLimiter, safeNext, SESSION_COOKIE, SHARED_OWNER, type SessionUser } from "@/lib/session";

export type LoginState = { error?: string } | undefined;

const limiter = loginLimiter();

async function clientId(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

export async function loginAction(_: LoginState, form: FormData): Promise<LoginState> {
  const cfg = accessConfig(process.env);
  if (!cfg.enabled) return { error: "El acceso no está configurado en el servidor." };
  const id = await clientId();
  const now = Date.now();
  if (limiter.blocked(id, now)) return { error: "Demasiados intentos. Espera 15 minutos." };
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const access = createAccessRuntime();
  // Mejora 10 · a named user (e-mail + own password) or the team's shared password (the owner)
  let user: SessionUser | null = null;
  if (email) {
    const u = await access.authenticate(email, password);
    if (u) user = { id: u.id, name: u.name, role: u.role };
  } else if (await checkPassword(password, process.env)) user = SHARED_OWNER;
  if (!user) {
    limiter.fail(id, now);
    await access.record({ actorName: email ? email.toLowerCase() : "contraseña compartida", role: "—", action: "login", outcome: "DENIED", ip: id === "local" ? null : id });
    await new Promise((r) => setTimeout(r, 400));
    return { error: email ? "Correo o contraseña incorrectos, o usuario desactivado." : "Contraseña incorrecta." };
  }
  limiter.reset(id);
  await access.record({ actorId: user.id, actorName: user.name, role: user.role, action: "login", outcome: "OK", ip: id === "local" ? null : id });
  const { token, maxAge } = await issueSession(process.env, now, user);
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: cfg.secureCookie, maxAge, path: "/" });
  redirect(safeNext(String(form.get("next") ?? "")));
}
