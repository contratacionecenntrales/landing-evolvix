"use client";

import { startTransition, useActionState } from "react";
import { LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { loginAction, type LoginState } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, undefined);
  return (
    <form
      className="flex flex-col gap-3"
      data-testid="login"
      onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}
    >
      <input type="hidden" name="next" value={next} />
      <Label>
        Correo <span className="font-normal text-ink-2">(vacío = contraseña compartida del equipo)</span>
        <Input name="email" type="email" autoComplete="username" autoFocus />
      </Label>
      <Label>
        Contraseña
        <Input name="password" type="password" autoComplete="current-password" required />
      </Label>
      {state?.error ? <p role="alert" className="text-xs text-critical">{state.error}</p> : null}
      <Button type="submit" disabled={pending}><LockKeyhole aria-hidden className="size-4" />{pending ? "Entrando…" : "Entrar"}</Button>
    </form>
  );
}
