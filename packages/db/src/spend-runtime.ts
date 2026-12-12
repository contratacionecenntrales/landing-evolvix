/**
 * Mejora 8 · Control de gasto over the database.
 *
 * Today's LIVE usage (local day Europe/Madrid) from the system's own tables:
 * - Claude: tokens in/out of the LIVE agent runs and Jarvis turns started today (AgentRun);
 * - scrapers: items of the LIVE intelligence reports created today (IntelligenceReport).
 * The status (caps, euros only with configured prices, what is blocked) is the pure `spendStatus`.
 */
import { localClock, OPS_POLICY, SPEND_POLICY, spendConfig, spendStatus, type SpendPolicy, type SpendStatus } from "@evolvix/ops";
import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";

type Env = Record<string, string | undefined>;

/** Start of the local day of `now` in `timeZone` (the offset at `now`; DST changes happen at night, not at midnight). */
export function startOfLocalDay(now: Date, timeZone: string): Date {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(now).filter((p) => p.type !== "literal").map((p) => [p.type, Number(p.value)]));
  const elapsed = ((parts.hour! * 60 + parts.minute!) * 60 + parts.second!) * 1000 + now.getUTCMilliseconds();
  return new Date(now.getTime() - elapsed);
}

export function createSpendRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; policy?: SpendPolicy } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const policy = opts.policy ?? SPEND_POLICY;
  const mode: "LIVE" | "SANDBOX" = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const tz = OPS_POLICY.schedule.timezone;

  async function today(): Promise<SpendStatus> {
    const now = clock();
    const since = startOfLocalDay(now, tz);
    const window = { gte: since, lte: now };
    const runs = { mode: "LIVE", startedAt: window };
    const reports = { mode: "LIVE", createdAt: window };
    const [llm, llmRuns, scr, scrReports] = await Promise.all([
      db.agentRun.aggregate({ where: runs, _sum: { tokensIn: true, tokensOut: true } }),
      db.agentRun.count({ where: runs }),
      db.intelligenceReport.aggregate({ where: reports, _sum: { itemCount: true } }),
      db.intelligenceReport.count({ where: reports }),
    ]);
    const { caps, prices } = spendConfig(env, policy);
    return spendStatus(
      { llmTokensIn: llm._sum.tokensIn ?? 0, llmTokensOut: llm._sum.tokensOut ?? 0, llmRuns, scraperItems: scr._sum.itemCount ?? 0, scraperReports: scrReports },
      caps, prices, localClock(now.toISOString(), tz).date, mode, policy,
    );
  }

  return { today, policy };
}
export type SpendRuntime = ReturnType<typeof createSpendRuntime>;
