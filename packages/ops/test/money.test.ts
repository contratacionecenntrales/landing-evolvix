import { describe, expect, it } from "vitest";
import { moneyBoard, type MoneyFacts, type MoneyReadingFact } from "../src/money.js";
import { missionBoard, type MissionFacts } from "../src/mission.js";

const r = (readAt: string, units: number, revenue: number, extra: Partial<MoneyReadingFact> = {}): MoneyReadingFact => ({
  readAt, status: "READY", observedDays: 30, units, orders: units, grossRevenue: revenue,
  netProfitPerUnit: 5, netMargin: 0.3, landedCost: 6, ads: null, stock: null, problems: [], ...extra,
});

const facts = (): MoneyFacts => ({
  now: "2042-05-01T12:00:00.000Z",
  launches: [
    {
      trackingId: "t1", productId: "p1", name: "Contenedores", marketplace: "AMAZON_US", currency: "USD", launchedAt: "2042-04-01T00:00:00.000Z",
      readings: [
        r("2042-05-01T08:00:00.000Z", 100, 2000),
        r("2042-05-01T10:00:00.000Z", 110, 2200, {
          ads: { spend: 150, days: 30, coversLaunch: true, tacos: 0.08, acos: 0.25 },
          stock: { available: 400, inbound: 100, coverageDays: 109, stockoutOn: "2042-08-18", status: "COVERED", reorderCash: null },
        }),
      ],
    },
    {
      trackingId: "t2", productId: "p2", name: "Ventilador", marketplace: "AMAZON_US", currency: "USD", launchedAt: "2042-04-10T00:00:00.000Z",
      readings: [r("2042-05-01T10:00:00.000Z", 20, 540, { ads: { spend: 90, days: 10, coversLaunch: false, tacos: 0.2, acos: 0.4 } })],
    },
    {
      trackingId: "t3", productId: "p3", name: "Contenedores", marketplace: "AMAZON_DE", currency: "EUR", launchedAt: "2042-04-20T00:00:00.000Z",
      readings: [r("2042-05-01T10:00:00.000Z", 0, 0, { status: "FAILED", units: null, grossRevenue: null, problems: ["Token caducado"] })],
    },
  ],
  plan: null,
  lastReadAt: "2042-05-01T10:00:00.000Z",
  everyMinutes: 120,
});

describe("moneyBoard", () => {
  it("shows what was sold between the last two readings and the profit by launch", () => {
    const b = moneyBoard(facts());
    const c = b.launches.find((l) => l.trackingId === "t1")!;
    expect(c.state).toBe("EN_VENTA");
    expect(c.since).toEqual({ from: "2042-05-01T08:00:00.000Z", hours: 2, units: 10, revenue: 200 });
    expect(c.series).toEqual([2000, 2200]);
    expect(c.steps).toEqual([0, 200]);
    expect(c.profitBeforeAds).toBe(550); // 5 $ × 110
    expect(c.profitAfterAds).toBe(400); // 550 − 150 (ads cover the launch)
    expect(c.avgPrice).toBe(20);
    expect(c.stock?.valueAtCost).toBe(2400); // 400 × 6 $
    // ads window shorter than the launch → no after-ads profit
    expect(b.launches.find((l) => l.trackingId === "t2")!.profitAfterAds).toBeNull();
    const failed = b.launches.find((l) => l.trackingId === "t3")!;
    expect(failed.state).toBe("FALLO");
    expect(failed.problem).toBe("Token caducado");
  });

  it("never adds different currencies and leaves the after-ads total unknown when one launch lacks it", () => {
    const b = moneyBoard(facts());
    expect(b.totals.map((t) => t.currency)).toEqual(["USD", "EUR"]);
    const usd = b.totals[0]!;
    expect(usd).toMatchObject({ launches: 2, selling: 2, units: 130, revenue: 2740, profitBeforeAds: 650, adSpend: 240, sinceRevenue: 200, sinceUnits: 10, stockUnits: 400 });
    expect(usd.profitAfterAds).toBeNull();
    expect(b.totals[1]).toMatchObject({ currency: "EUR", revenue: 0, selling: 0 });
    expect(b.nextReadAt).toBe("2042-05-01T12:00:00.000Z");
    expect(b.notes.some((n) => n.includes("divisa"))).toBe(true);
  });

  it("goes into the mission board with its countdown", () => {
    const f: MissionFacts = {
      now: "2042-05-01T12:00:00.000Z", mode: "SANDBOX", org: [], activity: [], channels: [], readings: [], poll: null,
      clocks: { workerStatus: null, workerStartedAt: null, workerBeatAt: null, lastCycleAt: null, cycleEveryMinutes: 30, autopilotPaused: false, lastHeadsAt: null, headsEveryMinutes: 60, lastAuditAt: null, auditEveryMinutes: 15 },
      alerts: { open: 0, critical: 0 }, system: null, money: facts(),
    };
    const b = missionBoard(f);
    expect(b.money?.totals[0]?.revenue).toBe(2740);
    expect(b.countdowns.find((c) => c.key === "sales")?.dueAt).toBe("2042-05-01T12:00:00.000Z");
    expect(missionBoard({ ...f, money: undefined }).money).toBeNull();
  });
});
