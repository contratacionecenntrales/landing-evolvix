"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { createProjectAction, type FormState } from "./actions";

export function CreateNicheForm({ marketplaces }: { marketplaces: Array<{ id: string; label: string }> }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createProjectAction, undefined);
  return (
    <form action={action} className="grid gap-3 md:grid-cols-[2fr_1fr]">
      <Label>Nombre del nicho
        <Input name="name" placeholder="p. ej. Organizadores de cocina plegables" required />
        {state?.errors?.name ? <span className="text-critical">{state.errors.name}</span> : null}
      </Label>
      <Label>Marketplace principal
        <Select name="marketplace" defaultValue="AMAZON_US">
          {marketplaces.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </Select>
      </Label>
      <Label className="md:col-span-2">Marcas establecidas del nicho (opcional, separadas por comas)
        <Textarea name="brands" placeholder="Marca A, Marca B" className="min-h-12" />
      </Label>
      <div><Button type="submit" disabled={pending}>{pending ? "Creando…" : "Crear nicho"}</Button></div>
    </form>
  );
}
