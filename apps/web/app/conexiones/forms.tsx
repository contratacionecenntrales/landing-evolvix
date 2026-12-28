"use client";

import { startTransition, useActionState } from "react";
import { PlugZap, ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { probeAction, probeAllAction, readinessAction, readinessAllAction, type ProbeState } from "./actions";

function Result({ state }: { state: ProbeState }) {
  if (!state) return null;
  if (state.error) return <p role="alert" className="text-xs text-critical">{state.error}</p>;
  const cls = state.ok === true ? "text-good-text" : state.ok === false ? "text-critical" : "text-ink-2";
  return <p role="status" className={`text-xs ${cls}`}>{state.message}</p>;
}

export function ProbeForm({ connectionKey, disabled }: { connectionKey: string; disabled?: boolean }) {
  const [state, action, pending] = useActionState<ProbeState>(probeAction.bind(null, connectionKey), undefined);
  return (
    <form className="flex flex-col items-end gap-1" data-testid="probe" data-key={connectionKey} onSubmit={(e) => { e.preventDefault(); startTransition(() => action()); }}>
      <Button type="submit" size="sm" variant="outline" disabled={pending || disabled}><PlugZap aria-hidden className="size-3.5" />{pending ? "Probando…" : "Probar conexión"}</Button>
      <Result state={state} />
    </form>
  );
}

export function ProbeAllForm() {
  const [state, action, pending] = useActionState<ProbeState>(probeAllAction, undefined);
  return (
    <form className="flex flex-col items-end gap-1" data-testid="probe-all" onSubmit={(e) => { e.preventDefault(); startTransition(() => action()); }}>
      <Button type="submit" size="sm" disabled={pending}><PlugZap aria-hidden className="size-3.5" />{pending ? "Probando todas…" : "Probar todas"}</Button>
      <Result state={state} />
    </form>
  );
}

export function ReadinessForm({ connectionKey, disabled }: { connectionKey: string; disabled?: boolean }) {
  const [state, action, pending] = useActionState<ProbeState>(readinessAction.bind(null, connectionKey), undefined);
  return (
    <form className="flex flex-col items-end gap-1" data-testid="readiness-check" data-key={connectionKey} onSubmit={(e) => { e.preventDefault(); startTransition(() => action()); }}>
      <Button type="submit" size="sm" variant="outline" disabled={pending || disabled}><ScanSearch aria-hidden className="size-3.5" />{pending ? "Comprobando…" : "Comprobar datos"}</Button>
      <Result state={state} />
    </form>
  );
}

export function ReadinessAllForm() {
  const [state, action, pending] = useActionState<ProbeState>(readinessAllAction, undefined);
  return (
    <form className="flex flex-col items-end gap-1" data-testid="readiness-all" onSubmit={(e) => { e.preventDefault(); startTransition(() => action()); }}>
      <Button type="submit" size="sm" variant="outline" disabled={pending}><ScanSearch aria-hidden className="size-3.5" />{pending ? "Comprobando datos…" : "Comprobar arranque"}</Button>
      <Result state={state} />
    </form>
  );
}
