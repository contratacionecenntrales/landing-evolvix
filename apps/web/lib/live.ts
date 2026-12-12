import "server-only";
import { createLiveRuntime, type LiveRuntime } from "@evolvix/db";

let rt: LiveRuntime | undefined;

/** The live command board over Postgres (exact counts of the company's own tables). */
export function getLive(): LiveRuntime {
  rt ??= createLiveRuntime();
  return rt;
}
