/**
 * Mejora 10 · users with roles and the audit trail.
 *
 * - Roles: OWNER (money, policy, delegation, users), OPERATOR (runs the system: uploads, jobs, missions, results),
 *   VIEWER (reads only). The shared password still signs in as the owner (bootstrap and small teams).
 * - Passwords: scrypt (N 2^15, r 8, p 1) with a 16-byte salt, compared in constant time; never stored or logged.
 * - Audit: every server action, sign-in and denial, with a summary of its arguments where secrets and long texts are
 *   cut. The trail is append-only from the app.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import type { Prisma, PrismaClient, UserRole } from "@prisma/client";
import { getPrisma } from "./client.js";
import { normalizeMarkets } from "@evolvix/ops";

export const ROLES = ["OWNER", "OPERATOR", "VIEWER"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = { OWNER: "Propietario", OPERATOR: "Operador", VIEWER: "Lector" };
export const MIN_USER_PASSWORD = 12;
/** Permisos por área: the groups of the menu (apps/web/lib/nav.ts keeps the same labels, a test checks it). */
export const USER_AREAS = ["Mando", "Proyecto", "Inteligencia", "Operación", "Sistema"] as const;
export type UserArea = (typeof USER_AREAS)[number];
/** Known areas in menu order, without repeats; empty = every area. */
export function normalizeAreas(areas: readonly string[] | null | undefined): UserArea[] {
  const set = new Set((areas ?? []).map((a) => a.trim()));
  return USER_AREAS.filter((a) => set.has(a));
}

const SCRYPT = { N: 1 << 15, r: 8, p: 1, keylen: 32 };
const b64 = (b: Buffer) => b.toString("base64url");

function scrypt(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => scryptCb(password, salt, keylen, { ...opts, maxmem: 128 * opts.N! * opts.r! * 2 }, (e, k) => (e ? reject(e) : resolve(k))));
}

