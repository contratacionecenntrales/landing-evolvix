"use server";

import { revalidatePath } from "next/cache";
import { guard } from "@/lib/guard";
import { getAutopilot } from "@/lib/autopilot";

/** Think and act now: one autopilot cycle, which the brain commands (it runs by itself every 30 min). */
export async function thinkNowAction(): Promise<void> {
  await guard("thinkNowAction", "OPERATOR", []);
  await getAutopilot().cycle("web");
  revalidatePath("/cerebro");
  revalidatePath("/", "layout");
}
