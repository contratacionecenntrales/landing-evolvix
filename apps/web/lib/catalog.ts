import "server-only";
import { createCatalogRuntime } from "@evolvix/db";

type CatalogRuntime = ReturnType<typeof createCatalogRuntime>;
let rt: CatalogRuntime | undefined;

/** Escáner de catálogo over Postgres (the sweep runs detached in this process). */
export function getCatalog(): CatalogRuntime {
  rt ??= createCatalogRuntime({ runner: "web" });
  return rt;
}
