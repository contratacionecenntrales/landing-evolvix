import "server-only";
import { createWinnersRuntime, type WinnersRuntime } from "@evolvix/db";

let rt: WinnersRuntime | undefined;

/** F17 · Plataforma y Resultados over Postgres: the day's Top 5 and the brand plans. */
export function getWinners(): WinnersRuntime {
  rt ??= createWinnersRuntime();
  return rt;
}
