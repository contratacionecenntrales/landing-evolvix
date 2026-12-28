"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { planStoreAction, type DirectorFormState } from "../actions";

const GROUPS: Array<{ label: string; items: Array<[string, string]> }> = [
  { label: "EE. UU.", items: [["AMAZON_US", "Amazon US"], ["WALMART_US", "Walmart US"], ["TIKTOK_US", "TikTok Shop US"]] },
  { label: "Unión Europea", items: [["AMAZON_DE", "Amazon DE"], ["AMAZON_FR", "Amazon FR"], ["AMAZON_IT", "Amazon IT"], ["AMAZON_ES", "Amazon ES"], ["AMAZON_PT", "Amazon.es · Portugal"], ["TIKTOK_DE", "TikTok DE"], ["TIKTOK_FR", "TikTok FR"], ["TIKTOK_IT", "TikTok IT"], ["TIKTOK_ES", "TikTok ES"]] },
  { label: "Reino Unido", items: [["AMAZON_UK", "Amazon UK"], ["TIKTOK_UK", "TikTok UK"]] },
];

/** `only` = the marketplaces of the market chosen in the switcher (a country store sells only there); null = all. */
export function StoreForm({ productEur, marketplaces, niche, niches, canEdit, only = null }: { productEur: number; marketplaces: string[]; niche: string | null; niches: string[]; canEdit: boolean; only?: readonly string[] | null }) {
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter(([id]) => !only || only.includes(id)) })).filter((g) => g.items.length);
  const [state, action, pending] = useActionState<DirectorFormState, FormData>(planStoreAction, { error: null });
  const lead = marketplaces[0] ?? "AMAZON_US";
  return (
    <form action={action} className="flex flex-col gap-4" data-testid="store-form">
      <fieldset disabled={!canEdit} className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs font-medium text-ink">Presupuesto de stock (€)
          <Input name="productEur" inputMode="decimal" defaultValue={String(productEur)} className="w-36" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink">Marketplace principal (recibe el stock)
          <select name="lead" defaultValue={lead} className="h-9 rounded-md border border-line bg-surface px-2 text-sm text-ink">
            {groups.flatMap((g) => g.items).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink">Nicho de la tienda
          <select name="niche" defaultValue={niche ?? ""} className="h-9 rounded-md border border-line bg-surface px-2 text-sm text-ink">
            <option value="">El Director elige el que mejor paga</option>
            {niches.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </fieldset>
      <fieldset disabled={!canEdit} className="grid gap-3 sm:grid-cols-3">
        {groups.map((g) => (
          <div key={g.label} className="rounded-lg border border-line bg-surface-2 p-3">
            <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-ink-2">{g.label}</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {g.items.map(([id, label]) => (
                <label key={id} className="flex items-center gap-1.5 text-sm text-ink">
                  <input type="checkbox" name="marketplaces" value={id} defaultChecked={marketplaces.includes(id)} />{label}
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || !canEdit} data-testid="store-submit">{pending ? "Planificando la tienda…" : "Planificar la tienda"}</Button>
        <p className="text-xs text-ink-2">{canEdit ? "El principal recibe el stock importado; los demás se comprueban producto a producto." : "Solo el propietario decide el dinero y los marketplaces."}</p>
      </div>
      {state.error ? <p role="alert" className="text-sm text-critical">{state.error}</p> : null}
    </form>
  );
}
