"use client";

import { useActionState, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { recordReplyAction, type ReplyFormState } from "./actions";

export function CopyButton({ text, label = "Copiar mensaje" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button type="button" variant="outline" size="sm" data-testid="copy-rfq"
      onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1600); }); }}>
      {done ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}{done ? "Copiado" : label}
    </Button>
  );
}

export function ReplyForm({ threadId }: { threadId: string }) {
  const [state, action, pending] = useActionState<ReplyFormState, FormData>(recordReplyAction.bind(null, threadId), { error: null, done: null });
  return (
    <form action={action} className="flex flex-col gap-2" data-testid="reply-form">
      <textarea name="reply" rows={3} required placeholder="Pega aquí la respuesta del proveedor (inglés o chino traducido). El agente lee precio, MOQ, plazo y muestra solo si vienen con su unidad."
        className="w-full rounded-lg border border-line bg-surface-2/70 p-2 text-xs outline-none focus:border-accent" />
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Leyendo…" : "Guardar respuesta"}</Button>
        {state.error ? <span className="text-xs text-critical">{state.error}</span> : null}
        {state.done ? <span className="text-xs text-good-text" data-testid="reply-done">{state.done}</span> : null}
      </div>
    </form>
  );
}
