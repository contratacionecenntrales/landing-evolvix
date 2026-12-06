/**
 * pnpm db:seed — load SANDBOX data into the dev database:
 * one research niche with the four Helium 10 fixture uploads and the Gatekeeper
 * evaluations of every SANDBOX candidate. Skips anything already seeded.
 */
import { parseHelium10, readSandboxFixture, type Helium10Report } from "@evolvix/connectors";
import { evaluateCandidate, SANDBOX_CANDIDATES } from "@evolvix/gatekeeper";
import { createRepos, getPrisma } from "./index.js";

const NICHE = "Contenedores de silicona plegables (SANDBOX)";
const FILES: Array<[Helium10Report, string]> = [
  ["XRAY", "xray-silicone-containers.csv"],
  ["CEREBRO", "cerebro-silicone-containers.csv"],
  ["MAGNET", "magnet-silicone-containers.csv"],
  ["BLACK_BOX", "blackbox-kitchen.csv"],
];

async function main() {
  const db = getPrisma();
  const repos = createRepos(db);
  const evaluatedAt = new Date();

  let project = await db.researchProject.findFirst({ where: { name: NICHE } });
  if (project) {
    console.log(`= Nicho ya existe: ${project.id}`);
  } else {
    project = await repos.projects.create({ name: NICHE, marketplace: "AMAZON_US", establishedBrands: ["Kitchtic", "Stuff4Kitchen"] });
    for (const [report, file] of FILES) {
      const imp = await repos.imports.saveParsed(project.id, parseHelium10(readSandboxFixture(file), { fileName: file, expected: report }));
      console.log(`+ ${report.padEnd(9)} ${imp.rowsOk} filas → ${imp.assignedAgent}`);
    }
  }

  for (const candidate of SANDBOX_CANDIDATES) {
    const exists = await db.product.findFirst({ where: { name: candidate.product.name } });
    if (exists) { console.log(`= ${candidate.product.name} ya evaluado`); continue; }
    const result = evaluateCandidate(candidate, { evaluatedAt });
    const projectId = candidate.id === "sbx-silicone-containers" ? project.id : undefined;
    await repos.evaluations.save({ input: candidate, result, projectId, triggeredBy: "seed:sandbox" });
    console.log(`+ ${candidate.product.name}: ${result.totalScore} → ${result.verdict}`);
  }
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
