"use server";

import { revalidatePath } from "next/cache";
import { guard } from "@/lib/guard";
import { getDirector } from "@/lib/director";
import { getAutopilot } from "@/lib/autopilot";
import { currentMarket } from "@/lib/market";
import { getExpansion } from "@/lib/expansion";

/** The market in force (the switcher, validated against the user's countries): each country has its own plan. */
const marketKey = async () => (await currentMarket()).space.key;

export interface DirectorFormState { error: string | null }

const num = (v: FormDataEntryValue | null) => {
  let s = String(v ?? "").trim().replace(/\s|€/g, "");
  // "6.000" or "6.000,50" (Spanish thousands) · "6000,5" · "6000.5"
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "");
  s = s.replace(",", ".");
  return s === "" ? null : Number(s);
};

/** Re-plan the first investment with the budget the owner sets (the money is the owner's decision). */
export async function planDirectorAction(_prev: DirectorFormState, form: FormData): Promise<DirectorFormState> {
  const productEur = num(form.get("productEur"));
  const ppcCapEur = num(form.get("ppcCapEur"));
  const includeLaunchExtras = form.get("includeLaunchExtras") === "on";
  const maxLossEur = num(form.get("maxLossEur"));
  const user = await guard("planDirectorAction", "OWNER", [productEur, ppcCapEur, includeLaunchExtras, maxLossEur]);
  if (productEur === null || !Number.isFinite(productEur) || productEur <= 0) return { error: "Indica el presupuesto de producto en euros (por ejemplo 6000)." };
  if (ppcCapEur !== null && (!Number.isFinite(ppcCapEur) || ppcCapEur < 0)) return { error: "El tope de PPC debe ser un número en euros o quedar vacío." };
  if (maxLossEur !== null && (!Number.isFinite(maxLossEur) || maxLossEur < 0)) return { error: "La pérdida máxima aceptable debe ser un número en euros o quedar vacía." };
  try {
    await getDirector().run("web", { productEur, ppcCapEur, includeLaunchExtras, maxLossEur }, user.name, await marketKey());
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath("/director");
  return { error: null };
}

/** Recompute the plan with the current budget (the autopilot does it every day after the Top 5). */
export async function replanDirectorAction(): Promise<void> {
  const user = await guard("replanDirectorAction", "OPERATOR", []);
  await getDirector().run("web", undefined, user.name, await marketKey());
  revalidatePath("/director");
}

/** Put the whole team to work now: one autopilot cycle (the Director's orders go first), then re-plan with what the team said. */
export async function teamNowAction(): Promise<void> {
  await guard("teamNowAction", "OPERATOR", []);
  await getAutopilot().cycle("web:director");
  await getDirector().run("web:equipo");
  const mk = await marketKey();
  if (mk !== "GLOBAL") await getDirector().run("web:equipo", undefined, undefined, mk);
  revalidatePath("/director");
}

/** The store: the marketplaces (the lead receives the stock) and the niche are the owner's decision; the budget stays unless given. */
export async function planStoreAction(_prev: DirectorFormState, form: FormData): Promise<DirectorFormState> {
  const productEur = num(form.get("productEur"));
  const lead = String(form.get("lead") ?? "");
  const others = form.getAll("marketplaces").map(String).filter((m) => m && m !== lead);
  const niche = String(form.get("niche") ?? "").trim() || null;
  const user = await guard("planStoreAction", "OWNER", [productEur, lead, others, niche]);
  if (!lead) return { error: "Elige el marketplace principal: es el que recibe el stock." };
  if (productEur !== null && (!Number.isFinite(productEur) || productEur <= 0)) return { error: "Indica el presupuesto de stock en euros (por ejemplo 6000)." };
  try {
    await getDirector().run("web:tienda", { ...(productEur !== null ? { productEur } : {}), marketplaces: [lead, ...others], niche }, user.name, await marketKey());
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath("/director");
  revalidatePath("/director/tienda");
  return { error: null };
}

/** Evaluate in the selected country every product the market study prices there (measured Buy Box + SP-API fees), then re-plan it. */
export async function expandMarketAction(): Promise<void> {
  const mk = await marketKey();
  await guard("expandMarketAction", "OPERATOR", [mk]);
  if (mk === "GLOBAL") return;
  await getExpansion().expand(mk, "web");
  await getDirector().run("web:otros-paises", undefined, undefined, mk);
  revalidatePath("/director");
}
