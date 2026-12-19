import { describe, expect, it } from "vitest";
import { pooled } from "../src/client.js";

describe("pool de conexiones por proceso", () => {
  it("EVOLVIX_DB_POOL pasa a connection_limit sin pisar el de la URL", () => {
    expect(pooled({ DATABASE_URL: "postgresql://u:p@db:5432/evolvix", EVOLVIX_DB_POOL: "16" })).toEqual({ datasourceUrl: "postgresql://u:p@db:5432/evolvix?connection_limit=16" });
    expect(pooled({ DATABASE_URL: "postgresql://u:p@db:5432/evolvix?sslmode=require", EVOLVIX_DB_POOL: "8" }).datasourceUrl).toMatch(/sslmode=require&connection_limit=8$/);
    expect(pooled({ DATABASE_URL: "postgresql://u:p@db/e?connection_limit=3", EVOLVIX_DB_POOL: "8" })).toEqual({});
    expect(pooled({ DATABASE_URL: "postgresql://u:p@db/e", EVOLVIX_DB_POOL: "" })).toEqual({});
    expect(pooled({ EVOLVIX_DB_POOL: "8" })).toEqual({});
  });
});
