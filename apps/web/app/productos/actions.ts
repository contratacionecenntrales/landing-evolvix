"use server";

import { guard } from "@/lib/guard";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getOps, getQueue } from "@/lib/ops";

export type StudyState = { ok?: boolean; message?: string; error?: string } | undefined;

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

function refresh(productId?: string) {
  revalidatePath("/productos");
  revalidatePath("/operaciones");
  if (productId) revalidatePath(`/productos/${productId}`);
}

/** Cross-market Amazon study now (one product or all): inline without Redis, queued with REDIS_URL. */
export async function studyNowAction(_: StudyState, fd: FormData): Promise<StudyState> {
  await guard("studyNowAction", "OPERATOR", [_, fd]);
  const productId = fd.get("productId");
  const one = typeof productId === "string" && productId ? productId : undefined;
  try {
    const r = await (await getQueue()).enqueue("market-study", { trigger: "manual:CEO", ...(one ? { productIds: [one] } : {}) });
    refresh(one);
    if (r.mode === "queued") return { ok: true, message: `Estudio encolado (#${r.jobId}). El worker lo ejecutará en segundos.` };
    const s = r.result;
    if (s.products === 0) return { error: "Ningún producto tiene ASIN de referencia. Vincula uno para estudiarlo." };
    const viable = s.studies.reduce((a, x) => a + x.viable, 0);
    return {
      ok: true,
      message: `Estudio ${s.status === "SUCCEEDED" ? "completado" : s.status === "PARTIAL" ? "parcial" : "fallido"}: ${s.products} producto(s) × 6 marketplaces de Amazon · ${viable} mercados viables · ${s.apiCalls} llamadas.`,
    };
  } catch (e) {
    return { error: `No se pudo hacer el estudio: ${msg(e)}` };
  }
}

const asinSchema = z.object({
  productId: z.string().min(1),
  asin: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{10}$/, "Un ASIN tiene 10 caracteres alfanuméricos (p. ej. B0C7K2M4QX)."),
});

/** Link the product to a reference ASIN (own or the competitor to benchmark) and study it right away. */
export async function setAsinAction(_: StudyState, fd: FormData): Promise<StudyState> {
  await guard("setAsinAction", "OPERATOR", [_, fd]);
  const parsed = asinSchema.safeParse({ productId: fd.get("productId"), asin: fd.get("asin") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "ASIN no válido." };
  const { productId, asin } = parsed.data;
  await getOps().repos.ops.setReferenceAsin(productId, asin);
  const sub = new FormData();
  sub.set("productId", productId);
  const r = await studyNowAction(undefined, sub);
  return r?.error ? { error: `ASIN ${asin} vinculado, pero el estudio falló: ${r.error}` } : { ok: true, message: `ASIN ${asin} vinculado. ${r?.message ?? ""}` };
}
