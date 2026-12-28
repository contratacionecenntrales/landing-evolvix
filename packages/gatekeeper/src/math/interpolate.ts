/**
 * Piecewise-linear scoring curves.
 *
 * A curve is a list of [x, y] breakpoints sorted by x (ascending). Values below the first
 * breakpoint take the first y; values above the last take the last y. Between breakpoints
 * y is linearly interpolated. y values are sub-scores in [0, 1].
 *
 * Curves can be increasing ("more is better") or decreasing ("less is better") simply by
 * the y values chosen — the function is agnostic.
 */
export type Breakpoint = readonly [x: number, y: number];
export type Curve = readonly Breakpoint[];

export function piecewise(value: number, curve: Curve): number {
  if (curve.length === 0) throw new Error("piecewise: empty curve");
  if (!Number.isFinite(value)) throw new Error(`piecewise: non-finite value ${value}`);
  for (let i = 1; i < curve.length; i++) {
    if (curve[i]![0] < curve[i - 1]![0]) throw new Error("piecewise: breakpoints must be sorted by x");
  }
  const first = curve[0]!;
  const last = curve[curve.length - 1]!;
  if (value <= first[0]) return first[1];
  if (value >= last[0]) return last[1];
  for (let i = 1; i < curve.length; i++) {
    const [x1, y1] = curve[i]!;
    if (value <= x1) {
      const [x0, y0] = curve[i - 1]!;
      if (x1 === x0) return y1;
      return y0 + ((value - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return last[1];
}

export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Weighted mean of sub-scores. Components whose value is `undefined` are dropped and the
 * remaining weights re-normalised. Returns `undefined` if every component is missing.
 */
export function weightedMean(
  parts: ReadonlyArray<{ value: number | undefined; weight: number }>,
): number | undefined {
  let sum = 0;
  let wsum = 0;
  for (const p of parts) {
    if (p.value === undefined) continue;
    sum += p.value * p.weight;
    wsum += p.weight;
  }
  return wsum === 0 ? undefined : sum / wsum;
}
