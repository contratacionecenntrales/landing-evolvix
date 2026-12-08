"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { accessConfig, checkPassword, issueSession, loginLimiter, safeNext, SESSION_COOKIE } from "@/lib/session";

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
  const ok = await checkPassword(String(form.get("password") ?? ""), process.env);
  if (!ok) {
    limiter.fail(id, now);
    await new Promise((r) => setTimeout(r, 400));
    return { error: "Contraseña incorrecta." };
  }
  limiter.reset(id);
  const { token, maxAge } = await issueSession(process.env, now);
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: cfg.secureCookie, maxAge, path: "/" });
  redirect(safeNext(String(form.get("next") ?? "")));
}

export async function logoutAction(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/acceso");
}
