import "server-only";
import { createMissionRuntime, type MissionRuntime } from "@evolvix/db";

let rt: MissionRuntime | undefined;

/** Mission control over Postgres (one shared snapshot every couple of seconds, whatever the number of screens). */
export function getMission(): MissionRuntime {
  rt ??= createMissionRuntime();
  return rt;
}
