import { SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { defaultEnv, sandboxContext, type AgentContext, type ToolEnv } from "../src/index.js";

export const AS_OF = "2026-12-06T10:00:00.000Z";

export async function silEnv(overrides: Partial<AgentContext> = {}): Promise<ToolEnv> {
  return defaultEnv({ ...(await sandboxContext(AS_OF)), ...overrides });
}

export function bareEnv(overrides: Partial<AgentContext> = {}): ToolEnv {
  return defaultEnv({ asOf: AS_OF, candidate: SILICONE_CONTAINERS, ...overrides });
}

/** Deterministic clock: +1 s per call. */
export function stepClock(start = Date.UTC(2026, 11, 6, 10, 0, 0)) {
  let n = 0;
  return () => new Date(start + 1000 * n++);
}
