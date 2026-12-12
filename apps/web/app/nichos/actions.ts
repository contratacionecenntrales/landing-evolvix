"use server";

import { guard } from "@/lib/guard";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { activePolicy } from "@/lib/learning";
import { MARKETPLACES, evaluateCandidate, type MarketplaceId } from "@evolvix/gatekeeper";
import type { Helium10Report } from "@evolvix/connectors";
import { buildCandidateFromForm } from "@/lib/candidate-form";
import { getNicheView, getRepos, SLOTS, uploadReport, type UploadOutcome } from "@/lib/niche";

export type FormState = { errors?: Record<string, string>; message?: string; values?: Record<string, string> } | undefined;

export async function createProjectAction(_: FormState, fd: FormData): Promise<FormState> {
  await guard("createProjectAction", "OPERATOR", [_, fd]);
  const name = String(fd.get("name") ?? "").trim();
  const marketplace = String(fd.get("marketplace") ?? "");
  if (!name) return { errors: { name: "Ponle nombre al nicho." } };
  if (!(MARKETPLACES as readonly string[]).includes(marketplace)) return { errors: { marketplace: "Marketplace inválido." } };
  const brands = String(fd.get("brands") ?? "").split(/[,\n]/);
  const p = await getRepos().projects.create({ name, marketplace: marketplace as MarketplaceId, establishedBrands: brands });
  redirect(`/nichos/${p.id}`);
}

export async function uploadAction(projectId: string, report: Helium10Report, _: UploadOutcome | undefined, fd: FormData): Promise<UploadOutcome> {
  await guard("uploadAction", "OPERATOR", [projectId, report, _, fd]);
  if (!SLOTS.includes(report)) return { ok: false, error: "Casilla desconocida." };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Selecciona un archivo." };
  const outcome = await uploadReport(projectId, report, file);
  revalidatePath(`/nichos/${projectId}`);
  revalidatePath("/nichos");
  return outcome;
}

export async function updateBrandsAction(projectId: string, fd: FormData): Promise<void> {
  await guard("updateBrandsAction", "OPERATOR", [projectId, fd]);
  await getRepos().projects.updateBrands(projectId, String(fd.get("brands") ?? "").split(/[,\n]/));
  revalidatePath(`/nichos/${projectId}`);
}

export async function evaluateAction(projectId: string, _: FormState, fd: FormData): Promise<FormState> {
  await guard("evaluateAction", "OPERATOR", [projectId, _, fd]);
  const view = await getNicheView(projectId);
  if (!view) return { message: "Nicho no encontrado." };
  const values = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
  const built = buildCandidateFromForm(values, {
    projectId, marketplace: view.project.marketplace as MarketplaceId, derived: view.build.signals,
  });
  if (!built.ok) return { errors: built.errors, message: "Revisa los campos marcados.", values };
  const result = evaluateCandidate(built.candidate, { evaluatedAt: new Date(), policy: await activePolicy() });
  const saved = await getRepos().evaluations.save({ input: built.candidate, result, projectId, triggeredBy: "web:manual" });
  revalidatePath("/");
  redirect(`/evaluaciones/${saved.id}`);
}
