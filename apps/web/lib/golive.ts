import "server-only";
import { createGoLiveRuntime, type GoLiveRuntime } from "@evolvix/db";

let rt: GoLiveRuntime | undefined;

/** Puesta en marcha over Postgres: server preflight and the route to the first real niche. */
export function getGoLive(): GoLiveRuntime {
  rt ??= createGoLiveRuntime();
  return rt;
}
