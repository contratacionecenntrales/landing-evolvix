import type { IntelligenceReport, JarvisReview, ManagerBrief, MissionPlan, MissionStatus, SwarmEvent, TaskStatus } from "./types.js";

export interface MissionRecord {
  id: string;
  plan: MissionPlan;
  status: MissionStatus;
  mode: "LIVE" | "SANDBOX";
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  review: JarvisReview | null;
  error: string | null;
}

export interface TaskRecord {
  id: string;
  missionId: string;
  agentKey: string;
  level: 1 | 2 | 3;
  parentTaskId: string | null;
  status: TaskStatus;
  progress: number;
  message: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export type NewTask = Omit<TaskRecord, "id" | "missionId" | "parentTaskId"> & { parentAgentKey: string | null };

/** Persistence port of the swarm (Prisma `SwarmRepo` in the app, `MemorySwarmStore` in tests). */
export interface SwarmStore {
  /** Tasks come parents first, so `parentAgentKey` resolves to an already created task. */
  createMission(m: Omit<MissionRecord, "id">, tasks: NewTask[]): Promise<{ mission: MissionRecord; tasks: TaskRecord[] }>;
  loadMission(id: string): Promise<{ mission: MissionRecord; tasks: TaskRecord[] } | null>;
  updateMission(id: string, patch: Partial<Omit<MissionRecord, "id" | "plan">>): Promise<void>;
  updateTask(id: string, patch: Partial<Pick<TaskRecord, "status" | "progress" | "message" | "startedAt" | "finishedAt">>): Promise<void>;
  /** Persists an event and returns it with its serial id (the stream cursor). */
  appendEvent(e: Omit<SwarmEvent, "id">): Promise<SwarmEvent>;
  saveReport(missionId: string, taskId: string, report: IntelligenceReport): Promise<void>;
  saveBrief(missionId: string, taskId: string, brief: ManagerBrief): Promise<void>;
}
