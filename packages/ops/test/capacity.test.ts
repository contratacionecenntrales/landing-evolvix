import { describe, expect, it } from "vitest";
import { capacityLines, capacityPlan, queueConcurrency } from "../src/capacity.js";

describe("plan de capacidad", () => {
  it("un servidor pequeño conserva los valores de hoy", () => {
    const p = capacityPlan({ cpus: 2, memMb: 4096, managedDb: false });
    expect(p.web.replicas).toBe(1);
    expect(p.worker.concurrency).toEqual({ agents: 4, swarm: 2, portfolio: 1, ops: 1 });
    expect(p.env.compose.EVOLVIX_WEB_PORTS).toBe("3000");
    expect(p.postgres!.maxConnections).toBe(100);
  });

  it("un servidor grande (16 vCPU, 64 GB) usa todo: 8 copias de la web, más agentes y Postgres ajustado", () => {
    const p = capacityPlan({ cpus: 16, memMb: 65536, managedDb: false });
    expect(p.web.replicas).toBe(8);
    expect(p.env.compose.EVOLVIX_WEB_PORTS).toBe("3000-3007");
    expect(p.worker.concurrency).toEqual({ agents: 32, swarm: 8, portfolio: 4, ops: 4 });
    // 40 % of 64 GB for Postgres → shared_buffers 25 % of that, effective cache 75 %
    expect(p.postgres!.settings.shared_buffers).toBe("6553MB");
    expect(p.postgres!.settings.effective_cache_size).toBe("19660MB");
    expect(p.postgres!.settings.max_parallel_workers_per_gather).toBe("4");
    // connections: (8 × 20 web + 52 worker + 10 tools) × 1.25 = 278
    expect(p.postgres!.maxConnections).toBe(278);
    const total = p.memory.osMb + p.memory.postgresMb + p.memory.redisMb + p.memory.webMb + p.memory.workerMb;
    expect(total).toBeLessThanOrEqual(65536);
    expect(p.web.heapMb * p.web.replicas).toBeLessThanOrEqual(p.memory.webMb);
    expect(capacityLines(p)[0]).toContain("16 vCPU");
  });

  it("con RDS no ajusta Postgres aquí y lo dice", () => {
    const p = capacityPlan({ cpus: 8, memMb: 32768, managedDb: true });
    expect(p.postgres).toBeNull();
    expect(p.memory.postgresMb).toBe(0);
    expect(Object.keys(p.env.compose).some((k) => k.startsWith("PG_"))).toBe(false);
    expect(p.notes[0]).toMatch(/max_connections/);
  });

  it("es determinista y rechaza máquinas imposibles", () => {
    expect(capacityPlan({ cpus: 4, memMb: 16384, managedDb: false })).toEqual(capacityPlan({ cpus: 4, memMb: 16384, managedDb: false }));
    expect(() => capacityPlan({ cpus: 0, memMb: 8192, managedDb: false })).toThrow();
  });

  it("la concurrencia de las colas sale del entorno con valores por defecto seguros", () => {
    expect(queueConcurrency({})).toEqual({ agents: 3, swarm: 2, portfolio: 1, ops: 1 });
    expect(queueConcurrency({ EVOLVIX_CONCURRENCY_AGENTS: "24", EVOLVIX_CONCURRENCY_SWARM: "x", EVOLVIX_CONCURRENCY_OPS: "999" })).toEqual({ agents: 24, swarm: 2, portfolio: 1, ops: 1 });
  });
});
