import "server-only";
import { createAdBrainRuntime, type AdBrainRuntime } from "@evolvix/db";

let rt: AdBrainRuntime | undefined;

/** Cerebro de anuncios over Postgres: hooks × bodies × calls for the Director's product, results and the next round. */
export function getAdBrain(): AdBrainRuntime {
  rt ??= createAdBrainRuntime();
  return rt;
}
