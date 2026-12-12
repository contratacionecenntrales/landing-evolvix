"use server";

import { guard } from "@/lib/guard";
import { revalidatePath } from "next/cache";
import { getWinners } from "@/lib/winners";

/** Recompute today's Top 5 and brand plans now (the autopilot does it in the first cycle of each day). */
export async function recomputeWinnersAction(): Promise<void> {
  await guard("recomputeWinnersAction", "OPERATOR", []);
  await getWinners().run("web");
  revalidatePath("/ganadores");
}
