/**
 * Live command board (2026-12-12): the exact state of the company, recomputed every few seconds from its own tables.
 *
 * Pure: the database runtime hands the timestamps and rows; this bins them (fixed windows ending at `now`, no sampling),
 * counts and merges the activity feed. Every figure is a count or a sum of stored rows: nothing estimated, nothing random.
 */
export const LIVE_POLICY = {
  version: "evolvix-live-2026.12",
  /** Activity bars: 24 bins of 5 minutes (last 2 h). */
  activity: { bins: 24, binMinutes: 5 },
  /** Sparklines: agent runs per hour (24 h) and evaluations per day (14 d). */
  runs: { bins: 24, binMinutes: 60 },
  evaluations: { bins: 14, binMinutes: 1440 },
  feed: { size: 14 },
  /** Push interval of the stream (the browser shows the age of the data). */
  pushMs: 4000,
} as const;

export type FeedItem = { at: string; kind: FeedKind; text: string; href?: string | null; count?: number };
export type FeedKind = "ENJAMBRE" | "AGENTE" | "ALERTA" | "PILOTO" | "DECISION" | "SISTEMA" | "PROVEEDOR";

export interface LiveFacts {
  now: string;
  mode: "LIVE" | "SANDBOX";
  swarmEvents: string[];
  agentRuns: Array<{ at: string; status: string; tokens: number }>;
  evaluations: Array<{ at: string; verdict: string }>;
  products: Array<{ stage: string }>;
  alerts: { open: number; critical: number };
  running: { swarmTasks: Array<{ agentKey: string; message: string | null }>; agentRuns: Array<{ agent: string }> };
  org: number;
  worker: { status: string; lastBeatAt: string | null } | null;
  autopilot: { enabled: boolean; delegated: boolean; lastCycleAt: string | null; cyclesToday: number; decisionsToday: number } | null;
  director: { status: string; product: string | null; totalEur: number | null; baseProfitEur: number | null; conservativeProfitEur: number | null; baseRoi: number | null; paybackDate: string | null; at: string } | null;
  top5: { date: string; picks: number } | null;
  /** What the company did on its own in the last 24 h (exact counts of its tables). */
  autonomy?: Autonomy;
  feed: Array<{ at: string; kind: FeedKind; text: string; href?: string | null }>;
}

export interface Autonomy {
  missions24h: number;
  /** Items the scouts read in 24 h, by source. */
  scouted: { ads: number; tiktok: number; factories: number; marketplaces: number };
  suppliers: { shortlisted: number; contacted: number; replied: number; quoted: number };
}

export interface LiveSeries { label: string; binMinutes: number; start: string; values: number[] }

export interface LiveBoard {
  policyVersion: string;
  now: string;
  mode: "LIVE" | "SANDBOX";
  kpis: {
    products: number;
    active: number;
    approved: number;
    evaluations14d: number;
    pass14d: number;
    runs24h: number;
    runSuccess24h: number | null;
    tokens24h: number;
    events2h: number;
    alertsOpen: number;
    alertsCritical: number;
    runningNow: number;
    org: number;
  };
  series: { activity: LiveSeries; runs: LiveSeries; evaluations: LiveSeries };
  running: Array<{ agent: string; message: string | null }>;
  worker: LiveFacts["worker"];
  autopilot: LiveFacts["autopilot"];
  director: LiveFacts["director"];
  top5: LiveFacts["top5"];
  autonomy: Autonomy;
  feed: FeedItem[];
}

/** Counts per fixed bin ending at `now` (the last bin closes at now; older timestamps and future ones are left out). */
export function binCounts(times: string[], now: string, bins: number, binMinutes: number, weights?: number[]): LiveSeries & { total: number } {
  const end = new Date(now).getTime();
  const width = binMinutes * 60_000;
  const start = end - bins * width;
  const values = new Array<number>(bins).fill(0);
  let total = 0;
  times.forEach((t, i) => {
    const at = new Date(t).getTime();
    if (!(at > start && at <= end)) return;
    const idx = Math.min(bins - 1, Math.floor((at - start - 1) / width));
    const w = weights?.[i] ?? 1;
    values[idx]! += w;
    total += w;
  });
  return { label: "", binMinutes, start: new Date(start).toISOString(), values, total };
}

const ACTIVE = new Set(["DISCOVERED", "SCREENING", "REVIEW"]);

export function liveBoard(f: LiveFacts, policy = LIVE_POLICY): LiveBoard {
  const activity = binCounts(f.swarmEvents, f.now, policy.activity.bins, policy.activity.binMinutes);
  const runs = binCounts(f.agentRuns.map((r) => r.at), f.now, policy.runs.bins, policy.runs.binMinutes);
  const tokens = binCounts(f.agentRuns.map((r) => r.at), f.now, policy.runs.bins, policy.runs.binMinutes, f.agentRuns.map((r) => r.tokens));
  const evals = binCounts(f.evaluations.map((e) => e.at), f.now, policy.evaluations.bins, policy.evaluations.binMinutes);
  const passes = binCounts(f.evaluations.filter((e) => e.verdict === "PASS").map((e) => e.at), f.now, policy.evaluations.bins, policy.evaluations.binMinutes);
  const start24 = new Date(f.now).getTime() - 24 * 3_600_000;
  const finished = f.agentRuns.filter((r) => new Date(r.at).getTime() > start24 && (r.status === "SUCCEEDED" || r.status === "FAILED"));
  const running = [
    ...f.running.swarmTasks.map((t) => ({ agent: t.agentKey, message: t.message })),
    ...f.running.agentRuns.map((r) => ({ agent: r.agent, message: null })),
  ];
  // newest first; the same line repeated back to back (e.g. one proposal per opportunity) collapses into one with its count
  const feed: FeedItem[] = [];
  for (const x of [...f.feed].sort((a, b) => b.at.localeCompare(a.at) || a.text.localeCompare(b.text))) {
    const prev = feed[feed.length - 1];
    if (prev && prev.kind === x.kind && prev.text === x.text) { prev.count = (prev.count ?? 1) + 1; continue; }
    if (feed.length === policy.feed.size) break;
    feed.push({ ...x });
  }
  return {
    policyVersion: policy.version, now: f.now, mode: f.mode,
    kpis: {
      products: f.products.length,
      active: f.products.filter((p) => ACTIVE.has(p.stage)).length,
      approved: f.products.filter((p) => p.stage === "APPROVED").length,
      evaluations14d: evals.total, pass14d: passes.total,
      runs24h: runs.total,
      runSuccess24h: finished.length ? finished.filter((r) => r.status === "SUCCEEDED").length / finished.length : null,
      tokens24h: tokens.total,
      events2h: activity.total,
      alertsOpen: f.alerts.open, alertsCritical: f.alerts.critical,
      runningNow: running.length, org: f.org,
    },
    series: {
      activity: { label: "Eventos del enjambre cada 5 min", binMinutes: activity.binMinutes, start: activity.start, values: activity.values },
      runs: { label: "Ejecuciones de agentes por hora", binMinutes: runs.binMinutes, start: runs.start, values: runs.values },
      evaluations: { label: "Evaluaciones por día", binMinutes: evals.binMinutes, start: evals.start, values: evals.values },
    },
    running, worker: f.worker, autopilot: f.autopilot, director: f.director, top5: f.top5, feed,
    autonomy: f.autonomy ?? { missions24h: 0, scouted: { ads: 0, tiktok: 0, factories: 0, marketplaces: 0 }, suppliers: { shortlisted: 0, contacted: 0, replied: 0, quoted: 0 } },
  };
}
