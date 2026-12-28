import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createAccessRuntime } from "../src/index.js";

const url = process.env.TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasources: { db: { url } } }) : null;
const email = `areas-${Date.now()}@test.evolvix`;

describe.skipIf(!db)("usuarios: permisos por área y alta desde el servidor (PostgreSQL)", () => {
  afterAll(async () => { await db?.user.deleteMany({ where: { email } }); await db?.$disconnect(); });

  it("crea desde el servidor, no pisa sin --cambiar y guarda solo áreas conocidas", async () => {
    const access = createAccessRuntime({ db: db! });
    const a = await access.ensureUser({ email, name: "Prueba", role: "OPERATOR", password: "una-clave-segura-1" }, false, "test");
    expect(a.created).toBe(true);
    const b = await access.ensureUser({ email, name: "Prueba", role: "OWNER", password: "otra-clave-segura-2" }, false, "test");
    expect(b.created).toBe(false);
    expect(await access.authenticate(email, "otra-clave-segura-2")).toBeNull();
    await access.ensureUser({ email, name: "Prueba", role: "OWNER", password: "otra-clave-segura-2" }, true, "test");
    expect((await access.authenticate(email, "otra-clave-segura-2"))?.role).toBe("OWNER");
    const row = await db!.user.findUniqueOrThrow({ where: { email } });
    expect(row.passwordHash).not.toContain("otra-clave");
    await access.update(row.id, { areas: ["Sistema", "inventada", "Mando"] });
    expect((await access.current(row.id))?.areas).toEqual(["Mando", "Sistema"]);
  });
});
