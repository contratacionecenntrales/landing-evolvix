import "server-only";
import { createConnectionsRuntime, type ConnectionsRuntime } from "@evolvix/db";

let rt: ConnectionsRuntime | undefined;

/** Conexiones over Postgres: status from variable names, persisted read-only checks. */
export function getConnections(): ConnectionsRuntime {
  rt ??= createConnectionsRuntime();
  return rt;
}
