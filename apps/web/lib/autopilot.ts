import "server-only";
import { createAutopilotRuntime, type AutopilotRuntime } from "@evolvix/db";
import { getSwarm } from "./swarm";

let rt: AutopilotRuntime | undefined;

/** Piloto automático over Postgres: the switch, the cycles, the CEO inbox and the catalogue of automatic tasks. */
export function getAutopilot(): AutopilotRuntime {
  rt ??= createAutopilotRuntime({ runner: "web", swarm: getSwarm() });
  return rt;
}

/** Navigation counter: decisions waiting for the CEO (money or irreversible). */
export async function autopilotNotice(): Promise<number> {
  try { return await getAutopilot().notice(); } catch { return 0; }
}
