"use client";

import { startTransition, useActionState } from "react";
import { CalendarClock, Check, CheckCheck, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { alertAction, briefingNowAction, syncNowAction, watchNowAction, type OpsState } from "./actions";

function Status({ state }: { state: OpsState }) {
  if (state?.error) return <p role="alert" className="text-xs text-critical">{state.error}</p>;
  if (state?.ok) return <p role="status" className="text-xs text-good-text">{state.message}</p>;
  return null;
}

export function SyncNowForm({ productId, label = "Sincronizar ahora" }: { productId?: string; label?: string }) {
  const [state, action, pending] = useActionState<OpsState, FormData>(syncNowAction, undefined);
  return (
    <form className="flex flex-col gap-1" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}>
      {productId ? <input type="hidden" name="productId" value={productId} /> : null}
      <Button type="submit" size="sm" disabled={pending}><RefreshCw aria-hidden className={`size-3.5 ${pending ? "animate-spin" : ""}`} />{pending ? "Sincronizando…" : label}</Button>
      <Status state={state} />
    </form>
  );
}

export function BriefingNowForm() {
  const [state, action, pending] = useActionState<OpsState>(briefingNowAction, undefined);
  return (
    <form className="flex flex-col gap-1" onSubmit={(e) => { e.preventDefault(); startTransition(() => action()); }}>
      <Button type="submit" size="sm" variant="outline" disabled={pending}><CalendarClock aria-hidden className="size-3.5" />{pending ? "Generando…" : "Generar briefing ahora"}</Button>
      <Status state={state} />
    </form>
  );
}

export function WatchNowForm({ variant = "outline" }: { variant?: "outline" | "default" }) {
  const [state, action, pending] = useActionState<OpsState>(watchNowAction, undefined);
  return (
    <form className="flex flex-col gap-1" data-testid="watch-now" onSubmit={(e) => { e.preventDefault(); startTransition(() => action()); }}>
      <Button type="submit" size="sm" variant={variant} disabled={pending}><ShieldAlert aria-hidden className="size-3.5" />{pending ? "Vigilando…" : "Vigilar cartera ahora"}</Button>
      <Status state={state} />
    </form>
  );
}

export function AlertActions({ id, status }: { id: string; status: string }) {
  const [state, action, pending] = useActionState<OpsState, FormData>(alertAction, undefined);
  if (state?.ok) return <p role="status" className="text-xs text-good-text">{state.message}</p>;
  return (
    <form
      className="flex flex-col items-end gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set("op", ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? "ACKNOWLEDGED");
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="id" value={id} />
      <div className="flex gap-1">
        {status === "OPEN" ? <Button type="submit" size="sm" variant="ghost" name="op" value="ACKNOWLEDGED" disabled={pending}><Check aria-hidden className="size-3.5" />Vista</Button> : null}
        <Button type="submit" size="sm" variant="outline" name="op" value="RESOLVED" disabled={pending}><CheckCheck aria-hidden className="size-3.5" />Resolver</Button>
      </div>
      <Status state={state} />
    </form>
  );
}
