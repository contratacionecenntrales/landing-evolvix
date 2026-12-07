import "server-only";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createPortfolioRuntime, type PortfolioRuntime } from "@evolvix/db";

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
