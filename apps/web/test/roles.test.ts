import { describe, expect, it } from "vitest";
import { allows, requestAllowed } from "../lib/roles";
import { issueSession, readSession, SHARED_OWNER } from "../lib/session";

const env = { EVOLVIX_MODE: "LIVE", EVOLVIX_ACCESS_PASSWORD: "una-clave-larga-1", EVOLVIX_SESSION_SECRET: "x".repeat(40) };
const now = Date.parse("2026-12-09T09:00:00Z");

describe("usuarios con roles (mejora 10)", () => {
  it("a session carries the user and role, signed: a changed role in the token is rejected", async () => {
    const ana = { id: "u1", name: "Ana Ruiz", role: "VIEWER" as const };
    const { token } = await issueSession(env, now, ana);
    expect(await readSession(token, env, now)).toEqual(ana);
    const [v, exp, payload, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ s: "u1", n: "Ana Ruiz", r: "OWNER" })).toString("base64url");
    expect(payload).not.toBe(forged);
    expect(await readSession(`${v}.${exp}.${forged}.${sig}`, env, now)).toBeNull();
    expect(await readSession(token, { ...env, EVOLVIX_ACCESS_PASSWORD: "otra-clave-larga" }, now)).toBeNull();
    expect(await readSession(token, env, now + 13 * 3600_000)).toBeNull();
    // the shared password is the owner
    expect(await readSession((await issueSession(env, now)).token, env, now)).toEqual(SHARED_OWNER);
  });

  it("roles: viewers never write, owner-only rooms stay with owners", () => {
    expect(allows("OWNER", "OPERATOR")).toBe(true);
    expect(allows("OPERATOR", "OWNER")).toBe(false);
    expect(allows("VIEWER", "VIEWER")).toBe(true);
    expect(requestAllowed({ path: "/jarvis", method: "GET", isAction: false, role: "VIEWER" }).ok).toBe(true);
    expect(requestAllowed({ path: "/jarvis", method: "POST", isAction: true, role: "VIEWER" }).ok).toBe(false);
    expect(requestAllowed({ path: "/api/jarvis", method: "POST", isAction: false, role: "VIEWER" }).ok).toBe(false);
    expect(requestAllowed({ path: "/api/swarm/stream", method: "GET", isAction: false, role: "VIEWER" }).ok).toBe(true);
    expect(requestAllowed({ path: "/jarvis", method: "POST", isAction: true, role: "OPERATOR" }).ok).toBe(true);
    expect(requestAllowed({ path: "/usuarios", method: "GET", isAction: false, role: "OPERATOR" }).ok).toBe(false);
    expect(requestAllowed({ path: "/auditoria/x", method: "GET", isAction: false, role: "VIEWER" }).ok).toBe(false);
    expect(requestAllowed({ path: "/usuarios", method: "POST", isAction: true, role: "OWNER" }).ok).toBe(true);
    expect(requestAllowed({ path: "/usuarios-falsos", method: "GET", isAction: false, role: "OPERATOR" }).ok).toBe(true);
  });
});
