"use server";

import { guard } from "@/lib/guard";
import { revalidatePath } from "next/cache";
import { getAutopilot } from "@/lib/autopilot";

export async function setAutopilotAction(paused: boolean): Promise<void> {
  await guard("setAutopilotAction", "OWNER", [paused]);
  await getAutopilot().configure({ paused });
  revalidatePath("/configuracion");
  revalidatePath("/", "layout");
}

export async function saveThemesAction(fd: FormData): Promise<void> {
  await guard("saveThemesAction", "OPERATOR", [fd]);
  const themes = String(fd.get("themes") ?? "").split("\n");
  await getAutopilot().configure({ themes });
  revalidatePath("/configuracion");
}

/** Run one cycle now (the worker runs them on schedule; without it this is the way to move the company). */
export async function runCycleAction(): Promise<void> {
  await guard("runCycleAction", "OPERATOR", []);
  await getAutopilot().cycle("web");
  revalidatePath("/configuracion");
  revalidatePath("/", "layout");
}

/** F16 · the CEO delegates (or takes back) the inbox decisions. */
export async function setDelegatedAction(delegated: boolean): Promise<void> {
  await guard("setDelegatedAction", "OWNER", [delegated]);
  await getAutopilot().configure({ delegated });
  revalidatePath("/configuracion");
  revalidatePath("/", "layout");
}

/** Undo a product decision of the delegated CEO (the product returns to its previous stage; the history keeps both). */
export async function revertDecisionAction(decisionId: string): Promise<void> {
  await guard("revertDecisionAction", "OWNER", [decisionId]);
  await getAutopilot().revertDecision(decisionId);
  revalidatePath("/configuracion");
  revalidatePath("/jarvis");
  revalidatePath("/", "layout");
}
