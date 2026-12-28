/**
 * Agentes de mantenimiento (2026-12-21) — a crew that keeps the connections working 24/7 without anyone asking:
 * - Agente de Claves: applies the keys of the panel to every process (web and worker) and says which it cannot read;
 * - Agente de Conexiones: checks (read-only) each configured source right after its keys change, again every few
 *   hours, and retries the ones that failed;
 * - Agente de Arranque: once a source answers, asks it for a real sample and compares the format (readiness);
 * - the crew also lists the systems that already watch the platform (worker heartbeat, the improvement auditor and the
 *   sweep of stuck runs) so the CEO sees the whole maintenance team in one place.
 * Pure: the facts are read by the runtime; this only decides what to check now and why. It never changes a key.
 */
import type { ConnectionKey, ConnectionState } from "./connections.js";

export const MAINTENANCE_POLICY = {
  version: "evolvix-maintenance-2026.12",
  /** The worker runs a maintenance round this often (and the Claves room on open, without worker). */
  tickEveryMinutes: 5,
  /** Every process re-reads the panel's keys this often. */
  vaultEverySeconds: 30,
  /** A working source is checked again after this long. */
  probeEveryHours: 6,
  /** A source whose last check failed is retried after this long. */
  retryFailedMinutes: 60,
  /** The real-sample format check is repeated after this long. */
  readinessEveryHours: 24,
  maxProbesPerTick: 4,
  maxReadinessPerTick: 2,
} as const;
export type MaintenancePolicy = { [K in keyof typeof MAINTENANCE_POLICY]: (typeof MAINTENANCE_POLICY)[K] extends number ? number : (typeof MAINTENANCE_POLICY)[K] };

export interface MaintenanceConnectionFact {
  key: ConnectionKey;
  name: string;
  state: ConnectionState;
  /** The source has an automatic read-only check. */
  probe: boolean;
  /** It has a real-data format check (readiness). */
  readiness: boolean;
  /** Last time one of its keys changed in the panel (null = never from the panel). */
  changedAt: string | null;
  lastProbe: { at: string; ok: boolean; detail: string } | null;
  lastReadiness: { at: string; status: string; summary: string } | null;
}

export interface MaintenanceFacts {
  now: string;
  mode: "LIVE" | "SANDBOX";
  connections: MaintenanceConnectionFact[];
  vault: { stored: number; fromPanel: number; unreadable: string[]; keySource: string | null; lastAppliedAt: string | null };
  /** The systems that already watch the platform (read from their own tables). */
  watchers: Array<{ key: string; name: string; lastAt: string | null; ok: boolean; detail: string; everyMinutes: number }>;
}

export type MaintenanceState = "OK" | "CAMBIADA" | "FALLA" | "DIFIERE" | "SIN_COMPROBAR" | "SIN_CONFIGURAR" | "MANUAL" | "SIN_PRUEBA";

export interface MaintenanceConnection {
  key: ConnectionKey;
  name: string;
  state: MaintenanceState;
  detail: string;
  lastCheckAt: string | null;
  /** When the crew will look at it again (null = nothing scheduled: not configured, manual or no check). */
  nextAt: string | null;
}

export interface MaintenanceAction { kind: "PROBE" | "READINESS"; key: ConnectionKey; name: string; reason: string }

export interface CrewMember { key: string; name: string; role: string; status: "OK" | "TRABAJANDO" | "AVISO" | "FALLO"; detail: string; lastAt: string | null; everyMinutes: number }

