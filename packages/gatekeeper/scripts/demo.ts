/**
 * pnpm demo — evaluate every SANDBOX candidate and print an auditable report.
 * Pass --json to dump the full GatekeeperResult objects.
 */
import { evaluateCandidate, SANDBOX_CANDIDATES } from "../src/index.js";

const EVALUATED_AT = process.env.EVOLVIX_EVALUATED_AT ?? new Date().toISOString();
const asJson = process.argv.includes("--json");
const results = SANDBOX_CANDIDATES.map((c) => evaluateCandidate(c, { evaluatedAt: EVALUATED_AT }));

if (asJson) {
  console.log(JSON.stringify(results, null, 2));
} else {
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  for (const r of results) {
    const c = SANDBOX_CANDIDATES.find((x) => x.id === r.candidateId)!;
    console.log(`\n━━ ${c.product.name}  [${r.candidateId}]`);
    console.log(`   Score ${r.totalScore}/100 → ${r.verdict}   (policy ${r.policyVersion}, hash ${r.inputHash.slice(0, 12)}…)`);
    console.table(Object.fromEntries(r.metrics.map((m) => [m.id, { peso: m.weight, score: m.score, puntos: m.points, detalle: m.explanation.slice(0, 90) }])));
    console.table(Object.fromEntries(Object.values(r.unitEconomics).map((u) => [u.marketplace, {
      precio: u.grossPrice, neto: +u.netRevenue.toFixed(2), landed: +u.landed.total.toFixed(2),
      fees: +(u.referralFee + u.fulfillmentFee + u.digitalServicesFee).toFixed(2),
      beneficio: +u.netProfit.toFixed(2), margen: pct(u.netMargin), roi: pct(u.roi), beAcos: pct(u.breakEvenAcos),
    }])));
    for (const reason of r.verdictReasons) console.log(`   • ${reason}`);
  }
}
