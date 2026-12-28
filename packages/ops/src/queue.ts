import type { BriefingSummary, LaunchSalesSummary, OpsService, PortfolioWatchSummary, StudyPayload, StudySummary, SyncPayload, SyncSummary } from "./service.js";

export const JOB_NAMES = ["marketplace-sync", "daily-briefing", "market-study", "portfolio-watch", "launch-sales"] as const;
export type JobName = (typeof JOB_NAMES)[number];

export interface JobPayloads {
  "marketplace-sync": SyncPayload;
  "daily-briefing": { trigger: string };
  "market-study": StudyPayload;
  "portfolio-watch": { trigger: string };
  "launch-sales": { trigger: string };
}
export interface JobResults {
  "marketplace-sync": SyncSummary;
  "daily-briefing": BriefingSummary;
  "market-study": StudySummary;
  "portfolio-watch": PortfolioWatchSummary;
  "launch-sales": LaunchSalesSummary;
}

export type EnqueueResult<N extends JobName> =
  | { mode: "inline"; jobId: string; result: JobResults[N] }
  | { mode: "queued"; jobId: string };

/** Where jobs go: BullMQ (Redis) when configured, otherwise run in-process right away. */
export interface JobQueue {
  readonly mode: "inline" | "bullmq";
  enqueue<N extends JobName>(name: N, payload: JobPayloads[N]): Promise<EnqueueResult<N>>;
  close(): Promise<void>;
}

/** Handlers shared by the inline queue and the BullMQ worker. */
export function jobHandlers(ops: OpsService): { [N in JobName]: (p: JobPayloads[N]) => Promise<JobResults[N]> } {
  return {
    "marketplace-sync": (p) => ops.syncMarketplaces(p),
    "daily-briefing": (p) => ops.dailyBriefing(p.trigger),
    "market-study": (p) => ops.marketStudy(p),
    "portfolio-watch": (p) => ops.portfolioWatch(p.trigger),
    "launch-sales": (p) => ops.launchSales(p.trigger),
  };
}

/** No Redis: the job runs inside the request (fine for SANDBOX and small catalogues). */
export class InlineQueue implements JobQueue {
  readonly mode = "inline" as const;
  private seq = 0;
  constructor(private readonly ops: OpsService) {}

  async enqueue<N extends JobName>(name: N, payload: JobPayloads[N]): Promise<EnqueueResult<N>> {
    const handler = jobHandlers(this.ops)[name] as (p: JobPayloads[N]) => Promise<JobResults[N]>;
    const result = await handler(payload);
    return { mode: "inline", jobId: `inline-${++this.seq}`, result };
  }

  async close(): Promise<void> {}
}
