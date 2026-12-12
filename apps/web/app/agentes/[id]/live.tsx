"use client";

import { useState, useTransition } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { retryAgentRunAction } from "../actions";

/** While the run is QUEUED or RUNNING the page re-reads the trace from the server every `everyMs`. */
export function RunAutoRefresh({ status, everyMs = 1500 }: { status: string; everyMs?: number }) {
  const active = status === "QUEUED" || status === "RUNNING";
  if (!active) return null;
  return (
    <p data-testid="run-live" className="flex items-center gap-2 text-xs text-ink-2">
      <span aria-hidden className="size-2 animate-pulse rounded-full bg-accent" />
      <AutoRefresh active everyMs={everyMs} />
      {status === "QUEUED" ? "En cola: el worker la tomará en cuanto quede un hueco. Esta página se actualiza sola." : "Trabajando: la traza aparece aquí en directo."}
    </p>
  );
}

/** Relaunch a finished run (same agent, task and evaluation) as a new queued run. */
export function RetryRunButton({ runId }: { runId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      <button
        type="button" data-testid="run-retry" disabled={pending}
        onClick={() => start(async () => { const r = await retryAgentRunAction(runId); if (r?.error) setError(r.error); })}
        className="rounded-md border border-line px-2.5 py-1 text-xs hover:bg-surface-2 disabled:opacity-50"
      >{pending ? "Encolando…" : "Reintentar"}</button>
      {error ? <span className="text-xs text-critical">{error}</span> : null}
    </span>
  );
}
