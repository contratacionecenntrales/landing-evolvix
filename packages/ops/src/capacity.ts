/**
 * Capacity plan: how to use the whole server (pure, deterministic).
 *
 * From the machine's vCPUs and memory (and whether the database is managed, e.g. AWS RDS) it sizes:
 * - web replicas (Next.js is one Node process per replica: one per 2 vCPUs, behind Caddy with least-connections);
 * - worker concurrency per queue (agent runs and missions mostly wait on the AI and the scrapers: I/O bound, so more than cores);
 * - Node heap per process, Prisma pool per process, Postgres (memory, parallel workers, SSD costs, WAL) and Redis memory.
 * The sizes follow the usual Postgres sizing rules (shared_buffers ≈ 25 % of its memory, effective_cache_size ≈ 75 %) and
 * leave room for the OS. It never raises the daily AI and scraper caps (mejora 8): those are money, not hardware.
 */
export const CAPACITY_POLICY = {
  version: "evolvix-capacity-2026.12",
  /** Memory kept for the OS, Docker and the page cache outside Postgres. */
  osReserveMb: 768,
  osReserveShare: 0.08,
  /** Share of memory for Postgres when it runs on this server (managed database → 0). */
  postgresShare: 0.4,
  redis: { share: 0.05, minMb: 256, maxMb: 4096 },
  web: { cpusPerReplica: 2, maxReplicas: 8, heapMinMb: 512, heapMaxMb: 4096, pool: { perCpu: 2, min: 5, max: 20 } },
  worker: {
    heapMinMb: 1024, heapMaxMb: 12288,
    /** Per vCPU and caps; minimums are today's defaults (agents 3, swarm 2, portfolio 1, ops 1). */
    agents: { perCpu: 2, min: 3, max: 32 },
    swarm: { perCpu: 0.5, min: 2, max: 8 },
    portfolio: { perCpu: 0.25, min: 1, max: 4 },
    ops: { perCpu: 0.25, min: 1, max: 4 },
  },
  /** Connections for one-off tools (migrations, CLI, heartbeat) and headroom. */
  toolConnections: 10,
  connectionHeadroom: 1.25,
  postgres: { sharedBuffersShare: 0.25, sharedBuffersMaxMb: 16384, effectiveCacheShare: 0.75, maintenanceShare: 1 / 16, maintenanceMaxMb: 2048, workMemMinMb: 4, workMemMaxMb: 128 },
} as const;
export type CapacityPolicy = typeof CAPACITY_POLICY;

export interface MachineFacts { cpus: number; memMb: number; managedDb: boolean }