export interface MaintenancePlan {
  policyVersion: string;
  actions: MaintenanceAction[];
  connections: MaintenanceConnection[];
  crew: CrewMember[];
  notes: string[];
  summary: { ok: number; failing: number; pending: number; unconfigured: number };
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const iso = (t: number) => new Date(t).toISOString();
const time = (s: string | null | undefined) => (s ? new Date(s).getTime() : null);

export function maintenancePlan(f: MaintenanceFacts, policy: MaintenancePolicy = MAINTENANCE_POLICY): MaintenancePlan {
  const now = new Date(f.now).getTime();
  const probes: Array<MaintenanceAction & { rank: number }> = [];
  const samples: Array<MaintenanceAction & { rank: number }> = [];
  const connections: MaintenanceConnection[] = [];

  for (const c of f.connections) {
    const changed = time(c.changedAt);
    const probedAt = time(c.lastProbe?.at);
    const base = { key: c.key, name: c.name, lastCheckAt: c.lastProbe?.at ?? null };
    if (c.state === "MANUAL") { connections.push({ ...base, state: "MANUAL", detail: "Sin API: se sube a mano y se valida fila a fila.", nextAt: null }); continue; }
    if (c.state === "MISSING") { connections.push({ ...base, state: "SIN_CONFIGURAR", detail: "Sin claves: ponlas en el panel.", nextAt: null }); continue; }
    if (c.state === "PARTIAL") { connections.push({ ...base, state: "SIN_CONFIGURAR", detail: "Faltan claves para completarla.", nextAt: null }); continue; }
    if (!c.probe) { connections.push({ ...base, state: "SIN_PRUEBA", detail: "Configurada; no tiene comprobación automática (se verá en su primer uso).", nextAt: null }); continue; }

    // 1 · Agente de Conexiones: right after a change, then every few hours (a failure is retried sooner)
    const stale = changed !== null && (probedAt === null || probedAt < changed);
    const every = c.lastProbe && !c.lastProbe.ok ? policy.retryFailedMinutes * MIN : policy.probeEveryHours * HOUR;
    const dueAt = probedAt === null ? now : probedAt + every;
    if (stale) probes.push({ kind: "PROBE", key: c.key, name: c.name, reason: "Sus claves cambiaron en el panel: se comprueban ya.", rank: 0 });
    else if (probedAt === null) probes.push({ kind: "PROBE", key: c.key, name: c.name, reason: "Nunca se ha comprobado.", rank: 1 });
    else if (now >= dueAt) probes.push({ kind: "PROBE", key: c.key, name: c.name, reason: c.lastProbe!.ok ? `Última comprobación hace más de ${policy.probeEveryHours} h.` : `Falló la última vez: se reintenta cada ${policy.retryFailedMinutes} min.`, rank: c.lastProbe!.ok ? 3 : 2 });

    // 2 · Agente de Arranque: a source that answers is asked for a real sample (after a change, then daily)
    const r = c.lastReadiness;
    const sampledAt = time(r?.at);
    if (c.readiness && c.lastProbe?.ok && !stale) {
      const rStale = changed !== null && (sampledAt === null || sampledAt < changed);
      if (rStale) samples.push({ kind: "READINESS", key: c.key, name: c.name, reason: "Claves nuevas que ya responden: se compara el formato de una muestra real.", rank: 0 });
      else if (sampledAt === null) samples.push({ kind: "READINESS", key: c.key, name: c.name, reason: "Responde, pero aún no se ha comprobado el formato de sus datos.", rank: 1 });
      else if (now - sampledAt >= policy.readinessEveryHours * HOUR) samples.push({ kind: "READINESS", key: c.key, name: c.name, reason: `Comprobación de formato de hace más de ${policy.readinessEveryHours} h.`, rank: 2 });
    }

    let state: MaintenanceState;
    let detail: string;
    if (stale) { state = "CAMBIADA"; detail = "Claves cambiadas: comprobación en curso o en el siguiente turno."; }
    else if (!c.lastProbe) { state = "SIN_COMPROBAR"; detail = "Aún no se ha comprobado."; }
    else if (!c.lastProbe.ok) { state = "FALLA"; detail = c.lastProbe.detail; }
    else if (r && (r.status === "MISMATCH" || r.status === "FAILED")) { state = "DIFIERE"; detail = r.summary; }
    else { state = "OK"; detail = r ? `${c.lastProbe.detail} · ${r.summary}` : c.lastProbe.detail; }
    connections.push({ ...base, state, detail, nextAt: iso(Math.max(now, stale ? now : dueAt)) });
  }

  const order = (a: { rank: number; name: string }, b: { rank: number; name: string }) => a.rank - b.rank || a.name.localeCompare(b.name);
  probes.sort(order); samples.sort(order);
  const notes: string[] = [];
  if (probes.length > policy.maxProbesPerTick) notes.push(`${probes.length - policy.maxProbesPerTick} comprobación(es) más esperan al siguiente turno (${policy.tickEveryMinutes} min).`);
  if (samples.length > policy.maxReadinessPerTick) notes.push(`${samples.length - policy.maxReadinessPerTick} muestra(s) de formato más esperan al siguiente turno.`);
  if (f.vault.unreadable.length) notes.push(`No se pueden leer ${f.vault.unreadable.length} clave(s) del panel (${f.vault.unreadable.join(", ")}): la clave maestra cambió. Vuelve a ponerlas.`);
  if (f.mode === "SANDBOX") notes.push("Modo SANDBOX: las comprobaciones validan las claves, pero los datos siguen siendo las grabaciones de demostración.");
  const strip = ({ rank: _r, ...a }: MaintenanceAction & { rank: number }) => a;
  const actions = [...probes.slice(0, policy.maxProbesPerTick).map(strip), ...samples.slice(0, policy.maxReadinessPerTick).map(strip)];

  // the crew
  const pending = connections.filter((c) => c.state === "CAMBIADA" || c.state === "SIN_COMPROBAR").length;
  const failing = connections.filter((c) => c.state === "FALLA" || c.state === "DIFIERE").length;
  const lastProbeAt = f.connections.map((c) => c.lastProbe?.at ?? "").sort().at(-1) || null;
  const lastSampleAt = f.connections.map((c) => c.lastReadiness?.at ?? "").sort().at(-1) || null;
  const crew: CrewMember[] = [
    {
      key: "MAINT_KEYS", name: "Agente de Claves", role: `Aplica las claves del panel en la web y el worker cada ${policy.vaultEverySeconds} s`,
      status: f.vault.unreadable.length ? "FALLO" : "OK", lastAt: f.vault.lastAppliedAt, everyMinutes: policy.vaultEverySeconds / 60,
      detail: f.vault.unreadable.length ? `${f.vault.unreadable.length} clave(s) ilegibles` : `${f.vault.fromPanel} variable(s) desde el panel${f.vault.keySource ? ` · cifradas con ${f.vault.keySource}` : ""}`,
    },
    {
      key: "MAINT_CONNECTIONS", name: "Agente de Conexiones", role: `Comprueba cada fuente al cambiar sus claves y cada ${policy.probeEveryHours} h`,
      status: actions.some((a) => a.kind === "PROBE") ? "TRABAJANDO" : failing ? "AVISO" : "OK", lastAt: lastProbeAt, everyMinutes: policy.tickEveryMinutes,
      detail: `${connections.filter((c) => c.state === "OK").length} bien · ${failing} con problemas · ${pending} por comprobar`,
    },
    {
      key: "MAINT_READINESS", name: "Agente de Arranque", role: `Pide una muestra real y compara el formato cada ${policy.readinessEveryHours} h`,
      status: actions.some((a) => a.kind === "READINESS") ? "TRABAJANDO" : connections.some((c) => c.state === "DIFIERE") ? "AVISO" : "OK", lastAt: lastSampleAt, everyMinutes: policy.tickEveryMinutes,
      detail: `${f.connections.filter((c) => c.lastReadiness?.status === "READY").length} fuente(s) con el formato esperado`,
    },
    ...f.watchers.map((w): CrewMember => ({
      key: w.key, name: w.name, role: `Cada ${w.everyMinutes >= 60 ? `${w.everyMinutes / 60} h` : `${w.everyMinutes} min`}`, everyMinutes: w.everyMinutes,
      status: !w.ok ? "FALLO" : w.lastAt && now - new Date(w.lastAt).getTime() > 3 * w.everyMinutes * MIN ? "AVISO" : "OK", lastAt: w.lastAt, detail: w.detail,
    })),
  ];

  return {
    policyVersion: policy.version, actions, connections, crew, notes,
    summary: { ok: connections.filter((c) => c.state === "OK").length, failing, pending, unconfigured: connections.filter((c) => c.state === "SIN_CONFIGURAR").length },
  };
}
