import "server-only";
import { createExpansionRuntime, type ExpansionRuntime } from "@evolvix/db";

let rt: ExpansionRuntime | undefined;

/** Llevar productos a otro país: evaluation in another Amazon with the market study's measured price and fees. */
export function getExpansion(): ExpansionRuntime {
  rt ??= createExpansionRuntime();
  return rt;
}
