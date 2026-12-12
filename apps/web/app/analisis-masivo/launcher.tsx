"use client";

import { useActionState } from "react";
import { Download, FileUp, Layers, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { pipelineBatchAction, sandboxBatchAction, uploadBatchAction, type BatchState } from "./actions";

/** Three ways in: an uploaded CSV, the SANDBOX batch, or the whole pipeline (latest evaluation of each product). */
export function Launcher({ sandbox }: { sandbox: boolean }) {
  const [state, upload, pending] = useActionState<BatchState, FormData>(uploadBatchAction, undefined);
  return (
    <div className="flex flex-col gap-4" data-testid="batch-launcher">
      <form action={upload} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-ink-2">
          Archivo CSV (una fila por candidato × marketplace)
          <input name="file" type="file" accept=".csv,text/csv" data-testid="batch-file"
            className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink file:mr-3 file:rounded file:border-0 file:bg-surface-2 file:px-2 file:py-1" />
        </label>
        <Button type="submit" disabled={pending} data-testid="batch-upload">
          {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <FileUp aria-hidden className="size-4" />} Analizar archivo
        </Button>
        <a href="/analisis-masivo/plantilla" className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm hover:bg-surface-2">
          <Download aria-hidden className="size-4" /> Plantilla CSV
        </a>
      </form>
      {state?.error && <p role="alert" className="text-sm text-critical" data-testid="batch-error">{state.error}</p>}
      <div className="flex flex-wrap gap-3">
        {sandbox && (
          <form action={sandboxBatchAction}>
            <Button variant="outline" type="submit" data-testid="batch-sandbox"><Layers aria-hidden className="size-4" /> Lote SANDBOX (60 candidatos)</Button>
          </form>
        )}
        <form action={pipelineBatchAction}>
          <Button variant="outline" type="submit" data-testid="batch-pipeline"><Layers aria-hidden className="size-4" /> Todo el pipeline</Button>
        </form>
      </div>
    </div>
  );
}
