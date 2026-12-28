"use server";

import { guard } from "@/lib/guard";
import { redirect } from "next/navigation";
import { INTEL_POLICY, type IntelMarket } from "@evolvix/intelligence";
import { getSwarm } from "@/lib/swarm";

export type LaunchState = { error?: string } | undefined;

const MARKETS = INTEL_POLICY.plan.defaultMarkets;

/** Creates the mission (tasks QUEUED) and runs it in the worker or detached here; the page streams it. */
export async function launchMissionAction(_: LaunchState, fd: FormData): Promise<LaunchState> {
  await guard("launchMissionAction", "OPERATOR", [_, fd]);
  const query = String(fd.get("query") ?? "").trim();
  if (query.length < 4) return { error: "Escribe la orden para el enjambre (p. ej. «Investiga el nicho de accesorios para mascotas en USA y Europa»)." };
  const keywords = String(fd.get("keywords") ?? "").split(/[,\n]/).map((k) => k.trim().toLowerCase()).filter(Boolean);
  const markets = fd.getAll("markets").map(String).filter((m): m is IntelMarket => (MARKETS as string[]).includes(m));
  const projectId = String(fd.get("projectId") ?? "") || null;
  let missionId: string;
  try {
    ({ missionId } = await getSwarm().launch(query, {
      ...(keywords.length ? { keywords } : {}), ...(markets.length ? { markets } : {}), projectId,
    }));
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  redirect(`/sala-de-juntas?mission=${missionId}`);
}
