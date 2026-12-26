import { describe, expect, it } from "vitest";
import { accessConfig, checkPassword, issueSession, loginLimiter, safeNext, verifySession } from "../lib/session";

const env = { EVOLVIX_MODE: "LIVE", EVOLVIX_ACCESS_PASSWORD: "una-clave-larga-1", EVOLVIX_SESSION_SECRET: "x".repeat(40), EVOLVIX_PUBLIC_URL: "https://os.example.com" };
const now = Date.parse("2026-12-08T09:00:00Z");

describe("acceso protegido (F12)", () => {
  it("configuration: LIVE requires it; short values never open the web silently", () => {
    expect(accessConfig(env)).toEqual({ enabled: true, required: true, misconfigured: false, secureCookie: true });
    expect(accessConfig({ EVOLVIX_MODE: "LIVE" })).toMatchObject({ enabled: false, required: true, misconfigured: false });
    expect(accessConfig({ EVOLVIX_ACCESS_PASSWORD: "corta" })).toMatchObject({ enabled: false, misconfigured: true });
    expect(accessConfig({})).toMatchObject({ enabled: false, required: false });
  });

  it("password check and signed sessions: expiry, tampering and a changed password end the session", async () => {
    expect(await checkPassword("una-clave-larga-1", env)).toBe(true);
    expect(await checkPassword("una-clave-larga-2", env)).toBe(false);
    const { token, maxAge } = await issueSession(env, now);
    expect(maxAge).toBe(12 * 3600);
    expect(token).not.toContain("una-clave");
    expect(await verifySession(token, env, now + 3600_000)).toBe(true);
    expect(await verifySession(token, env, now + 13 * 3600_000)).toBe(false);
    const [v, exp, sig] = token.split(".");
    expect(await verifySession(`${v}.${Number(exp) + 3600}.${sig}`, env, now)).toBe(false);
    expect(await verifySession(token, { ...env, EVOLVIX_ACCESS_PASSWORD: "otra-clave-larga" }, now)).toBe(false);
    expect(await verifySession(token, { ...env, EVOLVIX_SESSION_SECRET: "y".repeat(40) }, now)).toBe(false);
    expect(await verifySession(undefined, env, now)).toBe(false);
  });

  it("no open redirects; failed attempts are limited per client", () => {
    expect(safeNext("/conexiones?x=1")).toBe("/conexiones?x=1");
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/acceso", null]) expect(safeNext(bad)).toBe("/jarvis");
    const l = loginLimiter({ attempts: 2, windowMs: 1000 });
    l.fail("a", 0); l.fail("a", 10);
    expect(l.blocked("a", 20)).toBe(true);
    expect(l.blocked("b", 20)).toBe(false);
    expect(l.blocked("a", 1500)).toBe(false);
  });
});
