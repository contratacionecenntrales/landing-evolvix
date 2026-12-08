"use server";

import { revalidatePath } from "next/cache";
import { getWinners } from "@/lib/winners";

/** Recompute today's Top 5 and brand plans now (the autopilot does it in the first cycle of each day). */
export async function recomputeWinnersAction(): Promise<void> {
  await getWinners().run("web");
  revalidatePath("/ganadores");
}
