import { describe, expect, it } from "vitest";
import { assessWorkerHealth, HEARTBEAT_POLICY, type HeartbeatRow } from "../src/heartbeat.js";

const beat = (beatAt: string, downNotifiedAt: string | null = null): HeartbeatRow => ({ startedAt: "2026-12-09T08:00:00.000Z", beatAt, mode: "LIVE", version: "x", downNotifiedAt });
const NOW = "2026-12-09T10:00:00.000Z";

describe("Mejora 9 · latido del worker", () => {
  it("OK con latido reciente, con retraso a los 3 min y caído a los 10 min (con aviso una sola vez)", () => {
    expect(assessWorkerHealth(beat("2026-12-09T09:59:30.000Z"), NOW, true)).toMatchObject({ status: "OK", ageSeconds: 30, uptimeSeconds: 7170, notify: null });
    expect(assessWorkerHealth(beat("2026-12-09T09:56:00.000Z"), NOW, true)).toMatchObject({ status: "LATE", ageSeconds: 240, notify: null });
    const down = assessWorkerHealth(beat("2026-12-09T09:45:00.000Z"), NOW, true);
    expect(down).toMatchObject({ status: "DOWN", ageSeconds: 900, notify: "DOWN" });
    expect(down.message).toMatch(/Worker caído: último latido hace 15 min/);
    // already notified: no second notice while it stays down
    expect(assessWorkerHealth(beat("2026-12-09T09:45:00.000Z", "2026-12-09T09:55:00.000Z"), NOW, true).notify).toBeNull();
  });

  it("avisa de la recuperación cuando vuelve a latir tras un aviso de caída", () => {
    expect(assessWorkerHealth(beat("2026-12-09T09:59:50.000Z", "2026-12-09T09:30:00.000Z"), NOW, true)).toMatchObject({ status: "OK", notify: "RECOVERED" });
  });

  it("sin Redis no se espera worker: nunca avisa; con Redis y sin latido, pide arrancarlo", () => {
    expect(assessWorkerHealth(null, NOW, false)).toMatchObject({ status: "NOT_EXPECTED", notify: null });
    expect(assessWorkerHealth(beat("2026-12-08T10:00:00.000Z"), NOW, false)).toMatchObject({ status: "NOT_EXPECTED", notify: null });
    expect(assessWorkerHealth(null, NOW, true)).toMatchObject({ status: "NEVER", notify: null });
  });

  it("los umbrales son política (versionada)", () => {
    expect(HEARTBEAT_POLICY.downAfterSeconds).toBeGreaterThan(HEARTBEAT_POLICY.lateAfterSeconds);
    const strict = { ...HEARTBEAT_POLICY, downAfterSeconds: 200 };
    expect(assessWorkerHealth(beat("2026-12-09T09:56:00.000Z"), NOW, true, strict).status).toBe("DOWN");
  });
});
