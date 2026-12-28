// Director's audit: deterministic sweep of thousands of candidate variants checking engine invariants.
import { decideVerdict, DEFAULT_POLICY, evaluateCandidate, SANDBOX_CANDIDATES, type CandidateInput } from "../src/index.js";

const at = "2026-12-07T00:00:00.000Z";
const problems = new Map<string, { n: number; example: string }>();
const report = (code: string, example: string) => {
  const p = problems.get(code) ?? { n: 0, example };
  p.n++; problems.set(code, p);
};
const finite = (v: unknown, path: string, id: string): void => {
  if (typeof v === "number" && !Number.isFinite(v)) report(`NON_FINITE ${path.replace(/\.\d+\./g, ".*.")}`, id);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) finite(x, `${path}.${k}`, id);
};

const priceMul = [0.3, 0.6, 0.85, 1, 1.25, 2, 5];
const costMul = [0.2, 1, 2.5, 8];
const variants = (c: CandidateInput): CandidateInput[] => {
  const out: CandidateInput[] = [];
  for (const pm of priceMul) for (const cm of costMul) for (const inc of ["FOB", "EXW", "DDP"] as const) for (const empty of [false, true]) {
    const v: CandidateInput = structuredClone(c);
    v.id = `${c.id}|p${pm}|c${cm}|${inc}|${empty ? "empty" : "full"}`;
    v.markets = v.markets.map((m) => ({ ...m, sellingPrice: m.sellingPrice * pm }));
    v.sourcing = { ...v.sourcing, unitCost: v.sourcing.unitCost * cm, incoterm: inc };
    if (inc === "DDP") v.sourcing.ddpTransitDays = 25;
    else v.sourcing.freight ??= { mode: "SEA_LCL", ratePerCbm: 120, currency: "USD", transitDays: 30, fixedCostPerShipment: 1200, insuranceRate: 0.004 };
    if (empty) {
      v.signals = { ...v.signals, competitors: [], keywords: [], monthlySales12m: [], monthlyUnits: 0, bsr90dAvg: 0, bsr365dAvg: 0, ppcConversionRate: 0 };
      delete v.social; delete v.reviews;
    }
    out.push(v);
  }
  return out;
};

let n = 0;
for (const base of SANDBOX_CANDIDATES) {
  for (const v of variants(base)) {
    n++;
    let r;
    try { r = evaluateCandidate(v, { evaluatedAt: at }); } catch (e) { report(`THROW ${(e as Error).message.slice(0, 90)}`, v.id); continue; }
    finite(r.metrics.map((m) => ({ score: m.score, points: m.points, components: m.components })), "metrics", v.id);
    finite(r.totalScore, "totalScore", v.id);
    if (r.totalScore < 0 || r.totalScore > 100) report("SCORE_OUT_OF_RANGE", v.id);
    const sum = r.metrics.reduce((s, m) => s + m.points, 0);
    if (Math.abs(sum - r.totalScore) > 0.011) report("SCORE_SUM_MISMATCH", `${v.id} ${sum} vs ${r.totalScore}`);
    for (const m of r.metrics) if (m.score < 0 || m.score > 1) report(`METRIC_SCORE_RANGE ${m.id}`, v.id);
    for (const m of r.metrics) for (const [k, c] of Object.entries(m.components)) if (c < 0 || c > 1.0000001) report(`COMPONENT_RANGE ${m.id}.${k}`, `${v.id} ${c}`);
    if (r.verdict !== decideVerdict(r.totalScore, r.metrics, DEFAULT_POLICY).verdict) report("VERDICT_MISMATCH", v.id);
    if (r.verdict === "PASS" && (r.knockouts.length || r.metrics.some((m) => !m.dataComplete))) report("PASS_WITH_KO_OR_MISSING", v.id);
    const ue = r.unitEconomics[v.primaryMarketplace]!;
    if (ue.netMargin < 0.3 && !r.knockouts.some((k) => k.code === "NET_MARGIN_BELOW_MIN")) report("MARGIN_KO_MISSING", v.id);
    // JSON round-trip: what Postgres JSONB will store (Infinity → null)
    const json = JSON.parse(JSON.stringify(r.unitEconomics));
    for (const [mp, e] of Object.entries(json) as Array<[string, Record<string, unknown>]>) {
      for (const k of ["netMargin", "roi", "breakEvenAcos", "netProfit"]) if (e[k] === null) report(`JSON_NULL ${k}`, `${v.id} ${mp}`);
    }
    // monotonicity: same variant with a 10 % higher price must not lower the primary margin
    const up = structuredClone(v); up.markets = up.markets.map((m) => ({ ...m, sellingPrice: m.sellingPrice * 1.1 }));
    try {
      const r2 = evaluateCandidate(up, { evaluatedAt: at });
      if (r2.unitEconomics[v.primaryMarketplace]!.netProfit < ue.netProfit - 1e-9) report("PROFIT_NOT_MONOTONIC_IN_PRICE", v.id);
    } catch { /* reported above */ }
    // determinism
    if (evaluateCandidate(v, { evaluatedAt: at }).inputHash !== r.inputHash) report("NON_DETERMINISTIC", v.id);
  }
}
console.log(`${n} variantes evaluadas`);
for (const [code, p] of [...problems].sort((a, b) => b[1].n - a[1].n)) console.log(`${String(p.n).padStart(5)}  ${code}   e.g. ${p.example}`);
if (!problems.size) console.log("sin problemas");
