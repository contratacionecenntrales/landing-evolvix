"use server";

import { guard } from "@/lib/guard";
import { revalidatePath } from "next/cache";
import { getImprovement } from "@/lib/improvement";

export async function auditNowAction(): Promise<void> {
  await guard("auditNowAction", "OPERATOR", []);
  await getImprovement().audit("web");
  revalidatePath("/mejora-continua");
}

export async function decideImprovementAction(decision: "ACCEPT" | "DISMISS" | "REOPEN", fd: FormData): Promise<void> {
  await guard("decideImprovementAction", "OPERATOR", [decision, fd]);
  const id = String(fd.get("findingId") ?? "");
  if (!id || !["ACCEPT", "DISMISS", "REOPEN"].includes(decision)) return;
  await getImprovement().decide(id, decision, String(fd.get("note") ?? ""));
  revalidatePath("/mejora-continua");
}
