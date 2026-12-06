"use client";

import { startTransition, useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label, Select, Textarea } from "@/components/ui/input";
import { runAgentAction, type AgentFormState } from "@/app/agentes/actions";

export interface LauncherAgent { kind: string; name: string; role: string; defaultObjective: string; tools: string[] }

interface Props {
  evaluationId: string;
  agents: LauncherAgent[];
  defaults: { reviews: string; quotes: string };
  hasKeywords: boolean;
}

export function AgentLauncher({ evaluationId, agents, defaults, hasKeywords }: Props) {
  const [state, action, pending] = useActionState<AgentFormState, FormData>(runAgentAction.bind(null, evaluationId), undefined);
  const vals = state?.values;
  const [agent, setAgent] = useState(vals?.agent ?? agents[0]!.kind);
  const current = agents.find((a) => a.kind === agent) ?? agents[0]!;
  const [objective, setObjective] = useState(vals?.objective ?? current.defaultObjective);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Label>Agente
          <Select name="agent" value={agent} onChange={(e) => {
            const next = agents.find((a) => a.kind === e.target.value)!;
            if (objective === current.defaultObjective) setObjective(next.defaultObjective);
            setAgent(next.kind);
          }}>
            {agents.map((a) => <option key={a.kind} value={a.kind}>{a.name} — {a.role}</option>)}
          </Select>
          <span className="font-normal">Herramientas: {current.tools.join(", ")}</span>
        </Label>
        <Label className="md:col-span-2">Tarea
          <Textarea name="objective" value={objective} onChange={(e) => setObjective(e.target.value)} rows={3} />
        </Label>
      </div>
      {!hasKeywords ? <p className="text-xs text-ink-2">Este nicho no tiene Cerebro/Magnet activos: Listing y Media Buyer trabajarán solo con las keywords de la evaluación o no podrán entregar.</p> : null}
      <details className="rounded-lg border border-line p-3 text-sm">
        <summary className="cursor-pointer font-medium">Datos adicionales: reseñas de la competencia y cotizaciones (se guardan en el producto; Jarvis las reutiliza)</summary>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          <Label>Reseñas (una por línea: estrellas; texto)
            <Textarea name="reviews" defaultValue={vals?.reviews ?? defaults.reviews} rows={8} placeholder="1; The lids leak every time…" />
          </Label>
          <Label>Cotizaciones (proveedor; coste USD; FOB|EXW|DDP; MOQ; días fabricación[; días tránsito DDP])
            <Textarea name="quotes" defaultValue={vals?.quotes ?? defaults.quotes} rows={8} placeholder="Ningbo HomeWare; 3.10; FOB; 1000; 20" />
          </Label>
        </div>
      </details>
      {state?.error ? <p role="alert" className="text-sm text-critical">{state.error}</p> : null}
      <div><Button type="submit" disabled={pending}>{pending ? "El agente está trabajando…" : `Enviar a ${current.name}`}</Button></div>
    </form>
  );
}
