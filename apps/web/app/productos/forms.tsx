"use client";

import { startTransition, useActionState, useState } from "react";
import { Globe2, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setAsinAction, studyNowAction, type StudyState } from "./actions";

function Status({ state }: { state: StudyState }) {
  if (state?.error) return <p role="alert" className="text-xs text-critical">{state.error}</p>;
  if (state?.ok) return <p role="status" className="text-xs text-good-text">{state.message}</p>;
  return null;
}

export function StudyNowForm({ productId, label = "Estudio de mercado ahora" }: { productId?: string; label?: string }) {
  const [state, action, pending] = useActionState<StudyState, FormData>(studyNowAction, undefined);
  return (
    <form className="flex flex-col gap-1" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}>
      {productId ? <input type="hidden" name="productId" value={productId} /> : null}
      <Button type="submit" size="sm" disabled={pending}><Globe2 aria-hidden className={`size-3.5 ${pending ? "animate-pulse" : ""}`} />{pending ? "Consultando 6 marketplaces…" : label}</Button>
      <Status state={state} />
    </form>
  );
}

export function AsinForm({ productId, current }: { productId: string; current: string | null }) {
  const [state, action, pending] = useActionState<StudyState, FormData>(setAsinAction, undefined);
  return (
    <form className="flex flex-col gap-1" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}>
      <input type="hidden" name="productId" value={productId} />
      <label htmlFor={`asin-${productId}`} className="text-xs text-ink-2">ASIN de referencia (propio o del competidor a comparar)</label>
      <div className="flex gap-2">
        <Input id={`asin-${productId}`} name="asin" defaultValue={current ?? ""} placeholder="B0XXXXXXXX" maxLength={10} className="w-36 uppercase tabular" />
        <Button type="submit" size="sm" variant="outline" disabled={pending}><Link2 aria-hidden className="size-3.5" />{pending ? "Estudiando…" : current ? "Cambiar y estudiar" : "Vincular y estudiar"}</Button>
      </div>
      <Status state={state} />
    </form>
  );
}

export interface GalleryImage { variant: string; url: string; width: number; height: number }

/** Catalog images: large view + thumbnails. */
export function Gallery({ images, alt }: { images: GalleryImage[]; alt: string }) {
  const [i, setI] = useState(0);
  const current = images[i] ?? images[0];
  if (!current) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="gallery">
      {/* eslint-disable-next-line @next/next/no-img-element -- catalog images come from the marketplace CDN */}
      <img src={current.url} alt={`${alt} — imagen ${current.variant}`} width={current.width} height={current.height} className="aspect-square w-full rounded-lg border border-line bg-white object-contain" />
      <div className="flex gap-2">
        {images.map((img, k) => (
          <button key={img.url} type="button" onClick={() => setI(k)} aria-label={`Ver imagen ${img.variant}`} aria-pressed={k === i}
            className={`size-16 overflow-hidden rounded-md border bg-white ${k === i ? "border-ink" : "border-line"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img.url} alt="" className="size-full object-contain" />
          </button>
        ))}
      </div>
    </div>
  );
}
