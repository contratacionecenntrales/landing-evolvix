"use server";

import { revalidatePath } from "next/cache";
import { CONNECTIONS, type ConnectionKey } from "@evolvix/ops";
import { getConnections } from "@/lib/connections";

export type ProbeState = { ok?: boolean | null; message?: string; error?: string } | undefined;

/** «Probar conexión»: one read-only call with the configured credentials; the result is stored. */
export async function probeAction(key: string, _: ProbeState): Promise<ProbeState> {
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
  const rs = await getConnections().probeAll("manual:CEO");
  revalidatePath("/conexiones");
  const ok = rs.filter((r) => r.ok === true).length;
  const bad = rs.filter((r) => r.ok === false).length;
  const skipped = rs.filter((r) => r.ok === null).length;
  return { ok: bad ? false : ok ? true : null, message: `${ok} funcionan · ${bad} fallan · ${skipped} sin configurar.` };
}
