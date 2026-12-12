import "server-only";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createPortfolioRuntime, type PortfolioRuntime } from "@evolvix/db";
import { OPS_POLICY, PORTFOLIO_ALERT_KINDS } from "@evolvix/ops";

let runtime: PortfolioRuntime | undefined;

/** Bulk analysis over Postgres: runs in `pnpm worker` (REDIS_URL, queue «portfolio») or inline here. */
export function getPortfolio(): PortfolioRuntime {
  runtime ??= createPortfolioRuntime({ runner: "web" });
  return runtime;
}

/** The SANDBOX batch (60 candidates + 3 broken rows), versioned in @evolvix/connectors; also the downloadable template. */
export function sandboxBatch(): Promise<string> {
  return readFile(resolve(process.cwd(), "../../packages/connectors/fixtures/bulk/candidatos-sandbox.csv"), "utf8");
}

export async function portfolioPage(runId: string | undefined) {
  const { repo } = getPortfolio();
  const runs = await repo.list(15);
  const selectedId = runId ?? runs.find((r) => r.status === "SUCCEEDED")?.id ?? runs[0]?.id;
  const view = selectedId ? await repo.view(selectedId) : null;
  return { runs, view };
}

/** F8: the weekly stress watch — schedule, last run and the active alerts it raised. */
export async function watchPanel() {
  const { db } = getPortfolio();
  const [last, alerts] = await Promise.all([
    db.opsRun.findFirst({ where: { kind: "PORTFOLIO_WATCH" }, orderBy: { startedAt: "desc" }, select: { id: true, status: true, startedAt: true, trigger: true, stats: true, error: true } }),
    db.alert.findMany({
      where: { kind: { in: [...PORTFOLIO_ALERT_KINDS] }, status: { in: ["OPEN", "ACKNOWLEDGED"] } },
      orderBy: [{ severity: "asc" }, { lastSeenAt: "desc" }], take: 12,
      select: { id: true, kind: true, severity: true, title: true, productId: true, data: true, lastSeenAt: true, stateful: true },
    }),
  ]);
  const stats = (last?.stats ?? {}) as { products?: number; finalists?: number; previousFinalists?: number | null; portfolioRunId?: string | null };
  return { cron: OPS_POLICY.schedule.portfolioWatchCron, tz: OPS_POLICY.schedule.timezone, last: last ? { ...last, stats } : null, alerts };
}
