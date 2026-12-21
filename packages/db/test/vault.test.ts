import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createMaintenanceRuntime, createVaultRuntime, decryptValue, encryptValue, vaultKey } from "../src/index.js";

const url = process.env.TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasources: { db: { url } } }) : undefined;
const NAMES = ["WALMART_CLIENT_ID", "WALMART_CLIENT_SECRET", "EVOLVIX_LLM_MODEL"];

describe("vault crypto", () => {
  it("AES-256-GCM round trip with a fresh IV; a wrong key or a touched ciphertext fails", () => {
    const k = vaultKey({ EVOLVIX_VAULT_KEY: "k".repeat(40), EVOLVIX_MODE: "LIVE" })!;
    expect(k.source).toBe("EVOLVIX_VAULT_KEY");
    const a = encryptValue(k.key, "sk-live-secret");
    const b = encryptValue(k.key, "sk-live-secret");
    expect(a.ciphertext).not.toBe(b.ciphertext);
    expect(a.ciphertext).not.toContain("secret");
    expect(decryptValue(k.key, a)).toBe("sk-live-secret");
    const other = vaultKey({ EVOLVIX_VAULT_KEY: "z".repeat(40) })!;
    expect(() => decryptValue(other.key, a)).toThrow();
    expect(() => decryptValue(k.key, { ...a, ciphertext: Buffer.from("tampered!").toString("base64") })).toThrow();
    // LIVE without a usable key: nothing can be saved; SANDBOX falls back to the development key
    expect(vaultKey({ EVOLVIX_MODE: "LIVE", EVOLVIX_SESSION_SECRET: "short" })).toBeNull();
    expect(vaultKey({})!.source).toBe("DESARROLLO");
  });
});

describe.skipIf(!url)("Panel de claves y mantenimiento (PostgreSQL integration)", () => {
  afterAll(async () => {
    await db!.credential.deleteMany({ where: { name: { in: NAMES } } });
    await db!.maintenanceRun.deleteMany({ where: { trigger: "test-vault" } });
    await db!.connectionCheck.deleteMany({ where: { trigger: { startsWith: "maintenance:" }, key: "WALMART" } });
    await db?.$disconnect();
  });

  it("stores encrypted, applies over the server's environment, never shows a secret, and the crew checks the change", { timeout: 60_000 }, async () => {
    await db!.credential.deleteMany({ where: { name: { in: NAMES } } });
    const env: Record<string, string | undefined> = { EVOLVIX_MODE: "SANDBOX", EVOLVIX_VAULT_KEY: "v".repeat(48), EVOLVIX_LLM_MODEL: "server-model" };
    const vault = createVaultRuntime({ db: db!, env });
    await expect(vault.set("DATABASE_URL", "postgresql://evil", "Test")).rejects.toThrow(/no se puede cambiar/);

    await vault.set("WALMART_CLIENT_ID", "wm-client-123", "Test");
    await vault.set("WALMART_CLIENT_SECRET", "wm-secret-456", "Test");
    await vault.set("EVOLVIX_LLM_MODEL", "panel-model", "Test");
    const row = await db!.credential.findUniqueOrThrow({ where: { name: "WALMART_CLIENT_SECRET" } });
    expect(row.ciphertext).not.toContain("wm-secret");
    expect(row).toMatchObject({ secret: true, updatedBy: "Test" });
    // applied in place: every runtime holding this env object reads the panel's values
    expect(env.WALMART_CLIENT_SECRET).toBe("wm-secret-456");
    expect(env.EVOLVIX_LLM_MODEL).toBe("panel-model");

    const list = await vault.list();
    const get = (n: string) => list.find((c) => c.name === n)!;
    expect(get("WALMART_CLIENT_SECRET")).toMatchObject({ source: "PANEL", preview: null });
    expect(get("EVOLVIX_LLM_MODEL")).toMatchObject({ source: "PANEL", preview: "panel-model", overridesServer: true });
    expect(JSON.stringify(list)).not.toContain("wm-secret-456");
    expect(JSON.stringify(list)).not.toContain("wm-client-123");

    // removing the panel value brings the server's back
    await vault.remove("EVOLVIX_LLM_MODEL");
    expect(env.EVOLVIX_LLM_MODEL).toBe("server-model");
    expect((await vault.list()).find((c) => c.name === "EVOLVIX_LLM_MODEL")!.source).toBe("SERVIDOR");

    // the crew: Walmart's keys changed → checked in this round (the fake API refuses them: recorded as a failure)
    let calls = 0;
    const transport = async () => { calls++; return { status: 401, headers: {}, body: JSON.stringify({ error: "invalid_client" }) }; };
    const crew = createMaintenanceRuntime({ db: db!, env, transport });
    const before = await crew.plan();
    expect(before.plan.connections.find((c) => c.key === "WALMART")!.state).toBe("CAMBIADA");
    expect(before.plan.actions.some((a) => a.kind === "PROBE" && a.key === "WALMART")).toBe(true);
    const r = await crew.tick("test-vault");
    const wm = r.results.find((x) => x.key === "WALMART")!;
    expect(wm.ok).toBe(false);
    expect(calls).toBeGreaterThan(0);
    expect(JSON.stringify(r)).not.toContain("wm-secret-456");
    const after = await crew.plan();
    expect(after.plan.connections.find((c) => c.key === "WALMART")!.state).toBe("FALLA");
    expect(after.plan.actions.some((a) => a.key === "WALMART")).toBe(false); // retried in an hour, not every round

    // another master key cannot read the rows: the crew says so, the value never leaks
    const other = createVaultRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX", EVOLVIX_VAULT_KEY: "w".repeat(48) } });
    const state = await other.apply();
    expect(state.unreadable).toEqual(expect.arrayContaining(["WALMART_CLIENT_ID", "WALMART_CLIENT_SECRET"]));
  });
});
