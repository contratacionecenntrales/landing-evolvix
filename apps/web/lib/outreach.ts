import "server-only";
import { createOutreachRuntime, type OutreachRuntime } from "@evolvix/db";

let rt: OutreachRuntime | undefined;

/** Agente de Contacto con Proveedores over Postgres. */
export function getOutreach(): OutreachRuntime {
  rt ??= createOutreachRuntime();
  return rt;
}
