import { afterAll, describe, expect, it } from "vitest";
import { BullQueue, startWorker } from "../src/bull.js";
import { OPS_POLICY } from "../src/index.js";
import { sandboxOps } from "./helpers.js";

const url = process.env.TEST_REDIS_URL;
const policy = { ...OPS_POLICY, queue: { ...OPS_POLICY.queue, prefix: `evolvix-test-${process.pid}` } };

describe.skipIf(!url)("BullMQ (Redis integration)", () => {
  const closers: Array<() => Promise<unknown>> = [];
  afterAll(async () => { for (const c of closers.reverse()) await c(); });

  it("registers the scheduled jobs and a worker runs an enqueued sync", async () => {
    const { ops, store } = await sandboxOps();
    const queue = new BullQueue(url!, policy);
    closers.push(async () => { await queue.queue.obliterate({ force: true }); await queue.close(); });
    const schedules = await queue.registerSchedules();
    expect(schedules.map((s) => s.id)).toEqual(["daily-briefing", "marketplace-sync", "market-study", "portfolio-watch", "launch-sales"]);
    const listed = await queue.schedulers();
    expect(listed.map((s) => [s.id, s.pattern, s.tz]).sort()).toEqual([
      ["daily-briefing", "40 6 * * *", "Europe/Madrid"], ["launch-sales", "53 */2 * * *", "Europe/Madrid"], ["market-study", "23 7 * * 1", "Europe/Madrid"], ["marketplace-sync", "17 */6 * * *", "Europe/Madrid"],
      ["portfolio-watch", "41 7 * * 1", "Europe/Madrid"],
    ]);

    const worker = startWorker(url!, ops, policy, () => {});
    closers.push(() => worker.close());
    const done = new Promise<unknown>((resolve, reject) => {
      worker.on("completed", (job, result) => { if (job.name === "marketplace-sync") resolve(result); });
      worker.on("failed", (_j, e) => reject(e));
    });
    const r = await queue.enqueue("marketplace-sync", { trigger: "test", productIds: ["sbx-gummies-none"] });
    expect(r.mode).toBe("queued");
    const result = await done as { listings: number; status: string };
    expect(result).toMatchObject({ listings: 0, status: "SUCCEEDED" });
    expect(store.runs.at(-1)).toMatchObject({ kind: "MARKETPLACE_SYNC", trigger: "test" });
  }, 20_000);
});
