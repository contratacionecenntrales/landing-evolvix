/**
 * Mejora 4 · Second demand source next to Helium 10 (policy `evolvix-demand-2026.12`).
 *
 * Helium 10 gives the demand of the niche at the moment of the export (Xray: monthly sales of the top 10). The marketplace
 * sync reads the live BSR of our listings from SP-API every 6 h. Joining both:
 * - a BSR → monthly units curve is fitted on the niche's own Xray rows (log-log least squares: units = e^a · BSR^b), so no
 *   coefficient is invented; it is rejected if it has too few points, a poor fit or units that do not fall with the rank;
 * - the curve turns today's SP-API BSR of the product's listing (same marketplace as the Xray) into an estimate of monthly
 *   units, always marked `estimated`;
 * - the estimate is compared with the demand the evaluation used (Helium 10 `monthlyUnits`, typical top-10 seller):
 *   beyond the policy ratio the demand moved since the export (or the export is not representative) → re-export Xray.
 * It informs, never changes an evaluation. Pure: points, BSR and units in; verdict out.
 */
export const DEMAND_POLICY = {
  version: "evolvix-demand-2026.12",
  curve: { minPoints: 5, minR2: 0.5 },
  /** est / Helium 10 outside [1/maxRatio, maxRatio] → DIVERGENT. */
  maxRatio: 1.5,
  /** A BSR observation older than this does not count (the sync runs every 6 h). */
  maxBsrAgeDays: 3,
} as const;
export type DemandPolicy = { version: string; curve: { minPoints: number; minR2: number }; maxRatio: number; maxBsrAgeDays: number };

export interface BsrCurve { a: number; b: number; r2: number; points: number; bsrMin: number; bsrMax: number }

/** log-log least squares over (BSR, monthly units) with both > 0; null when it does not describe the niche. */
export function fitBsrCurve(points: Array<{ bsr: number; units: number }>, policy: DemandPolicy = DEMAND_POLICY): BsrCurve | null {
  const pts = points.filter((p) => Number.isFinite(p.bsr) && Number.isFinite(p.units) && p.bsr > 0 && p.units > 0);
  if (pts.length < policy.curve.minPoints) return null;
  const xs = pts.map((p) => Math.log(p.bsr));
  const ys = pts.map((p) => Math.log(p.units));
  const n = pts.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  if (sxx === 0) return null;
  const b = xs.reduce((s, x, i) => s + (x - mx) * (ys[i]! - my), 0) / sxx;
  const a = my - b * mx;
  const sst = ys.reduce((s, y) => s + (y - my) ** 2, 0);
  const sse = ys.reduce((s, y, i) => s + (y - (a + b * xs[i]!)) ** 2, 0);
  const r2 = sst === 0 ? 0 : 1 - sse / sst;
  if (b >= 0 || r2 < policy.curve.minR2) return null;
  return { a, b, r2, points: n, bsrMin: Math.min(...pts.map((p) => p.bsr)), bsrMax: Math.max(...pts.map((p) => p.bsr)) };
}

export const unitsFromBsr = (c: BsrCurve, bsr: number) => Math.exp(c.a + c.b * Math.log(bsr));

export type DemandStatus = "CONSISTENT" | "DIVERGENT" | "NO_CURVE" | "NO_BSR" | "NO_HELIUM10";
export interface DemandCheck {
  status: DemandStatus;
  helium10Units: number | null;
  bsr: number | null;
  bsrObservedAt: string | null;
  estimatedUnits: number | null;
  /** estimated / Helium 10. */
  ratio: number | null;
  /** The BSR is outside the range the curve was fitted on (extrapolation: less reliable). */
  extrapolated: boolean;
  curve: BsrCurve | null;
  estimated: true;
  detail: string;
}

export function demandSecondOpinion(o: {
  helium10Units: number | null; bsr: number | null; bsrObservedAt: string | null; now: string;
  points: Array<{ bsr: number; units: number }>;
}, policy: DemandPolicy = DEMAND_POLICY): DemandCheck {
  const curve = fitBsrCurve(o.points, policy);
  const fresh = o.bsr !== null && o.bsr > 0 && o.bsrObservedAt !== null && new Date(o.now).getTime() - new Date(o.bsrObservedAt).getTime() <= policy.maxBsrAgeDays * 86_400_000;
  const base = { helium10Units: o.helium10Units, bsr: o.bsr, bsrObservedAt: o.bsrObservedAt, curve, estimated: true as const, estimatedUnits: null, ratio: null, extrapolated: false };
  if (!o.helium10Units || o.helium10Units <= 0) return { ...base, status: "NO_HELIUM10", detail: "La evaluación no tiene la demanda de Helium 10 (Xray)." };
  if (!curve) return { ...base, status: "NO_CURVE", detail: `El Xray del nicho no basta para ajustar la curva BSR → unidades (mínimo ${policy.curve.minPoints} filas con BSR y ventas, R² ≥ ${policy.curve.minR2}).` };
  if (!fresh) return { ...base, status: "NO_BSR", detail: `Sin BSR de SP-API de los últimos ${policy.maxBsrAgeDays} días en el marketplace del Xray (sincroniza los marketplaces).` };
  const est = unitsFromBsr(curve, o.bsr!);
  const ratio = est / o.helium10Units;
  const extrapolated = o.bsr! < curve.bsrMin || o.bsr! > curve.bsrMax;
  const divergent = ratio > policy.maxRatio || ratio < 1 / policy.maxRatio;
  const pct = Math.round((ratio - 1) * 100);
  return {
    ...base, estimatedUnits: Math.round(est), ratio, extrapolated,
    status: divergent ? "DIVERGENT" : "CONSISTENT",
    detail: `BSR ${o.bsr} (SP-API) → ~${Math.round(est)} uds/mes estimadas con la curva del Xray (R² ${curve.r2.toFixed(2)}, ${curve.points} filas)`
      + ` frente a ${o.helium10Units} de Helium 10 (${pct >= 0 ? "+" : ""}${pct} %)${extrapolated ? "; fuera del rango del Xray, menos fiable" : ""}.`
      + (divergent ? " La demanda se ha movido desde el export o el export no es representativo: vuelve a exportar Xray." : ""),
  };
}
