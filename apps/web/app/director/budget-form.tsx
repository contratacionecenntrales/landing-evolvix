"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { planDirectorAction, type DirectorFormState } from "./actions";

export function BudgetForm({ productEur, ppcCapEur, includeLaunchExtras, maxLossEur }: { productEur: number; ppcCapEur: number | null; includeLaunchExtras: boolean; maxLossEur: number | null }) {
  const [state, action, pending] = useActionState<DirectorFormState, FormData>(planDirectorAction, { error: null });
  return (
    <form action={action} className="flex flex-wrap items-end gap-3" data-testid="director-budget">
      <label className="flex flex-col gap-1 text-xs font-medium">Presupuesto de producto (€)
        <Input name="productEur" inputMode="decimal" defaultValue={String(productEur)} className="w-36" required />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium">Tope de PPC (€, opcional)
        <Input name="ppcCapEur" inputMode="decimal" defaultValue={ppcCapEur === null ? "" : String(ppcCapEur)} placeholder="lo calcula el Director" className="w-44" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium">Pérdida máxima aceptable (€, opcional)
        <Input name="maxLossEur" inputMode="decimal" defaultValue={maxLossEur === null ? "" : String(maxLossEur)} placeholder="20 % del presupuesto" className="w-48" data-testid="director-max-loss" />
      </label>
      <label className="flex items-center gap-2 pb-2 text-xs">
        <input type="checkbox" name="includeLaunchExtras" defaultChecked={includeLaunchExtras} />Incluir fotos y registro de marca
      </label>
      <Button type="submit" disabled={pending}>{pending ? "Planificando…" : "Planificar con este presupuesto"}</Button>
      {state.error ? <p role="alert" className="w-full text-sm text-critical">{state.error}</p> : null}
    </form>
  );
}
