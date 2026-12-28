import type { Conflict, JarvisProposal, MissionStatus, SwarmEvent, TaskStatus } from "@evolvix/intelligence";

/**
 * Live state of a mission rebuilt from its SwarmEvents (pure reducer, used by the Sala de Juntas on the
 * client: the page replays the persisted events, then the SSE stream appends the rest).
 */
export interface AgentLive {
  key: string;
  status: TaskStatus;
  progress: number;
  message: string | null;
  logs: Array<{ id: number; at: string; text: string; kind: "log" | "call" | "error" | "ok" }>;
  startedAt: string | null;
  finishedAt: string | null;
  items: number | null;
  findings: Array<{ severity: string; title: string }>;
}

export interface MissionLive {
  missionId: string | null;
  status: MissionStatus;
  lastEventId: number;
  agents: Record<string, AgentLive>;
  conflicts: Array<Conflict & { name?: string }>;
  filtered: Array<{ name: string; reason: string }>;
  proposals: JarvisProposal[];
  headline: string | null;
  briefHeadline: string | null;
  handoffs: Array<{ from: string; to: string; at: string }>;
}

export const MAX_LOGS = 80;

export function emptyMission(missionId: string | null = null): MissionLive {
  return { missionId, status: "QUEUED", lastEventId: 0, agents: {}, conflicts: [], filtered: [], proposals: [], headline: null, briefHeadline: null, handoffs: [] };
}

function agent(s: MissionLive, key: string): AgentLive {
  return s.agents[key] ?? { key, status: "QUEUED", progress: 0, message: null, logs: [], startedAt: null, finishedAt: null, items: null, findings: [] };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

export function applyEvent(state: MissionLive, e: SwarmEvent): MissionLive {
  if (e.id <= state.lastEventId) return state; // replayed / duplicated by a reconnect
  if (state.missionId && e.missionId !== state.missionId) return state;
  const s: MissionLive = { ...state, missionId: state.missionId ?? e.missionId, lastEventId: e.id, agents: { ...state.agents } };
  const key = e.agentKey;
  const put = (patch: Partial<AgentLive>, log?: AgentLive["logs"][number]) => {
    if (!key) return;
    const a = agent(s, key);
    const logs = log ? [...a.logs, log].slice(-MAX_LOGS) : a.logs;
    s.agents[key] = { ...a, ...patch, logs };
  };
  const log = (text: string, kind: AgentLive["logs"][number]["kind"] = "log") => ({ id: e.id, at: e.at, text, kind });
  switch (e.type) {
    case "mission.started": s.status = "RUNNING"; break;
    case "mission.completed": s.status = (str(e.data.status) || "SUCCEEDED") as MissionStatus; s.headline = str(e.data.headline) || null; break;
    case "task.queued": put({ status: "QUEUED" }); break;
    case "task.started": put({ status: "RUNNING", startedAt: e.at, progress: 0.05 }, log("▶ en marcha", "ok")); break;
    case "task.progress": put({ progress: Number(e.data.progress ?? 0), ...(e.data.message ? { message: str(e.data.message) } : {}) }); break;
    case "task.log": {
      const call = e.data.call as { status?: number } | undefined;
      put({}, log(str(e.data.message), call ? (call.status && call.status < 400 ? "call" : "error") : "log"));
      break;
    }
    case "task.completed":
      put({ status: "SUCCEEDED", progress: 1, finishedAt: e.at, message: str(e.data.message) || null, ...(typeof e.data.items === "number" ? { items: e.data.items } : {}) }, log(`✓ ${str(e.data.message)}`, "ok"));
      break;
    case "task.failed": put({ status: "FAILED", finishedAt: e.at, message: str(e.data.error) }, log(`✕ ${str(e.data.error)}`, "error")); break;
    case "task.skipped": put({ status: "SKIPPED", progress: 1, finishedAt: e.at, message: str(e.data.reason) }, log(`↷ ${str(e.data.reason)}`)); break;
    case "report.delivered":
      put({ findings: (e.data.findings as AgentLive["findings"] | undefined) ?? [] }, log(`⇢ informe entregado a ${str(e.data.to)}`, "ok"));
      if (key) s.handoffs = [...s.handoffs, { from: key, to: str(e.data.to), at: e.at }];
      break;
    case "manager.conflict": s.conflicts = [...s.conflicts, e.data as unknown as Conflict & { name?: string }]; put({}, log(`⚖ ${str(e.data.title)}${e.data.name ? ` — ${str(e.data.name)}` : ""}`)); break;
    case "manager.filtered": s.filtered = [...s.filtered, { name: str(e.data.name), reason: str(e.data.reason) }]; put({}, log(`✕ ruido: ${str(e.data.name)} (${str(e.data.reason)})`)); break;
    case "brief.ready":
      s.briefHeadline = str(e.data.headline) || null;
      if (key) s.handoffs = [...s.handoffs, { from: key, to: "JARVIS", at: e.at }];
      put({}, log("⇢ Executive Brief entregado a JARVIS", "ok"));
      break;
    case "jarvis.proposal": s.proposals = [...s.proposals, e.data as unknown as JarvisProposal]; put({}, log(`${str(e.data.action)} · ${str(e.data.name)}`)); break;
  }
  return s;
}

export function replay(events: SwarmEvent[], missionId: string | null = null): MissionLive {
  return events.reduce(applyEvent, emptyMission(missionId));
}

/** Elapsed seconds of an agent (to the end, or to `now` while running). */
export function elapsed(a: Pick<AgentLive, "startedAt" | "finishedAt">, nowMs: number): number | null {
  if (!a.startedAt) return null;
  const end = a.finishedAt ? Date.parse(a.finishedAt) : nowMs;
  return Math.max(0, (end - Date.parse(a.startedAt)) / 1000);
}
