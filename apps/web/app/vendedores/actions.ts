"use server";

import { redirect } from "next/navigation";
import { guard } from "@/lib/guard";
import { getSellerIntel } from "@/lib/sellers";

/** Re-reads every seller now (Xray uploads, Meta ads, TikTok Shop and the latest catalog scan). */
export async function runSellerIntelAction(): Promise<void> {
  await guard("runSellerIntelAction", "OPERATOR", []);
  await getSellerIntel().run("web");
  redirect("/vendedores");
}
