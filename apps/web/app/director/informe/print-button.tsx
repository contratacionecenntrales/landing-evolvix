"use client";
import { Printer } from "lucide-react";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm font-medium hover:bg-surface-2 print:hidden">
      <Printer aria-hidden className="size-4" />Imprimir o guardar en PDF
    </button>
  );
}
