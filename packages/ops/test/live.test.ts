import { describe, expect, it } from "vitest";
import { binCounts, liveBoard, type LiveFacts } from "../src/live.js";

const NOW = "2026-12-12T10:00:00.000Z";
const base: LiveFacts = {
  now: NOW, mode: "SANDBOX", swarmEvents: [], agentRuns: [], evaluations: [], products: [], alerts: { open: 0, critical: 0 },
  running: { swarmTasks: [], agentRuns: [] }, org: 41, worker: null, autopilot: null, director: null, top5: null, feed: [],
};

describe("live board", () => {
  it("bins exactly into fixed windows that close at now", () => {
    // 2 bins of 5 min: (09:50, 09:55] and (09:55, 10:00]
    const s = binCounts(["2026-12-12T09:55:00.000Z", "2026-12-12T09:55:00.001Z", "2026-12-12T10:00:00.000Z", "2026-12-12T09:49:59.000Z", "2026-12-12T10:00:01.000Z"], NOW, 2, 5);
    expect(s.values).toEqual([1, 2]); // 09:55 closes the first bin; 09:49:59 is too old and 10:00:01 is in the future
    expect(s.total).toBe(3);
    expect(s.start).toBe("2026-12-12T09:50:00.000Z");
    expect(binCounts(["2026-12-12T09:59:00.000Z"], NOW, 1, 60, [1500]).values).toEqual([1500]);
  });

  it("counts the company from its rows: products, runs and their success, tokens, evaluations and who is working now", () => {
    const b = liveBoard({
      ...base,
      products: [{ stage: "REVIEW" }, { stage: "SCREENING" }, { stage: "APPROVED" }, { stage: "REJECTED" }],
      agentRuns: [
        { at: "2026-12-12T09:10:00.000Z", status: "SUCCEEDED", tokens: 1000 },
        { at: "2026-12-12T08:10:00.000Z", status: "FAILED", tokens: 200 },
        { at: "2026-12-12T09:50:00.000Z", status: "RUNNING", tokens: 0 },
        { at: "2026-12-10T09:00:00.000Z", status: "SUCCEEDED", tokens: 9999 },
      ],
      evaluations: [{ at: "2026-12-11T12:00:00.000Z", verdict: "PASS" }, { at: "2026-12-12T08:00:00.000Z", verdict: "REVIEW" }, { at: "2026-11-01T00:00:00.000Z", verdict: "PASS" }],
      swarmEvents: ["2026-12-12T09:59:00.000Z", "2026-12-12T07:30:00.000Z"],
      running: { swarmTasks: [{ agentKey: "SCOUT_TIKTOK", message: "12 productos" }], agentRuns: [{ agent: "CFO" }] },
    });
    expect(b.kpis).toMatchObject({ products: 4, active: 2, approved: 1, runs24h: 3, tokens24h: 1200, evaluations14d: 2, pass14d: 1, events2h: 1, runningNow: 2 });
    expect(b.kpis.runSuccess24h).toBe(0.5); // 1 of the 2 finished in 24 h
    expect(b.series.activity.values).toHaveLength(24);
    expect(b.series.activity.values.at(-1)).toBe(1);
    expect(b.series.evaluations.values.reduce((s, x) => s + x, 0)).toBe(2);
    expect(b.running.map((r) => r.agent)).toEqual(["SCOUT_TIKTOK", "CFO"]);
  });

  it("the feed is the newest first, capped, and the same facts give the same board", () => {
    const feed = Array.from({ length: 20 }, (_, i) => ({ at: `2026-12-12T09:${String(i).padStart(2, "0")}:00.000Z`, kind: "SISTEMA" as const, text: `e${i}` }));
    const b = liveBoard({ ...base, feed });
    expect(b.feed).toHaveLength(14);
    expect(b.feed[0]!.text).toBe("e19");
    expect(b.kpis.runSuccess24h).toBeNull();
    expect(liveBoard({ ...base, feed })).toEqual(b);
    // the same line back to back collapses with its count
    const same = Array.from({ length: 5 }, () => ({ at: "2026-12-12T09:00:00.000Z", kind: "ENJAMBRE" as const, text: "JARVIS: propuesta" }));
    const c = liveBoard({ ...base, feed: [...same, { at: "2026-12-12T09:01:00.000Z", kind: "ALERTA" as const, text: "x" }] });
    expect(c.feed.map((x) => [x.text, x.count ?? 1])).toEqual([["x", 1], ["JARVIS: propuesta", 5]]);
  });
});
