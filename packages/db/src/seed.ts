/**
 * pnpm db:seed — load SANDBOX data into the dev database:
 * one research niche with the four Helium 10 fixture uploads, the Gatekeeper evaluations of
 * every SANDBOX candidate, the competitor reviews and supplier quotes of the silicone containers
 * (agent inputs) and Evolvix's risk criteria in Jarvis's memory. Skips anything already seeded.
 */
import { parseHelium10, readSandboxFixture, type Helium10Report } from "@evolvix/connectors";
import { SILICONE_QUOTES, SILICONE_REVIEWS } from "@evolvix/agents";
import { DEFAULT_POLICY, evaluateCandidate, SANDBOX_CANDIDATES, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { createEmbedder, JarvisMemory, policyMemories } from "@evolvix/jarvis";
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
  const silicone = await db.product.findFirst({ where: { name: SILICONE_CONTAINERS.product.name }, orderBy: { createdAt: "asc" } });
  if (silicone) {
    const r = await repos.datasets.save(silicone.id, "COMPETITOR_REVIEWS", SILICONE_REVIEWS);
    const q = await repos.datasets.save(silicone.id, "SUPPLIER_QUOTES", SILICONE_QUOTES);
    console.log(`${r.created ? "+" : "="} ${SILICONE_REVIEWS.length} reseñas · ${q.created ? "+" : "="} ${SILICONE_QUOTES.length} cotizaciones (${silicone.name})`);
  }

  const memory = new JarvisMemory(createEmbedder(process.env), repos.memory);
  let added = 0;
  for (const m of policyMemories(DEFAULT_POLICY, evaluatedAt)) if ((await memory.remember(m)).created) added++;
  console.log(`+ ${added} criterios de riesgo en la memoria de Jarvis (${memory.embedder.model})`);
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
