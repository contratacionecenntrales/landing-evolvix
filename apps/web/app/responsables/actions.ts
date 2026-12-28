"use server";

import { guard } from "@/lib/guard";
import { revalidatePath } from "next/cache";
import { getHeads } from "@/lib/heads";

/** A round of the heads' table now (the worker does one every hour, 24/7). */
export async function headsRoundAction(): Promise<void> {
  await guard("headsRoundAction", "OPERATOR", []);
  await getHeads().round("web");
  revalidatePath("/responsables");
}
