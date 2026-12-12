/**
 * Mejora 9 · Latido del worker (policy `evolvix-heartbeat-2026.12`).
 *
 * The worker writes a heartbeat every minute. The worker cannot report its own death, so the check runs OUTSIDE it:
 * a host cron (`pnpm ops:heartbeat`, every 5 min, installed by deploy/hostalia/instalar.sh), the public
 * `GET /api/health` an external uptime monitor can poll, and the Configuración room.
 * The notice is deduplicated: one «caído» when it goes down, one «recuperado» when it comes back.
 *
 * Pure: heartbeat and clock in, status out.
 */
export const HEARTBEAT_POLICY = {
  version: "evolvix-heartbeat-2026.12",
  /** The worker beats this often. */
  beatEverySeconds: 60,
  /** Missing beats for this long: late (a long job may block the event loop briefly). */
  lateAfterSeconds: 180,
  /** Missing beats for this long: down, notify. */
  downAfterSeconds: 600,
  /** Host cron of the external check (deploy/hostalia/instalar.sh). */
  checkCron: "*/5 * * * *",
} as const;
export type HeartbeatPolicy = { -readonly [K in keyof typeof HEARTBEAT_POLICY]: (typeof HEARTBEAT_POLICY)[K] extends number ? number : string };

export type WorkerStatus = "OK" | "LATE" | "DOWN" | "NEVER" | "NOT_EXPECTED";

export interface HeartbeatRow {
  startedAt: string;
  beatAt: string;
  mode: string;
  version: string;
  /** When the «down» notice was sent (cleared when the recovery notice goes out). */
  downNotifiedAt: string | null;
}

export interface WorkerHealth {
  policyVersion: string;
  status: WorkerStatus;
  /** Seconds since the last beat (null without one). */
  ageSeconds: number | null;
  uptimeSeconds: number | null;
  message: string;
  /** What the external check must send now (null = nothing new). */
  notify: "DOWN" | "RECOVERED" | null;
}

const ago = (s: number) => (s < 120 ? `${Math.round(s)} s` : s < 7200 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1).replace(".", ",")} h`);

/** `expectWorker` = a queue is configured (REDIS_URL): without Redis the jobs run inline and there is no worker. */
export function assessWorkerHealth(beat: HeartbeatRow | null, now: Date | string, expectWorker: boolean, policy: HeartbeatPolicy = HEARTBEAT_POLICY): WorkerHealth {
  const t = new Date(now).getTime();
  const base = { policyVersion: policy.version };
  if (!beat) {
    if (!expectWorker) return { ...base, status: "NOT_EXPECTED", ageSeconds: null, uptimeSeconds: null, message: "Sin Redis no hay worker: los trabajos corren en la web (en línea).", notify: null };
    return { ...base, status: "NEVER", ageSeconds: null, uptimeSeconds: null, message: "El worker nunca ha latido: arráncalo (`pnpm worker` o el servicio `worker` de Docker).", notify: null };
  }
  const age = Math.max(0, (t - new Date(beat.beatAt).getTime()) / 1000);
  const uptime = Math.max(0, (new Date(beat.beatAt).getTime() - new Date(beat.startedAt).getTime()) / 1000);
  if (age >= policy.downAfterSeconds) {
    const msg = expectWorker
      ? `Worker caído: último latido hace ${ago(age)}. Sin él no corren el piloto automático, las colas, la sincronización ni el auditor.`
      : `Último latido hace ${ago(age)}; sin Redis los trabajos corren en la web.`;
    return { ...base, status: expectWorker ? "DOWN" : "NOT_EXPECTED", ageSeconds: Math.round(age), uptimeSeconds: Math.round(uptime), message: msg, notify: expectWorker && !beat.downNotifiedAt ? "DOWN" : null };
  }
  const recovered = beat.downNotifiedAt ? "RECOVERED" as const : null;
  if (age >= policy.lateAfterSeconds) return { ...base, status: "LATE", ageSeconds: Math.round(age), uptimeSeconds: Math.round(uptime), message: `Latido con retraso: hace ${ago(age)} (un trabajo largo o el proceso parado).`, notify: recovered };
  return { ...base, status: "OK", ageSeconds: Math.round(age), uptimeSeconds: Math.round(uptime), message: `Worker en marcha (último latido hace ${ago(age)}, arriba desde hace ${ago(uptime)}).`, notify: recovered };
}
