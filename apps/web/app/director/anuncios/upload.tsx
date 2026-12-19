"use client";

import { useActionState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadAdResultsAction, type AdBrainState } from "./actions";

export function ResultsUpload({ roundId }: { roundId: string }) {
  const [state, action, pending] = useActionState<AdBrainState, FormData>(uploadAdResultsAction.bind(null, roundId), { error: null });
  return (
    <form action={action} className="flex flex-wrap items-end gap-3" data-testid="ads-upload">
      <label className="flex flex-col gap-1 text-xs text-ink-2">
        Export de Meta Ads Manager o TikTok Ads Manager (CSV, nivel de anuncio)
        <input name="file" type="file" accept=".csv,text/csv" data-testid="ads-file"
          className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink file:mr-3 file:rounded file:border-0 file:bg-surface-2 file:px-2 file:py-1" />
      </label>
      <Button type="submit" disabled={pending} data-testid="ads-upload-submit">
        {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <FileUp aria-hidden className="size-4" />} Leer resultados
      </Button>
      {state.error ? <p role="alert" className="w-full text-sm text-critical" data-testid="ads-error">{state.error}</p> : null}
      {state.info ? <p className="w-full text-sm text-good-text" data-testid="ads-info">{state.info}</p> : null}
    </form>
  );
}
