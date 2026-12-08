"use server";

import { revalidatePath } from "next/cache";
import { getAutopilot } from "@/lib/autopilot";

export async function setAutopilotAction(paused: boolean): Promise<void> {
  await getAutopilot().configure({ paused });
  revalidatePath("/configuracion");
  revalidatePath("/", "layout");
}

export async function saveThemesAction(fd: FormData): Promise<void> {
  const themes = String(fd.get("themes") ?? "").split("\n");
  await getAutopilot().configure({ themes });
  revalidatePath("/configuracion");
}

/** Run one cycle now (the worker runs them on schedule; without it this is the way to move the company). */
export async function runCycleAction(): Promise<void> {
  await getAutopilot().cycle("web");
  revalidatePath("/configuracion");
  revalidatePath("/", "layout");
}
