"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CONNECTIONS, type ConnectionKey } from "@evolvix/ops";
import { createMaintenanceRuntime, createVaultRuntime } from "@evolvix/db";
import { guard } from "@/lib/guard";
import { getConnections } from "@/lib/connections";

const back = (msg: string, ok = false): never => redirect(`/claves?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);

export type KeyResult = { ok: boolean; message: string };
export type TestResult = { ok: boolean | null; detail: string; latencyMs: number | null; at: string };

/** Save one key. The value never reaches the audit log: only its name does. */
export async function saveKeyAction(name: string, value: string): Promise<KeyResult> {
  const who = await guard("saveCredentialAction", "OWNER", [{ name }]);
  try {
    await createVaultRuntime().set(name, value, who.name);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "No se pudo guardar." };
  }
  revalidatePath("/claves");
  return { ok: true, message: `${name} guardada, cifrada y aplicada.` };
}

export async function removeKeyAction(name: string): Promise<KeyResult> {
  await guard("removeCredentialAction", "OWNER", [{ name }]);
  await createVaultRuntime().remove(name);
  revalidatePath("/claves");
  return { ok: true, message: `${name} quitada del panel.` };
}

/** «Ver»: the value in force, for the owner only. The audit log records who looked at which name, never the value. */
export async function revealKeyAction(name: string): Promise<{ value: string | null; source: string; error?: string }> {
  await guard("revealCredentialAction", "OWNER", [{ name }]);
  try {
    return await createVaultRuntime().reveal(name);
  } catch (e) {
    return { value: null, source: "NINGUNA", error: e instanceof Error ? e.message : String(e) };
  }
}

/** One read-only check of one source with the keys in force now; stored like every other check. */
export async function testConnectionAction(key: string): Promise<TestResult> {
  await guard("probeAction", "OPERATOR", [key]);
  const at = new Date().toISOString();
  if (!CONNECTIONS.some((c) => c.key === key)) return { ok: false, detail: "Conexión desconocida.", latencyMs: null, at };
  try {
    await createVaultRuntime().apply();
    const r = await getConnections().probe(key as ConnectionKey, "claves:prueba");
    revalidatePath("/claves");
    return { ok: r.ok, detail: r.detail, latencyMs: r.latencyMs ?? null, at };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e), latencyMs: null, at };
  }
}

export async function runMaintenanceAction(): Promise<void> {
  await guard("runMaintenanceAction", "OWNER", []);
  let msg = "";
  try {
    const r = await createMaintenanceRuntime().tick("claves");
    msg = r.skipped ?? (r.results.length ? `Ronda hecha: ${r.results.map((x) => `${x.name} ${x.ok === false ? "falla" : x.ok ? "bien" : "sin muestra"}`).join(" · ")}.` : "Ronda hecha: no tocaba comprobar nada.");
  } catch (e) {
    back(e instanceof Error ? e.message : "La ronda falló.");
  }
  revalidatePath("/claves");
  back(msg, true);
}
