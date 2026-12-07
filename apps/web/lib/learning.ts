import "server-only";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { activeGatekeeperPolicy, createLearningRuntime, type LearningRuntime } from "@evolvix/db";

let rt: LearningRuntime | undefined;

/** Learning loop over Postgres: launch results, calibrations and the policy in force. */
export function getLearning(): LearningRuntime {
  rt ??= createLearningRuntime();
  return rt;
}

/** The Gatekeeper policy in force (code policy or the calibrated version the CEO accepted). */
export async function activePolicy() {
  return (await activeGatekeeperPolicy()).policy;
}

const fixture = (p: string) => readFile(resolve(process.cwd(), "../../packages/connectors/fixtures", p), "utf8");

/** SANDBOX demonstration launches (the SANDBOX batch's candidates as if they had been launched). */
export async function sandboxLaunchTexts() {
  const [bulk, launches] = await Promise.all([fixture("bulk/candidatos-sandbox.csv"), fixture("launches/lanzamientos-sandbox.csv")]);
  return { bulk, launches };
}
