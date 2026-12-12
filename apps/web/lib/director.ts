import "server-only";
import { createDirectorRuntime, type DirectorRuntime } from "@evolvix/db";

let rt: DirectorRuntime | undefined;

/** Director de Proyecto over Postgres: the plan of the first investment. */
export function getDirector(): DirectorRuntime {
  rt ??= createDirectorRuntime();
  return rt;
}
