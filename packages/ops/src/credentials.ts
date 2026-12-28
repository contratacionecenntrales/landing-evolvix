/**
 * Panel de claves (2026-12-21) — which variables the owner may set from the app, and how the panel's values meet the
 * server's environment. Pure: no crypto and no I/O here (the encrypted store lives in @evolvix/db).
 *
 * Rules:
 * - only the variables the connectors read (every `ConnectionDef`) plus a short list of settings are editable;
 * - the database, Redis, the mode, the access password and the session and vault keys are never editable from the app
 *   (a mistake there would lock the owner out or point the system at another database);
 * - a value set in the panel replaces the server's for the same name; deleting it brings the server's back.
 */
import { CONNECTIONS, type ConnectionDef, type ConnectionKey } from "./connections.js";

export const CREDENTIALS_POLICY = {
  version: "evolvix-credentials-2026.12",
  /** Never editable from the app. */
  reserved: [
    "DATABASE_URL", "DIRECT_URL", "REDIS_URL", "EVOLVIX_MODE", "EVOLVIX_ACCESS_PASSWORD", "EVOLVIX_SESSION_SECRET", "EVOLVIX_VAULT_KEY",
    "NODE_ENV", "NODE_OPTIONS", "PATH", "HOME", "PORT", "HOSTNAME",
  ],
  /** Names whose value is a secret (never shown back, not even partly). */
  secretPattern: /KEY|SECRET|TOKEN|PASSWORD|WEBHOOK|CIPHER|CLIENT_ID/,
  maxLength: 4096,
  /** Settings that are not a connection's but are read at run time. */
  extra: [
    { name: "EVOLVIX_LLM_PROVIDER", group: "Ajustes de la IA", hint: "openai (por defecto) o anthropic" },
    { name: "EVOLVIX_PUBLIC_URL", group: "Ajustes generales", hint: "https://tu-dominio (enlaces de los avisos)" },
    { name: "EVOLVIX_OUTREACH_WEBHOOK_URL", group: "Contacto con proveedores", hint: "canal de salida de los mensajes a fábricas" },
    { name: "EVOLVIX_OUTREACH_INBOUND_TOKEN", group: "Contacto con proveedores", hint: "≥ 24 caracteres: firma de las respuestas que entran" },
    { name: "EVOLVIX_READINESS_ASIN", group: "Comprobación de arranque", hint: "ASIN de muestra" },
    { name: "EVOLVIX_READINESS_KEYWORD", group: "Comprobación de arranque", hint: "palabra clave de muestra" },
    { name: "APIFY_AMAZON_REVIEWS_INPUT", group: "Apify (scrapers del enjambre)", hint: "plantilla JSON con {{asin}}" },
    { name: "EVOLVIX_DAILY_CAP_LLM_TOKENS", group: "Topes de gasto", hint: "tokens de IA al día (por defecto 2.000.000)" },
    { name: "EVOLVIX_DAILY_CAP_SCRAPER_ITEMS", group: "Topes de gasto", hint: "resultados de scrapers al día (por defecto 3000)" },
    { name: "EVOLVIX_LLM_EUR_PER_MTOK_IN", group: "Topes de gasto", hint: "€ por millón de tokens de entrada" },
    { name: "EVOLVIX_LLM_EUR_PER_MTOK_OUT", group: "Topes de gasto", hint: "€ por millón de tokens de salida" },
    { name: "EVOLVIX_SCRAPER_EUR_PER_1000_ITEMS", group: "Topes de gasto", hint: "€ por 1000 resultados" },
    { name: "EVOLVIX_DAILY_CAP_EUR", group: "Topes de gasto", hint: "€ al día en total (con los tres precios)" },
  ],
} as const;

export interface CredentialField {
  name: string;
  /** The connection's name, or a settings group. */
  group: string;
  connection: ConnectionKey | null;
  secret: boolean;
  /** Needed for the connection to work (some of a group of alternatives may be enough). */
  required: boolean;
  hint: string | null;
}

