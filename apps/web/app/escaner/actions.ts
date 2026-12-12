"use server";

import { redirect } from "next/navigation";
import { CATALOG_MARKETPLACES, type CatalogMarketplace } from "@evolvix/intelligence";
import { CatalogScanInputError, parseKeywords } from "@evolvix/db";
import { guard } from "@/lib/guard";
import { getCatalog } from "@/lib/catalog";

export interface ScanFormState { error: string | null }

/** Launches a sweep: every keyword in every marketplace marked; the analysis runs detached and the room follows it. */
export async function startScanAction(_prev: ScanFormState, form: FormData): Promise<ScanFormState> {
  const raw = String(form.get("keywords") ?? "");
  const marketplaces = form.getAll("mp").map(String).filter((m): m is CatalogMarketplace => (CATALOG_MARKETPLACES as string[]).includes(m));
  const user = await guard("startScanAction", "OPERATOR", [raw, marketplaces.join(",")]);
  let scanId: string;
  try {
    const keywords = parseKeywords(raw);
    if (!marketplaces.length) return { error: "Marca al menos un marketplace." };
    ({ scanId } = await getCatalog().start({ keywords, marketplaces, trigger: "web", createdBy: user.name }));
  } catch (e) {
    if (e instanceof CatalogScanInputError) return { error: e.message };
    throw e;
  }
  redirect(`/escaner?scan=${scanId}`);
}