export async function hashPassword(password: string, salt: Buffer = randomBytes(16)): Promise<string> {
  const key = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${b64(salt)}$${b64(key)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/.exec(stored);
  if (!m) return false;
  const expected = Buffer.from(m[5]!, "base64url");
  const key = await scrypt(password, Buffer.from(m[4]!, "base64url"), expected.length, { N: Number(m[1]), r: Number(m[2]), p: Number(m[3]) });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

const SECRET_KEY = /pass|secret|token|key|cookie|authorization/i;
const MAX_TEXT = 80;
const MAX_FIELDS = 20;

/** A compact, secret-free summary of a server action's arguments (FormData fields, ids, short values). */
export function summarizeArgs(args: readonly unknown[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const put = (k: string, v: unknown) => {
    if (Object.keys(out).length >= MAX_FIELDS) return;
    if (SECRET_KEY.test(k)) { out[k] = "[oculto]"; return; }
    out[k] = cut(v);
  };
  args.forEach((a, i) => {
    if (a === undefined || a === null) return;
    if (typeof FormData !== "undefined" && a instanceof FormData) {
      for (const [k, v] of a.entries()) {
        if (k.startsWith("$ACTION")) continue;
        put(k, typeof v === "string" ? v : `[archivo ${(v as File).name ?? ""} · ${(v as File).size ?? 0} B]`);
      }
    } else if (typeof a === "string" || typeof a === "number" || typeof a === "boolean") put(`arg${i}`, a);
    else if (typeof a === "object" && !Array.isArray(a) && Object.keys(a as object).length <= MAX_FIELDS) {
      // useActionState's previous state is not an input: skip objects that look like it
      const o = a as Record<string, unknown>;
      if ("ok" in o || "error" in o || "message" in o) return;
      for (const [k, v] of Object.entries(o)) put(k, v);
    }
  });
  return out;
}

function cut(v: unknown): unknown {
  if (typeof v === "string") return v.length > MAX_TEXT ? `${v.slice(0, MAX_TEXT)}… (${v.length} caracteres)` : v;
  if (typeof v === "number" || typeof v === "boolean" || v === null) return v;
  return `[${typeof v}]`;
}

export interface AuditInput {
  actorId?: string | null;
  actorName: string;
  role: string;
  action: string;
  outcome: "OK" | "DENIED" | "FAILED";
  path?: string | null;
  detail?: Record<string, unknown>;
  ip?: string | null;
}

export function createAccessRuntime(opts: { db?: PrismaClient; clock?: () => Date } = {}) {
  const db = opts.db ?? getPrisma();
  const clock = opts.clock ?? (() => new Date());
  const normEmail = (e: string) => e.trim().toLowerCase();
  const select = { id: true, email: true, name: true, role: true, active: true, markets: true, areas: true, lastLoginAt: true, createdAt: true, createdBy: true } as const;

  async function createUser(input: { email: string; name: string; role: Role; password: string; markets?: string[]; areas?: string[] }, by: string) {
    const email = normEmail(input.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Correo no válido.");
    if (!input.name.trim()) throw new Error("Falta el nombre.");
    if (!ROLES.includes(input.role)) throw new Error("Rol no válido.");
    if (input.password.length < MIN_USER_PASSWORD) throw new Error(`La contraseña necesita al menos ${MIN_USER_PASSWORD} caracteres.`);
    if (await db.user.findUnique({ where: { email } })) throw new Error("Ya existe un usuario con ese correo.");
    return db.user.create({ data: { email, name: input.name.trim().slice(0, 80), role: input.role as UserRole, markets: normalizeMarkets(input.markets), areas: normalizeAreas(input.areas), passwordHash: await hashPassword(input.password), createdBy: by }, select });
  }

  /** The user for these credentials, or null (unknown, inactive or wrong password: the same answer). */
  async function authenticate(email: string, password: string) {
    const u = await db.user.findUnique({ where: { email: normEmail(email) } });
    const ok = u ? await verifyPassword(password, u.passwordHash) : await verifyPassword(password, DUMMY_HASH);
    if (!u || !ok || !u.active) return null;
    await db.user.update({ where: { id: u.id }, data: { lastLoginAt: clock() } });
    return { id: u.id, email: u.email, name: u.name, role: u.role as Role };
  }

  /** Current role of an active user (a session is re-checked on each action: deactivating cuts access at once). */
  async function current(id: string) {
    const u = await db.user.findUnique({ where: { id }, select: { id: true, name: true, role: true, active: true, markets: true, areas: true } });
    return u && u.active ? { id: u.id, name: u.name, role: u.role as Role, markets: normalizeMarkets(u.markets), areas: normalizeAreas(u.areas) } : null;
  }

  async function update(id: string, change: { role?: Role; active?: boolean; password?: string; markets?: string[]; areas?: string[] }) {
    const data: Prisma.UserUpdateInput = {};
    if (change.markets !== undefined) data.markets = normalizeMarkets(change.markets);
    if (change.areas !== undefined) data.areas = normalizeAreas(change.areas);
    if (change.role) { if (!ROLES.includes(change.role)) throw new Error("Rol no válido."); data.role = change.role as UserRole; }
    if (change.active !== undefined) data.active = change.active;
    if (change.password !== undefined) {
      if (change.password.length < MIN_USER_PASSWORD) throw new Error(`La contraseña necesita al menos ${MIN_USER_PASSWORD} caracteres.`);
      data.passwordHash = await hashPassword(change.password);
    }
    return db.user.update({ where: { id }, data, select });
  }

  /**
   * First owner from the server (deploy/hostalia/usuario.sh or EVOLVIX_OWNER_* at seed time): creates the account, or with
   * `reset` sets a new password on an existing one. The password never leaves the server and is stored only as a scrypt hash.
   */
  async function ensureUser(input: { email: string; name: string; role: Role; password: string }, reset: boolean, by: string) {
    const email = normEmail(input.email);
    const found = await db.user.findUnique({ where: { email } });
    if (!found) return { created: true, user: await createUser({ ...input, email }, by) };
    if (!reset) return { created: false, user: found };
    return { created: false, user: await update(found.id, { password: input.password, role: input.role, active: true }) };
  }

  const list = () => db.user.findMany({ orderBy: [{ active: "desc" }, { createdAt: "asc" }, { id: "asc" }], select });
  const count = () => db.user.count({ where: { active: true } });

  async function record(e: AuditInput) {
    return db.auditEvent.create({
      data: {
        at: clock(), actorId: e.actorId ?? null, actorName: e.actorName.slice(0, 120), role: e.role, action: e.action.slice(0, 120), outcome: e.outcome,
        path: e.path?.slice(0, 300) ?? null, detail: (e.detail ?? {}) as Prisma.InputJsonValue, ip: e.ip?.slice(0, 64) ?? null,
      },
      select: { id: true },
    });
  }

  async function trail(filter: { actor?: string; action?: string; outcome?: string; limit?: number } = {}) {
    return db.auditEvent.findMany({
      where: {
        ...(filter.actor ? { actorName: { contains: filter.actor, mode: "insensitive" as const } } : {}),
        ...(filter.action ? { action: { contains: filter.action, mode: "insensitive" as const } } : {}),
        ...(filter.outcome ? { outcome: filter.outcome } : {}),
      },
      orderBy: [{ at: "desc" }, { id: "desc" }], take: Math.min(filter.limit ?? 200, 1000),
    });
  }

  return { ensureUser, createUser, authenticate, current, update, list, count, record, trail };
}
export type AccessRuntime = ReturnType<typeof createAccessRuntime>;

/** Verified against when the e-mail is unknown, so both cases take the same time. */
const DUMMY_HASH = "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
