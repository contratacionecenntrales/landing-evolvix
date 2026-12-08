"use server";

import { revalidatePath } from "next/cache";
import { getImprovement } from "@/lib/improvement";

export async function auditNowAction(): Promise<void> {
  await getImprovement().audit("web");
  revalidatePath("/mejora-continua");
}

export async function decideImprovementAction(decision: "ACCEPT" | "DISMISS" | "REOPEN", fd: FormData): Promise<void> {
  const id = String(fd.get("findingId") ?? "");
  if (!id || !["ACCEPT", "DISMISS", "REOPEN"].includes(decision)) return;
  await getImprovement().decide(id, decision, String(fd.get("note") ?? ""));
  revalidatePath("/mejora-continua");
}
