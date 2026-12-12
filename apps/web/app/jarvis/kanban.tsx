"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { Check, CircleHelp, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { decideAction, decideOpportunityAction, type DecisionState, type OpportunityState } from "./actions";

export type Column = "APPROVE" | "MORE_DATA" | "DISCARD";

export type KanbanCard =
  | {
    kind: "opportunity"; id: string; column: Column; missionId: string; opportunityKey: string; name: string; imageUrl: string | null;
    score: number; confidence: string; signals: string[]; proposal: { action: Column; reason: string } | null;
    decision: { action: Column; decidedAt: string; projectId: string | null; projectName: string | null } | null;
  }
  | {
    kind: "product"; id: string; column: Column; productId: string; evaluationId: string; name: string; verdict: string; score: number;
    proposal: { action: Column; rationale: string; runId: string | null } | null;
  };

const COLUMNS: Array<{ id: Column; title: string; hint: string; tone: string }> = [
  { id: "APPROVE", title: "Aprobar", hint: "Pasa a la validación de 12 puntos o a sourcing", tone: "border-t-good" },
  { id: "MORE_DATA", title: "Más datos", hint: "Falta una fuente, una cifra o una segunda lectura", tone: "border-t-warning" },
  { id: "DISCARD", title: "Descartar", hint: "No compensa: queda en memoria por qué", tone: "border-t-critical" },
];
const PROPOSED: Record<Column, string> = { APPROVE: "validar", MORE_DATA: "más datos", DISCARD: "descartar" };
const DECIDED: Record<Column, string> = { APPROVE: "Aprobada", MORE_DATA: "Más datos", DISCARD: "Descartada" };

export function Kanban({ cards }: { cards: KanbanCard[] }) {
  return (
    <div className="grid gap-4 lg:grid-cols-3" data-testid="kanban">
      {COLUMNS.map((c) => {
        const list = cards.filter((x) => x.column === c.id);
        return (
          <section key={c.id} aria-labelledby={`col-${c.id}`} className={cn("flex flex-col gap-3 rounded-lg border border-line border-t-4 bg-surface-2/40 p-3", c.tone)} data-column={c.id}>
            <header>
              <h3 id={`col-${c.id}`} className="flex items-center justify-between text-sm font-semibold">{c.title}<span className="font-mono text-xs text-ink-2">{list.length}</span></h3>
              <p className="text-xs text-ink-2">{c.hint}</p>
            </header>
            {list.length ? list.map((card) => card.kind === "opportunity" ? <OpportunityCard key={card.id} card={card} /> : <ProductCard key={card.id} card={card} />)
              : <p className="text-xs text-ink-2">Vacío.</p>}
          </section>
        );
      })}
    </div>
  );
}

function Buttons({ current, pending, labels }: { current: Column | null; pending: boolean; labels: Record<Column, string> }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <Button type="submit" size="sm" name="action" value="APPROVE" disabled={pending || current === "APPROVE"}><Check aria-hidden className="size-3.5" />{labels.APPROVE}</Button>
      <Button type="submit" size="sm" variant="outline" name="action" value="MORE_DATA" disabled={pending || current === "MORE_DATA"}><CircleHelp aria-hidden className="size-3.5" />{labels.MORE_DATA}</Button>
      <Button type="submit" size="sm" variant="ghost" name="action" value="DISCARD" disabled={pending || current === "DISCARD"}><X aria-hidden className="size-3.5" />{labels.DISCARD}</Button>
    </div>
  );
}

