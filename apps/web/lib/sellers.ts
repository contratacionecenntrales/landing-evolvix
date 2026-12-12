import "server-only";
import { createSellerIntelRuntime } from "@evolvix/db";
import { AUTOPILOT_POLICY, localClock } from "@evolvix/ops";

type SellerIntelRuntime = ReturnType<typeof createSellerIntelRuntime>;
let rt: SellerIntelRuntime | undefined;

/** Analista de vendedores over Postgres. */
export function getSellerIntel(): SellerIntelRuntime {
  rt ??= createSellerIntelRuntime();
  return rt;
}

/** Today's report; computed on the spot when the autopilot has not run it yet today (it only reads tables). */
export async function todaysSellerIntel() {
  const s = getSellerIntel();
  const today = localClock(new Date().toISOString(), AUTOPILOT_POLICY.timezone).date;
  const last = await s.latest();
  if (last && last.reportDate === today) return last;
  await s.run("sala");
  return s.latest();
}
