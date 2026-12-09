"use client";

import { useActionState, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileUp, XCircle } from "lucide-react";
import type { Helium10Report } from "@evolvix/connectors";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { UploadOutcome } from "@/lib/niche";
import { uploadAction } from "../actions";

export interface SlotProps {
  projectId: string;
  report: Helium10Report;
  label: string;
  description: string;
  owner: { name: string; role: string };
  active: null | { fileName: string | null; rowsOk: number; rowsRejected: number; finishedAt: string | null; warnings: string[]; numberLocale: string | null };
  lastError: string | null;
}

/** One upload box per Helium 10 report; the server refuses files that belong to another slot. */
export function UploadSlot({ projectId, report, label, description, owner, active, lastError }: SlotProps) {
  const [state, action, pending] = useActionState<UploadOutcome | undefined, FormData>(
    uploadAction.bind(null, projectId, report), undefined,
  );
  const [dragging, setDragging] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const error = state && !state.ok ? state.error : !state && lastError ? lastError : null;

  return (
    <form
      ref={formRef} action={action}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault(); setDragging(false);
        const file = e.dataTransfer.files[0];
        if (file && inputRef.current) {
          const dt = new DataTransfer(); dt.items.add(file);
          inputRef.current.files = dt.files;
          formRef.current?.requestSubmit();
        }
      }}
      className={cn("flex flex-col gap-3 rounded-xl border border-dashed border-line bg-surface p-4 transition-colors", dragging && "border-accent bg-surface-2")}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">{label}</div>
          <div className="text-xs text-ink-2">{description}</div>
        </div>
        <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-xs" title={owner.role}>Responsable: {owner.name}</span>
      </div>

      {active ? (
        <div className="flex items-start gap-2 text-xs">
          <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" style={{ color: "var(--good)" }} />
          <div>
            <div><span className="font-medium">{active.fileName}</span> · {active.rowsOk} filas válidas
              {active.rowsRejected > 0 ? ` · ${active.rowsRejected} rechazadas` : ""}{active.numberLocale ? ` · formato ${active.numberLocale}` : ""}</div>
            {active.warnings.slice(0, 3).map((w) => <div key={w} className="text-ink-2">{w}</div>)}
          </div>
        </div>
      ) : (
        <div className="text-xs text-ink-2">Sin archivo. Arrastra aquí el CSV/JSON exportado de {label}.</div>
      )}

      {state?.ok ? (
        <div className="flex items-start gap-2 text-xs" role="status">
          <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" style={{ color: "var(--good)" }} />
          Importado: {state.rowsOk} filas{state.rowsRejected ? `, ${state.rowsRejected} rechazadas` : ""}. Entregado a {owner.name}.
          {state.competitorAlerts ? <> Vigilancia de competidores: {state.competitorAlerts} alerta(s) nueva(s) (ver <a className="underline" href="/alertas">Alertas</a>).</> : null}
        </div>
      ) : null}
      {error ? (
        <div className="flex items-start gap-2 text-xs" role="alert">
          <XCircle aria-hidden className="mt-0.5 size-4 shrink-0" style={{ color: "var(--critical)" }} />
          <span>Último intento rechazado: {error}</span>
        </div>
      ) : null}
      {active && active.rowsRejected > 0 ? (
        <div className="flex items-start gap-2 text-xs">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" style={{ color: "var(--warning)" }} />
          Hay filas con datos inválidos; se han excluido del análisis.
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <input ref={inputRef} type="file" name="file" accept=".csv,.json,.tsv,text/csv,application/json" className="sr-only" id={`file-${report}`}
          onChange={() => formRef.current?.requestSubmit()} />
        <label htmlFor={`file-${report}`}
          className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border border-line px-3 text-xs font-medium hover:bg-surface-2">
          <FileUp aria-hidden className="size-4" /> {active ? "Reemplazar archivo" : "Elegir archivo"}
        </label>
        {pending ? <span className="text-xs text-ink-2">Procesando…</span> : null}
        <Button type="submit" size="sm" variant="ghost" className="sr-only">Subir</Button>
      </div>
    </form>
  );
}
