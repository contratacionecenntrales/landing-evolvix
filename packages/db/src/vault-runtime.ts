/**
 * Panel de claves (2026-12-21) — the encrypted store of the variables the owner sets from the app.
 *
 * - AES-256-GCM, a fresh 12-byte IV per value, key = scrypt(EVOLVIX_VAULT_KEY, fixed salt). Without EVOLVIX_VAULT_KEY the
 *   session secret is used (changing it would make the stored keys unreadable: the installer writes a dedicated key).
 *   In SANDBOX without either, a development key is used and the room says so; in LIVE nothing is saved without a key.
 * - `apply()` puts the panel's values on top of the environment the process started with (`process.env` by default),
 *   so every runtime that reads its variables at call time picks them up; removing a value brings the server's back.
 *   The web (instrumentation.ts) and the worker call it every 30 s, and the panel right after a change.
 * - No value ever leaves this module: `list()` returns names, dates and who changed them; non-secret settings (a model
 *   name, an actor id) may be shown, secrets never.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { credentialCatalog, credentialProblem, overlayCredentials, type CredentialSource } from "@evolvix/ops";
import { getPrisma } from "./client.js";

type Env = Record<string, string | undefined>;
const SALT = "evolvix-vault-v1";
const DEV_KEY = "evolvix-development-vault-key-not-for-real-keys";

export type VaultKeySource = "EVOLVIX_VAULT_KEY" | "EVOLVIX_SESSION_SECRET" | "DESARROLLO";

export class VaultKeyMissingError extends Error {
  constructor() { super("Falta EVOLVIX_VAULT_KEY (≥ 32 caracteres) en el servidor: sin ella no se guardan claves en modo LIVE."); this.name = "VaultKeyMissingError"; }
}

const derived = new Map<string, Buffer>();
function deriveKey(master: string): Buffer {
  let k = derived.get(master);
  if (!k) { k = scryptSync(master, SALT, 32); derived.set(master, k); }
  return k;
}

/** The master key in force and where it comes from (null = none usable). */
export function vaultKey(env: Env): { key: Buffer; source: VaultKeySource; keyId: string } | null {
  const own = env.EVOLVIX_VAULT_KEY?.trim();
  const session = env.EVOLVIX_SESSION_SECRET?.trim();
  const pick: [string, VaultKeySource] | null = own && own.length >= 32 ? [own, "EVOLVIX_VAULT_KEY"]
    : session && session.length >= 32 ? [session, "EVOLVIX_SESSION_SECRET"]
    : env.EVOLVIX_MODE !== "LIVE" ? [DEV_KEY, "DESARROLLO"] : null;
  if (!pick) return null;
  const key = deriveKey(pick[0]);
  return { key, source: pick[1], keyId: createHash("sha256").update(key).digest("hex").slice(0, 16) };
}

export function encryptValue(key: Buffer, value: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([c.update(value, "utf8"), c.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64") };
}

export function decryptValue(key: Buffer, row: { ciphertext: string; iv: string; tag: string }): string {
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(row.iv, "base64"));
  d.setAuthTag(Buffer.from(row.tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(row.ciphertext, "base64")), d.final()]).toString("utf8");
}

/** The environment as each process started, before any overlay (so removing a panel value restores the server's). */
const baselines = new WeakMap<Env, Env>();
/** Last apply per environment object (for the crew's status). */
const applied = new WeakMap<Env, { at: Date; names: string[]; unreadable: string[] }>();

export function createVaultRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  if (!baselines.has(env)) baselines.set(env, { ...env });
  const baseline = () => baselines.get(env)!;

  function status() {
    const k = vaultKey(baseline());
    return { usable: Boolean(k), keySource: k?.source ?? null, development: k?.source === "DESARROLLO", lastApply: applied.get(env) ?? null };
  }

  /** Decrypts every row (never returned to a caller outside this module). */
  async function readAll() {
    const rows = await db.credential.findMany({ orderBy: { name: "asc" } });
    const k = vaultKey(baseline());
    const values: Record<string, string> = {};
    const unreadable: string[] = [];
    for (const r of rows) {
      try {
        if (!k || r.keyId !== k.keyId) throw new Error("otra clave maestra");
        values[r.name] = decryptValue(k.key, r);
      } catch { unreadable.push(r.name); }
    }
    return { rows, values, unreadable };
  }

  /** The panel's values on top of the server's environment, in place. */
  async function apply() {
    const { values, unreadable } = await readAll();
    const { env: merged } = overlayCredentials(baseline(), values);
    for (const f of credentialCatalog()) {
      const v = merged[f.name];
      if (v === undefined) delete env[f.name];
      else env[f.name] = v;
    }
    const state = { at: clock(), names: Object.keys(values), unreadable };
    applied.set(env, state);
    return state;
  }

  let lastEnsure = 0;
  /** apply(), at most once every `everyMs` in this process (cheap: one query). */
  async function ensure(everyMs = 30_000) {
    const t = Date.now();
    if (t - lastEnsure < everyMs) return applied.get(env) ?? null;
    lastEnsure = t;
    return apply().catch(() => null);
  }

  async function set(name: string, value: string, by: string) {
    const problem = credentialProblem(name, value);
    if (problem) throw new Error(problem);
    const k = vaultKey(baseline());
    if (!k) throw new VaultKeyMissingError();
    const field = credentialCatalog().find((f) => f.name === name)!;
    const enc = encryptValue(k.key, value.trim());
    await db.credential.upsert({
      where: { name },
      create: { name, ...enc, keyId: k.keyId, secret: field.secret, updatedBy: by },
      update: { ...enc, keyId: k.keyId, secret: field.secret, updatedBy: by },
    });
    await apply();
  }

  async function remove(name: string) {
    await db.credential.deleteMany({ where: { name } });
    await apply();
  }

  /** Names, sources and dates; a non-secret value is shown, a secret never. */
  async function list() {
    const { rows, values, unreadable } = await readAll();
    const { sources } = overlayCredentials(baseline(), values);
    const byName = new Map(rows.map((r) => [r.name, r]));
    return credentialCatalog().map((f) => {
      const row = byName.get(f.name);
      const source: CredentialSource = sources[f.name] ?? "NINGUNA";
      const shown = source === "PANEL" ? values[f.name] : source === "SERVIDOR" ? baseline()[f.name] : undefined;
      return {
        ...f, source, overridesServer: source === "PANEL" && Boolean(baseline()[f.name]?.trim()),
        unreadable: unreadable.includes(f.name),
        updatedAt: row?.updatedAt ?? null, updatedBy: row?.updatedBy ?? null,
        preview: !f.secret && shown ? shown.slice(0, 80) : null,
      };
    });
  }

  /** The value in force for one variable (panel first, then the server): only for the owner's «ver» button, audited by the caller. */
  async function reveal(name: string): Promise<{ value: string | null; source: CredentialSource }> {
    if (!credentialCatalog().some((f) => f.name === name)) throw new Error("Variable desconocida.");
    const { values } = await readAll();
    if (values[name] !== undefined) return { value: values[name]!, source: "PANEL" };
    const v = baseline()[name]?.trim();
    return v ? { value: v, source: "SERVIDOR" } : { value: null, source: "NINGUNA" };
  }

  /** Last change in the panel per variable (for the maintenance crew). */
  async function changes() {
    const rows = await db.credential.findMany({ select: { name: true, updatedAt: true } });
    return Object.fromEntries(rows.map((r) => [r.name, r.updatedAt])) as Record<string, Date>;
  }

  return { db, status, apply, ensure, set, remove, list, changes, reveal };
}
export type VaultRuntime = ReturnType<typeof createVaultRuntime>;
