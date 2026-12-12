import type { MissionRecord, NewTask, SwarmStore, TaskRecord } from "./store.js";
import type { IntelligenceReport, ManagerBrief, SwarmEvent } from "./types.js";

/** In-memory SwarmStore (tests, demo). Sequential ids keep it deterministic. */
export class MemorySwarmStore implements SwarmStore {
  missions = new Map<string, MissionRecord>();
  tasks = new Map<string, TaskRecord>();
  events: SwarmEvent[] = [];
  reports: Array<{ missionId: string; taskId: string; report: IntelligenceReport }> = [];
  briefs: Array<{ missionId: string; taskId: string; brief: ManagerBrief }> = [];
  private seq = 0;

  async createMission(m: Omit<MissionRecord, "id">, tasks: NewTask[]) {
    const mission: MissionRecord = { ...m, id: `mission-${++this.seq}` };
    this.missions.set(mission.id, mission);
    const out: TaskRecord[] = [];
    for (const t of tasks) {
      const { parentAgentKey, ...rest } = t;
      const rec: TaskRecord = { ...rest, id: `task-${++this.seq}`, missionId: mission.id, parentTaskId: out.find((x) => x.agentKey === parentAgentKey)?.id ?? null };
      this.tasks.set(rec.id, rec);
      out.push(rec);
    }
    return { mission, tasks: out };
  }
  async loadMission(id: string) {
    const mission = this.missions.get(id);
    return mission ? { mission, tasks: [...this.tasks.values()].filter((t) => t.missionId === id) } : null;
  }
  async updateMission(id: string, patch: Partial<MissionRecord>) { Object.assign(this.missions.get(id)!, patch); }
  async updateTask(id: string, patch: Partial<TaskRecord>) { Object.assign(this.tasks.get(id)!, patch); }
  async appendEvent(e: Omit<SwarmEvent, "id">) { const ev = { ...e, id: this.events.length + 1 }; this.events.push(ev); return ev; }
  async saveReport(missionId: string, taskId: string, report: IntelligenceReport) { this.reports.push({ missionId, taskId, report }); }
  async saveBrief(missionId: string, taskId: string, brief: ManagerBrief) { this.briefs.push({ missionId, taskId, brief }); }
}
