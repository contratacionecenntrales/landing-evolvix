import "server-only";
import { createHeadsRuntime, type HeadsRuntime } from "@evolvix/db";

let rt: HeadsRuntime | undefined;

/** Mesa de responsables over Postgres: the hourly SÍ / NO / DUDA of each head on every product. */
export function getHeads(): HeadsRuntime {
  rt ??= createHeadsRuntime();
  return rt;
}

/** Without a worker (no Redis) the room votes when it opens if the last round is older than an hour. */
export async function roundIfDue(): Promise<void> {
  if (process.env.REDIS_URL) return;
  await getHeads().tick("web:abrir");
}
