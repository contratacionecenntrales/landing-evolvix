"use client";

import { useActionState } from "react";
import { ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { startScanAction, type ScanFormState } from "./actions";

const GROUPS: Array<{ label: string; items: Array<[string, string]> }> = [
  { label: "EE. UU.", items: [["AMAZON_US", "Amazon US"], ["WALMART_US", "Walmart"], ["EBAY_US", "eBay"], ["ETSY_US", "Etsy"], ["TIKTOK_US", "TikTok Shop"]] },
  { label: "Europa", items: [["AMAZON_UK", "Amazon UK"], ["AMAZON_DE", "Amazon DE"], ["AMAZON_FR", "Amazon FR"], ["AMAZON_IT", "Amazon IT"], ["AMAZON_ES", "Amazon ES"]] },
  { label: "Origen (China)", items: [["TEMU_US", "Temu"], ["ALIEXPRESS_US", "AliExpress"]] },
];

export function ScanForm({ defaultKeywords, sandbox, disabled }: { defaultKeywords: string; sandbox: boolean; disabled: boolean }) {
  const [state, action, pending] = useActionState<ScanFormState, FormData>(startScanAction, { error: null });
  return (
    <form action={action} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]" data-testid="scan-form">
      <div className="flex flex-col gap-2">
        <label htmlFor="keywords" className="text-[12.5px] font-medium text-ink">Palabras clave (una por línea o separadas por comas, hasta 10)</label>
        <textarea id="keywords" name="keywords" rows={4} defaultValue={defaultKeywords} required
          className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-[13px] text-ink" />
        {sandbox ? <p className="text-[12px] text-ink-2">Modo SANDBOX: solo hay grabaciones de «pet accessories» y «kitchen gadgets». En LIVE barre lo que escribas.</p> : null}
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-[12.5px] font-medium text-ink">Marketplaces</legend>
        {GROUPS.map((g) => (
          <div key={g.label} className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="w-28 shrink-0 text-[12px] text-ink-2">{g.label}</span>
            {g.items.map(([id, label]) => (
              <label key={id} className="inline-flex items-center gap-1.5 text-[13px] text-ink">
                <input type="checkbox" name="mp" value={id} defaultChecked className="size-3.5 accent-[var(--primary)]" />{label}
              </label>
            ))}
          </div>
        ))}
        <div className="mt-1 flex items-center gap-3">
          <Button type="submit" disabled={pending || disabled} data-testid="scan-start">
            <ScanSearch aria-hidden />{pending ? "Lanzando…" : disabled ? "Hay un barrido en curso" : "Barrer y analizar"}
          </Button>
          {state.error ? <span className="text-[12.5px] text-critical" role="alert">{state.error}</span> : null}
        </div>
      </fieldset>
    </form>
  );
}
