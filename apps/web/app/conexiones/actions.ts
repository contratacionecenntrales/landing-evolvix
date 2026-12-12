"use server";

import { guard } from "@/lib/guard";
import { revalidatePath } from "next/cache";
import { CONNECTIONS, READINESS_KEYS, type ConnectionKey } from "@evolvix/ops";
import { getConnections } from "@/lib/connections";

export type ProbeState = { ok?: boolean | null; message?: string; error?: string } | undefined;

/** «Probar conexión»: one read-only call with the configured credentials; the result is stored. */
export async function probeAction(key: string, _: ProbeState): Promise<ProbeState> {
  await guard("probeAction", "OPERATOR", [key, _]);
  if (!CONNECTIONS.some((c) => c.key === key)) return { error: "Conexión desconocida." };
  try {
    const r = await getConnections().probe(key as ConnectionKey, "manual:CEO");
    revalidatePath("/conexiones");
    return { ok: r.ok, message: r.detail };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export async function probeAllAction(_: ProbeState): Promise<ProbeState> {
  await guard("probeAllAction", "OPERATOR", [_]);
  const rs = await getConnections().probeAll("manual:CEO");
  revalidatePath("/conexiones");
  const ok = rs.filter((r) => r.ok === true).length;
  const bad = rs.filter((r) => r.ok === false).length;
  const skipped = rs.filter((r) => r.ok === null).length;
  return { ok: bad ? false : ok ? true : null, message: `${ok} funcionan · ${bad} fallan · ${skipped} sin configurar.` };
}

const STATUS_LABEL: Record<string, string> = {
  READY: "lista", MISMATCH: "difiere", INCONCLUSIVE: "sin muestra suficiente", FAILED: "falló", NOT_CONFIGURED: "sin configurar", NOT_APPLICABLE: "no aplica",
};

/** «Comprobar datos» (F12): a real read-only sample of the source against the shape the system expects. */
export async function readinessAction(key: string, _: ProbeState): Promise<ProbeState> {
  await guard("readinessAction", "OPERATOR", [key, _]);
  if (!READINESS_KEYS.includes(key as ConnectionKey)) return { error: "Esta fuente no tiene datos que comprobar." };
  try {
    const r = await getConnections().checkReadiness(key as ConnectionKey, "manual:CEO");
    revalidatePath("/conexiones");
    return { ok: r.status === "READY" ? true : r.status === "MISMATCH" || r.status === "FAILED" ? false : null, message: r.summary };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export async function readinessAllAction(_: ProbeState): Promise<ProbeState> {
  await guard("readinessAllAction", "OPERATOR", [_]);
  try {
    const rs = await getConnections().checkAllReadiness("manual:CEO");
    revalidatePath("/conexiones");
    const count = (s: string) => rs.filter((r) => r.status === s).length;
    const prod = rs.filter((r) => r.production).length;
    const parts = ["READY", "MISMATCH", "INCONCLUSIVE", "FAILED", "NOT_CONFIGURED"].filter((s) => count(s)).map((s) => `${count(s)} ${STATUS_LABEL[s]}`);
    return { ok: count("MISMATCH") || count("FAILED") ? false : count("READY") ? true : null, message: `${parts.join(" · ")} · ${prod} verificada(s) en producción.` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