export interface CapacityPlan {
  policyVersion: string;
  machine: MachineFacts;
  memory: { osMb: number; postgresMb: number; redisMb: number; webMb: number; workerMb: number };
  web: { replicas: number; heapMb: number; pool: number };
  worker: { heapMb: number; pool: number; concurrency: { agents: number; swarm: number; portfolio: number; ops: number } };
  postgres: null | { maxConnections: number; settings: Record<string, string> };
  redis: { maxmemoryMb: number };
  /** Variables for the compose file's `.env` (next to docker-compose.prod.yml) and for `.env.production` (the app). */
  env: { compose: Record<string, string>; app: Record<string, string> };
  notes: string[];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mb = (v: number) => `${Math.max(1, Math.floor(v))}MB`;

export function capacityPlan(m: MachineFacts, policy: CapacityPolicy = CAPACITY_POLICY): CapacityPlan {
  if (!Number.isFinite(m.cpus) || m.cpus < 1 || !Number.isFinite(m.memMb) || m.memMb < 1024) throw new Error("Hacen falta al menos 1 vCPU y 1024 MB de memoria.");
  const cpus = Math.floor(m.cpus);
  const memMb = Math.floor(m.memMb);
  const notes: string[] = [];
  const osMb = Math.round(policy.osReserveMb + memMb * policy.osReserveShare);
  const postgresMb = m.managedDb ? 0 : Math.round(memMb * policy.postgresShare);
  const redisMb = Math.round(clamp(memMb * policy.redis.share, policy.redis.minMb, policy.redis.maxMb));
  const appMb = Math.max(1024, memMb - osMb - postgresMb - redisMb);

  const W = policy.web;
  const replicas = clamp(Math.floor(cpus / W.cpusPerReplica), 1, W.maxReplicas);
  const webMb = Math.round(appMb * 0.45);
  const workerMb = appMb - webMb;
  const webHeap = Math.round(clamp((webMb / replicas) * 0.75, W.heapMinMb, W.heapMaxMb));
  const workerHeap = Math.round(clamp(workerMb * 0.75, policy.worker.heapMinMb, policy.worker.heapMaxMb));
  const per = (r: { perCpu: number; min: number; max: number }) => Math.round(clamp(Math.floor(cpus * r.perCpu), r.min, r.max));
  const concurrency = { agents: per(policy.worker.agents), swarm: per(policy.worker.swarm), portfolio: per(policy.worker.portfolio), ops: per(policy.worker.ops) };
  const webPool = per(W.pool);
  // every job may hold a connection while it runs, plus the sweeps and the heartbeat
  const workerPool = clamp(concurrency.agents + concurrency.swarm + concurrency.portfolio + concurrency.ops + 4, 5, 64);
  const needed = Math.ceil((replicas * webPool + workerPool + policy.toolConnections) * policy.connectionHeadroom);
  const maxConnections = Math.max(100, needed);

  let postgres: CapacityPlan["postgres"] = null;
  if (!m.managedDb) {
    const P = policy.postgres;
    const shared = Math.min(P.sharedBuffersMaxMb, postgresMb * P.sharedBuffersShare);
    const workMem = clamp((postgresMb * 0.25) / maxConnections, P.workMemMinMb, P.workMemMaxMb);
    postgres = {
      maxConnections,
      settings: {
        max_connections: String(maxConnections),
        shared_buffers: mb(shared),
        effective_cache_size: mb(postgresMb * P.effectiveCacheShare),
        work_mem: mb(workMem),
        maintenance_work_mem: mb(Math.min(P.maintenanceMaxMb, postgresMb * P.maintenanceShare)),
        wal_buffers: "16MB",
        min_wal_size: "1GB",
        max_wal_size: memMb >= 16384 ? "8GB" : "4GB",
        checkpoint_completion_target: "0.9",
        // SSD (EBS gp3): random reads cost almost the same as sequential ones
        random_page_cost: "1.1",
        effective_io_concurrency: "200",
        max_worker_processes: String(Math.max(8, cpus)),
        max_parallel_workers: String(cpus),
        max_parallel_workers_per_gather: String(clamp(Math.floor(cpus / 4), 1, 4)),
        max_parallel_maintenance_workers: String(clamp(Math.floor(cpus / 4), 1, 4)),
      },
    };
  } else {
    notes.push(`Base de datos gestionada: ajusta su grupo de parámetros en la consola de AWS (max_connections ≥ ${needed}; RDS ya calcula la memoria según la instancia).`);
  }
  if (cpus < 2 || memMb < 4096) notes.push("Servidor pequeño: funciona, pero las misiones del enjambre y los análisis masivos irán despacio. Recomendado ≥ 4 vCPU y 16 GB.");
  notes.push("Más servidor no sube los topes diarios de IA y scrapers (Configuración → Gasto): eso es dinero, no hardware.");

  const app: Record<string, string> = {
    EVOLVIX_CONCURRENCY_AGENTS: String(concurrency.agents),
    EVOLVIX_CONCURRENCY_SWARM: String(concurrency.swarm),
    EVOLVIX_CONCURRENCY_PORTFOLIO: String(concurrency.portfolio),
    EVOLVIX_CONCURRENCY_OPS: String(concurrency.ops),
  };
  const compose: Record<string, string> = {
    EVOLVIX_WEB_REPLICAS: String(replicas),
    EVOLVIX_WEB_PORTS: replicas > 1 ? `3000-${3000 + replicas - 1}` : "3000",
    EVOLVIX_WEB_NODE_OPTIONS: `--max-old-space-size=${webHeap}`,
    EVOLVIX_WORKER_NODE_OPTIONS: `--max-old-space-size=${workerHeap}`,
    EVOLVIX_WEB_DB_POOL: String(webPool),
    EVOLVIX_WORKER_DB_POOL: String(workerPool),
    REDIS_MAXMEMORY: `${redisMb}mb`,
  };
  if (postgres) {
    for (const [k, v] of Object.entries(postgres.settings)) compose[`PG_${k.toUpperCase()}`] = v;
    // Docker's 64 MB /dev/shm is too small for parallel queries with large shared buffers
    compose.PG_SHM_SIZE = mb(Math.max(256, Math.min(4096, postgresMb * 0.25))).toLowerCase();
  }
  return {
    policyVersion: policy.version, machine: { cpus, memMb, managedDb: m.managedDb },
    memory: { osMb, postgresMb, redisMb, webMb, workerMb },
    web: { replicas, heapMb: webHeap, pool: webPool },
    worker: { heapMb: workerHeap, pool: workerPool, concurrency },
    postgres, redis: { maxmemoryMb: redisMb }, env: { compose, app }, notes,
  };
}

/** Queue concurrency from the environment (set by the capacity plan), falling back to today's defaults. */
export function queueConcurrency(env: Record<string, string | undefined>, defaults = { agents: 3, swarm: 2, portfolio: 1, ops: 1 }) {
  const read = (k: string, d: number) => {
    const n = Number(env[k]);
    return Number.isInteger(n) && n >= 1 && n <= 64 ? n : d;
  };
  return {
    agents: read("EVOLVIX_CONCURRENCY_AGENTS", defaults.agents),
    swarm: read("EVOLVIX_CONCURRENCY_SWARM", defaults.swarm),
    portfolio: read("EVOLVIX_CONCURRENCY_PORTFOLIO", defaults.portfolio),
    ops: read("EVOLVIX_CONCURRENCY_OPS", defaults.ops),
  };
}

export function capacityLines(p: CapacityPlan): string[] {
  const g = (n: number) => `${(n / 1024).toLocaleString("es-ES", { maximumFractionDigits: 1 })} GB`;
  const l = [
    `Servidor: ${p.machine.cpus} vCPU · ${g(p.machine.memMb)} · base de datos ${p.machine.managedDb ? "gestionada (RDS)" : "en este servidor"} · ${p.policyVersion}`,
    `Memoria: sistema ${g(p.memory.osMb)} · Postgres ${g(p.memory.postgresMb)} · Redis ${g(p.memory.redisMb)} · web ${g(p.memory.webMb)} · worker ${g(p.memory.workerMb)}`,
    `Web: ${p.web.replicas} copias tras Caddy (menos conexiones primero), ${p.web.heapMb} MB de heap y ${p.web.pool} conexiones a la BD cada una`,
    `Worker: agentes ${p.worker.concurrency.agents} a la vez · misiones ${p.worker.concurrency.swarm} · análisis masivos ${p.worker.concurrency.portfolio} · operaciones ${p.worker.concurrency.ops} · ${p.worker.heapMb} MB de heap · ${p.worker.pool} conexiones`,
  ];
  if (p.postgres) l.push(`Postgres: ${Object.entries(p.postgres.settings).map(([k, v]) => `${k}=${v}`).join(" · ")}`);
  return [...l, ...p.notes.map((n) => `! ${n}`)];
}
