export function sum(xs: readonly number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return s;
}

export function mean(xs: readonly number[]): number {
  if (xs.length === 0) throw new Error("mean: empty array");
  return sum(xs) / xs.length;
}

/** Population standard deviation (σ). We describe the full observed 12-month window, not a sample. */
export function stdDev(xs: readonly number[]): number {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
}

/** Coefficient of variation σ/μ. Returns Infinity when the mean is 0 and σ > 0. */
export function coefficientOfVariation(xs: readonly number[]): number {
  const m = mean(xs);
  const sd = stdDev(xs);
  if (m === 0) return sd === 0 ? 0 : Number.POSITIVE_INFINITY;
  return sd / m;
}

/** Linear-interpolated percentile (same as Excel PERCENTILE.INC). p in [0, 1]. */
export function percentile(xs: readonly number[], p: number): number {
  if (xs.length === 0) throw new Error("percentile: empty array");
  const sorted = [...xs].sort((a, b) => a - b);
  const rank = p * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return sorted[lo]! + (rank - lo) * (sorted[hi]! - sorted[lo]!);
}

export function median(xs: readonly number[]): number {
  return percentile(xs, 0.5);
}

export function round2(x: number): number {
  return Math.round((x + Number.EPSILON) * 100) / 100;
}

export function round4(x: number): number {
  return Math.round((x + Number.EPSILON) * 10000) / 10000;
}
