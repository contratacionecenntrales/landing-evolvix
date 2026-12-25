"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAccessRuntime, normalizeAreas, ROLES, type Role } from "@evolvix/db";
import { normalizeMarkets } from "@evolvix/ops";
import { guard } from "@/lib/guard";

const back = (msg: string, ok = false): never => redirect(`/usuarios?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);
/** Countries ticked in the form; none ticked = every market. Unknown keys are dropped. */
const markets = (fd: FormData): string[] => normalizeMarkets(fd.getAll("markets").map(String));
/** Menu areas ticked in the form; none ticked = every area of the role. */
const areas = (fd: FormData): string[] => normalizeAreas(fd.getAll("areas").map(String));
const role = (v: FormDataEntryValue | null): Role => (ROLES.includes(String(v) as Role) ? (String(v) as Role) : back("Rol no válido."));

export async function createUserAction(fd: FormData): Promise<void> {
  const who = await guard("createUserAction", "OWNER", [fd]);
  const r = role(fd.get("role"));
  let name = "";
  try {
    const u = await createAccessRuntime().createUser(
      { email: String(fd.get("email") ?? ""), name: String(fd.get("name") ?? ""), role: r, password: String(fd.get("password") ?? ""), markets: markets(fd), areas: areas(fd) },
      who.name,
    );
    name = u.name;
  } catch (e) {
    back(e instanceof Error ? e.message : "No se pudo crear el usuario.");
  }
  revalidatePath("/usuarios");
  back(`Usuario «${name}» creado.`, true);
}

export async function updateUserAction(change: "ROLE" | "ACTIVATE" | "DEACTIVATE" | "PASSWORD" | "MARKETS" | "AREAS", fd: FormData): Promise<void> {
  const who = await guard("updateUserAction", "OWNER", [change, fd]);
  const id = String(fd.get("userId") ?? "");
  if (!id) back("Falta el usuario.");
  const r = change === "ROLE" ? role(fd.get("role")) : null;
  if (id === who.id && (change === "DEACTIVATE" || (r && r !== "OWNER"))) {
    back("No puedes quitarte a ti mismo el rol de propietario ni desactivarte: hazlo desde otra cuenta de propietario.");
  }
  try {
    const access = createAccessRuntime();
    if (r) await access.update(id, { role: r });
    else if (change === "ACTIVATE") await access.update(id, { active: true });
    else if (change === "DEACTIVATE") await access.update(id, { active: false });
    else if (change === "MARKETS") await access.update(id, { markets: markets(fd) });
    else if (change === "AREAS") await access.update(id, { areas: areas(fd) });
    else if (change === "PASSWORD") await access.update(id, { password: String(fd.get("password") ?? "") });
  } catch (e) {
    back(e instanceof Error ? e.message : "No se pudo actualizar el usuario.");
  }
  revalidatePath("/usuarios");
  back(change === "AREAS" ? "Áreas actualizadas: se aplican en su próxima página." : change === "MARKETS" ? "Mercados actualizados: se aplican en su próxima página." : change === "PASSWORD" ? "Contraseña cambiada: sus sesiones abiertas siguen hasta caducar o hasta que lo desactives." : "Usuario actualizado.", true);
}