export type CredentialSource = "PANEL" | "SERVIDOR" | "NINGUNA";

const isSecret = (name: string) => CREDENTIALS_POLICY.secretPattern.test(name);

/** Every editable variable, grouped by its connection in the connections' order, then the settings. */
export function credentialCatalog(defs: readonly ConnectionDef[] = CONNECTIONS): CredentialField[] {
  const out: CredentialField[] = [];
  const seen = new Set<string>();
  const push = (f: CredentialField) => {
    if (seen.has(f.name) || (CREDENTIALS_POLICY.reserved as readonly string[]).includes(f.name)) return;
    seen.add(f.name);
    out.push(f);
  };
  for (const d of [...defs].sort((a, b) => a.priority - b.priority)) {
    for (const r of d.requires) for (const v of r.anyOf) push({ name: v, group: d.name, connection: d.key, secret: isSecret(v), required: true, hint: r.anyOf.length > 1 ? `una de: ${r.anyOf.join(", ")}` : null });
    for (const v of d.atLeastOne?.vars ?? []) push({ name: v, group: d.name, connection: d.key, secret: isSecret(v), required: false, hint: d.atLeastOne!.label });
    for (const v of d.optional ?? []) push({ name: v, group: d.name, connection: d.key, secret: isSecret(v), required: false, hint: null });
  }
  for (const e of CREDENTIALS_POLICY.extra) {
    const conn = defs.find((d) => d.name === e.group);
    push({ name: e.name, group: e.group, connection: conn?.key ?? null, secret: isSecret(e.name), required: false, hint: e.hint });
  }
  return out;
}

export function isEditableCredential(name: string, defs: readonly ConnectionDef[] = CONNECTIONS): boolean {
  return credentialCatalog(defs).some((f) => f.name === name);
}

/** Why a value cannot be saved (null = valid). The value is never echoed in the message. */
export function credentialProblem(name: string, value: string, defs: readonly ConnectionDef[] = CONNECTIONS): string | null {
  if (!isEditableCredential(name, defs)) return `${name} no se puede cambiar desde la app.`;
  const v = value.trim();
  if (!v) return "El valor está vacío: para quitarla usa «Quitar».";
  if (v.length > CREDENTIALS_POLICY.maxLength) return `Demasiado largo (máx. ${CREDENTIALS_POLICY.maxLength} caracteres).`;
  if (/[\r\n\0]/.test(v)) return "Una clave no puede tener saltos de línea.";
  if (/_URL$/.test(name) && !/^https:\/\//.test(v)) return "Tiene que ser una dirección https://.";
  if (name === "EVOLVIX_OUTREACH_INBOUND_TOKEN" && v.length < 24) return "Mínimo 24 caracteres.";
  if (name === "EVOLVIX_LLM_PROVIDER" && !["openai", "anthropic"].includes(v)) return "openai o anthropic.";
  if (/^EVOLVIX_(DAILY_CAP|LLM_EUR|SCRAPER_EUR)/.test(name) && !(Number(v) >= 0)) return "Tiene que ser un número ≥ 0.";
  return null;
}

/**
 * The environment with the panel's values on top. `server` is the environment as the process started (before any
 * overlay), so removing a panel value brings the server's back. Returns where each catalog variable comes from.
 */
export function overlayCredentials(server: Record<string, string | undefined>, panel: Record<string, string>, defs: readonly ConnectionDef[] = CONNECTIONS) {
  const env: Record<string, string | undefined> = { ...server };
  const sources: Record<string, CredentialSource> = {};
  for (const f of credentialCatalog(defs)) {
    const p = panel[f.name];
    if (p !== undefined && p.trim()) { env[f.name] = p.trim(); sources[f.name] = "PANEL"; }
    else sources[f.name] = server[f.name]?.trim() ? "SERVIDOR" : "NINGUNA";
  }
  return { env, sources };
}
