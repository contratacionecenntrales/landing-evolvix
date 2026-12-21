"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createMaintenanceRuntime, createVaultRuntime } from "@evolvix/db";
import { guard } from "@/lib/guard";

const back = (msg: string, ok = false): never => redirect(`/claves?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);

/** The crew checks the source of the changed keys at once (detached: the page does not wait for the call). */
function kickMaintenance() {
  void createMaintenanceRuntime().tick("claves").catch(() => undefined);
}

/** Save one key. The value never reaches the audit log: only its name does. */
export async function saveCredentialAction(fd: FormData): Promise<void> {
  const name = String(fd.get("name") ?? "");
  const who = await guard("saveCredentialAction", "OWNER", [{ name }]);
  try {
    await createVaultRuntime().set(name, String(fd.get("value") ?? ""), who.name);
  } catch (e) {
    back(e instanceof Error ? e.message : "No se pudo guardar.");
  }
  kickMaintenance();
  revalidatePath("/claves");
  back(`${name} guardada y aplicada. El Agente de Conexiones la comprueba ahora.`, true);
}

export async function removeCredentialAction(name: string): Promise<void> {
  await guard("removeCredentialAction", "OWNER", [{ name }]);
  await createVaultRuntime().remove(name);
  kickMaintenance();
  revalidatePath("/claves");
  back(`${name} quitada del panel (si el servidor tiene una, vuelve a valer esa).`, true);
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
