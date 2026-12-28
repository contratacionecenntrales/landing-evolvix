"use client";

import { startTransition, useActionState } from "react";
import { Check, Pause, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { decideAction, type DecisionState } from "./actions";

interface Props {
  productId: string;
  evaluationId: string | null;
  jarvisRunId: string | null;
  /** Prefilled rationale (Jarvis's proposal), editable. */
  rationale?: string;
  compact?: boolean;
}

/** Approve / reject / hold — the CEO's decision, with its rationale. */
export function DecisionForm({ productId, evaluationId, jarvisRunId, rationale, compact }: Props) {
  const [state, action, pending] = useActionState<DecisionState, FormData>(decideAction, undefined);
  if (state?.ok) return <p role="status" className="text-sm text-good-text">{state.message}</p>;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set("type", ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? "HOLD");
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="evaluationId" value={evaluationId ?? ""} />
      <input type="hidden" name="jarvisRunId" value={jarvisRunId ?? ""} />
      <Textarea name="rationale" aria-label="Motivo de la decisión" defaultValue={rationale ?? ""} placeholder="Motivo de tu decisión" className={compact ? "min-h-14 text-xs" : ""} />
      {state?.error ? <p role="alert" className="text-xs text-critical">{state.error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" name="type" value="APPROVE" disabled={pending}><Check aria-hidden className="size-3.5" />Aprobar</Button>
        <Button type="submit" size="sm" variant="outline" name="type" value="REJECT" disabled={pending}><X aria-hidden className="size-3.5" />Rechazar</Button>
        <Button type="submit" size="sm" variant="ghost" name="type" value="HOLD" disabled={pending}><Pause aria-hidden className="size-3.5" />En espera</Button>
      </div>
    </form>
  );
}
