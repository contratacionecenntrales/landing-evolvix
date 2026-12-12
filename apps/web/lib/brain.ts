import "server-only";
import { createBrainRuntime, type BrainRuntime } from "@evolvix/db";

let rt: BrainRuntime | undefined;

/** El Cerebro over Postgres. */
export function getBrain(): BrainRuntime {
  rt ??= createBrainRuntime();
  return rt;
}
