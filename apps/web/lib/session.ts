/**
 * Access protection (F12 · puesta en marcha). One shared password for the CEO's team, a session cookie signed with
 * HMAC-SHA256 (Web Crypto: runs in the middleware and in server actions). The token binds the expiry and a digest of
 * the password, so changing EVOLVIX_ACCESS_PASSWORD or EVOLVIX_SESSION_SECRET ends every session.
 *
 * - LIVE without a password and a secret → the web refuses to serve (it would expose real accounts).
 * - SANDBOX without them → open (local demo data), with a warning in `pnpm ops:preflight`.
 */
type Env = Record<string, string | undefined>;

export const SESSION_COOKIE = "evolvix_session";
export const SESSION_HOURS = 12;
export const MIN_PASSWORD = 12;
export const MIN_SECRET = 32;

export interface AccessConfig { enabled: boolean; required: boolean; misconfigured: boolean; secureCookie: boolean }

export function accessConfig(env: Env): AccessConfig {
  const password = env.EVOLVIX_ACCESS_PASSWORD?.trim() ?? "";
  const secret = env.EVOLVIX_SESSION_SECRET?.trim() ?? "";
  const enabled = password.length >= MIN_PASSWORD && secret.length >= MIN_SECRET;
  const required = env.EVOLVIX_MODE === "LIVE";
  return {
    enabled, required,
    // something set but too short: never silently open
    misconfigured: !enabled && (password.length > 0 || secret.length > 0),
    secureCookie: /^https:\/\//i.test((env.EVOLVIX_PUBLIC_URL || env.RENDER_EXTERNAL_URL)?.trim() ?? ""),
  };
}

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer) => {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

/** Constant-time comparison of two strings of the same alphabet. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function passwordDigest(env: Env): Promise<string> {
  return hmac(env.EVOLVIX_SESSION_SECRET!.trim(), `pw:${env.EVOLVIX_ACCESS_PASSWORD!.trim()}`);
}

/** Does `candidate` match the configured password? Compared as HMACs (fixed length, constant time). */
export async function checkPassword(candidate: string, env: Env): Promise<boolean> {
  if (!accessConfig(env).enabled) return false;
  const secret = env.EVOLVIX_SESSION_SECRET!.trim();
  return same(await hmac(secret, `pw:${candidate.trim()}`), await passwordDigest(env));
}

/** Mejora 10 · who the session belongs to. `id` null = the shared password (the owner). */
export type SessionRole = "OWNER" | "OPERATOR" | "VIEWER";
/** `markets`: countries a named user may open (read from the user table, never from the cookie); absent = all. */
export interface SessionUser { id: string | null; name: string; role: SessionRole; markets?: string[]; areas?: string[] }
export const SHARED_OWNER: SessionUser = { id: null, name: "CEO (contraseña compartida)", role: "OWNER" };

const b64urlText = (t: string) => b64url(enc.encode(t).buffer as ArrayBuffer);
const fromB64url = (t: string) => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

export async function issueSession(env: Env, nowMs: number, user: SessionUser = SHARED_OWNER): Promise<{ token: string; maxAge: number }> {
  const maxAge = SESSION_HOURS * 3600;
  const exp = Math.floor(nowMs / 1000) + maxAge;
  const payload = b64urlText(JSON.stringify({ s: user.id, n: user.name, r: user.role }));
  const sig = await hmac(env.EVOLVIX_SESSION_SECRET!.trim(), `v2.${exp}.${payload}.${await passwordDigest(env)}`);
  return { token: `v2.${exp}.${payload}.${sig}`, maxAge };
}

/** The signed session's user, or null. v1 tokens (before mejora 10) are the shared password: the owner. */
export async function readSession(token: string | undefined, env: Env, nowMs: number): Promise<SessionUser | null> {
  if (!token || !accessConfig(env).enabled) return null;
  const secret = env.EVOLVIX_SESSION_SECRET!.trim();
  const v1 = /^v1\.(\d{9,12})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (v1) {
    const exp = Number(v1[1]);
    if (exp * 1000 <= nowMs) return null;
    return same(v1[2]!, await hmac(secret, `v1.${exp}.${await passwordDigest(env)}`)) ? SHARED_OWNER : null;
  }
  const v2 = /^v2\.(\d{9,12})\.([A-Za-z0-9_-]{1,600})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!v2) return null;
  const exp = Number(v2[1]);
  if (exp * 1000 <= nowMs) return null;
  if (!same(v2[3]!, await hmac(secret, `v2.${exp}.${v2[2]}.${await passwordDigest(env)}`))) return null;
  try {
    const p = JSON.parse(fromB64url(v2[2]!)) as { s: string | null; n: string; r: SessionRole };
    if (!["OWNER", "OPERATOR", "VIEWER"].includes(p.r) || typeof p.n !== "string") return null;
    return { id: p.s ?? null, name: p.n, role: p.r };
  } catch { return null; }
}

export async function verifySession(token: string | undefined, env: Env, nowMs: number): Promise<boolean> {
  return (await readSession(token, env, nowMs)) !== null;
}

/** Where to go after signing in: only a local path (no open redirect). */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\") || next.startsWith("/acceso")) return "/jarvis";
  return next;
}

/** Failed sign-ins per client within the window (in memory, per process): enough to stop guessing from one place. */
export const LOGIN_LIMIT = { attempts: 5, windowMs: 15 * 60_000 };
export function loginLimiter(limit = LOGIN_LIMIT) {
  const failures = new Map<string, number[]>();
  const recent = (id: string, now: number) => (failures.get(id) ?? []).filter((t) => now - t < limit.windowMs);
  return {
    blocked(id: string, now: number) { return recent(id, now).length >= limit.attempts; },
    fail(id: string, now: number) { failures.set(id, [...recent(id, now), now]); },
    reset(id: string) { failures.delete(id); },
  };
}