function OpportunityCard({ card }: { card: Extract<KanbanCard, { kind: "opportunity" }> }) {
  const [state, action, pending] = useActionState<OpportunityState, FormData>(decideOpportunityAction, undefined);
  const decided = card.decision;
  return (
    <article className={cn("flex flex-col gap-2 rounded-md border border-line bg-surface p-3 text-xs", decided && "opacity-90")} data-testid="kanban-opportunity" data-decided={decided ? decided.action : ""}>
      <div className="flex items-start gap-2">
        {card.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.imageUrl} alt="" className="size-10 shrink-0 rounded bg-surface-2 object-cover" />
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 text-sm font-medium">{card.name}</div>
          <div className="text-ink-2">Enjambre · {Math.round(card.score * 100)}/100 · confianza {card.confidence}</div>
        </div>
      </div>
      {card.signals.length ? <div className="flex flex-wrap gap-1">{card.signals.map((s) => <Badge key={s} className="text-[10px]">{s}</Badge>)}</div> : null}
      {card.proposal ? <p><span className="font-medium">JARVIS propone {PROPOSED[card.proposal.action]}:</span> <span className="text-ink-2">{card.proposal.reason}</span></p> : null}
      {decided ? (
        <p className="text-good-text">
          Tu decisión: {DECIDED[decided.action]} · {new Date(decided.decidedAt).toLocaleDateString("es-ES", { timeZone: "Europe/Madrid" })}
          {decided.projectId ? <> · <Link className="underline" href={`/nichos/${decided.projectId}?prefill=${encodeURIComponent(`${card.missionId}:${card.opportunityKey}`)}#evaluar`}>validación de 12 puntos</Link></> : null}
        </p>
      ) : null}
      {state?.ok ? (
        <p role="status" className="text-good-text">{state.message} {state.href ? <Link className="underline" href={state.href}>Abrir la validación de 12 puntos →</Link> : null}</p>
      ) : (
        <form onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          fd.set("action", ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? "MORE_DATA");
          startTransition(() => action(fd));
        }}>
          <input type="hidden" name="missionId" value={card.missionId} />
          <input type="hidden" name="opportunityKey" value={card.opportunityKey} />
          <Buttons current={decided?.action ?? null} pending={pending} labels={{ APPROVE: "Aprobar", MORE_DATA: "Más datos", DISCARD: "Descartar" }} />
          {state?.error ? <p role="alert" className="mt-1 text-critical">{state.error}</p> : null}
        </form>
      )}
    </article>
  );
}

const TO_DECISION: Record<Column, "APPROVE" | "HOLD" | "REJECT"> = { APPROVE: "APPROVE", MORE_DATA: "HOLD", DISCARD: "REJECT" };

function ProductCard({ card }: { card: Extract<KanbanCard, { kind: "product" }> }) {
  const [state, action, pending] = useActionState<DecisionState, FormData>(decideAction, undefined);
  return (
    <article className="flex flex-col gap-2 rounded-md border border-line bg-surface p-3 text-xs" data-testid="kanban-product">
      <div className="flex items-start justify-between gap-2">
        <Link href={`/evaluaciones/${card.evaluationId}`} className="line-clamp-2 text-sm font-medium hover:underline">{card.name}</Link>
        <Badge className="shrink-0">{card.verdict} · {card.score.toLocaleString("es-ES", { maximumFractionDigits: 1 })}</Badge>
      </div>
      <div className="text-ink-2">Producto evaluado · pendiente de tu decisión</div>
      {card.proposal ? <p><span className="font-medium">JARVIS propone {card.proposal.action === "APPROVE" ? "aprobar" : card.proposal.action === "DISCARD" ? "rechazar" : "esperar"}:</span> <span className="text-ink-2">{card.proposal.rationale}</span></p>
        : <p className="text-ink-2">Sin propuesta de Jarvis: pídele que lo analice.</p>}
      {state?.ok ? <p role="status" className="text-good-text">{state.message}</p> : (
        <form onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const col = (((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? "MORE_DATA") as Column;
          fd.set("type", TO_DECISION[col]);
          startTransition(() => action(fd));
        }}>
          <input type="hidden" name="productId" value={card.productId} />
          <input type="hidden" name="evaluationId" value={card.evaluationId} />
          <input type="hidden" name="jarvisRunId" value={card.proposal?.runId ?? ""} />
          <input type="hidden" name="rationale" value={card.proposal?.rationale ?? "Decisión desde el Kanban del Command Center."} />
          <Buttons current={null} pending={pending} labels={{ APPROVE: "Aprobar", MORE_DATA: "En espera", DISCARD: "Rechazar" }} />
          {state?.error ? <p role="alert" className="mt-1 text-critical">{state.error}</p> : null}
        </form>
      )}
    </article>
  );
}
