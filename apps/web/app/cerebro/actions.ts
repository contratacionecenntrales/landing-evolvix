"use server";

import { revalidatePath } from "next/cache";
import { guard } from "@/lib/guard";
import { getAutopilot } from "@/lib/autopilot";
import { getDirector } from "@/lib/director";
import { currentMarket } from "@/lib/market";

/** Think and act now: one autopilot cycle, which the brain commands (it runs by itself every 30 min). */
export async function thinkNowAction(): Promise<void> {
  await guard("thinkNowAction", "OPERATOR", []);
  await getAutopilot().cycle("web");
  // in a country, the room thinks with that country's plan: refresh it with what the cycle did
  const mk = (await currentMarket()).space.key;
  if (mk !== "GLOBAL") await getDirector().run("web:cerebro", undefined, undefined, mk);
  revalidatePath("/cerebro");
  revalidatePath("/", "layout");
}
