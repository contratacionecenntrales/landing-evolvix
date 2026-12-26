export const CM_PER_INCH = 2.54;
export const KG_PER_LB = 0.45359237;
export const CUBIC_CM_PER_CUBIC_FOOT = 28_316.846592;

export const cmToIn = (cm: number): number => cm / CM_PER_INCH;
export const kgToLb = (kg: number): number => kg / KG_PER_LB;
export const lbToOz = (lb: number): number => lb * 16;

export interface Dimensions {
  /** Packaged product dimensions in centimetres. */
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  /** Packaged unit weight in kilograms. */
  weightKg: number;
}

export const volumeCm3 = (d: Dimensions): number => d.lengthCm * d.widthCm * d.heightCm;
export const volumeCbm = (d: Dimensions): number => volumeCm3(d) / 1_000_000;
export const volumeCubicFeet = (d: Dimensions): number => volumeCm3(d) / CUBIC_CM_PER_CUBIC_FOOT;

/** Sides sorted descending: [longest, median, shortest]. Marketplaces classify on sorted sides. */
export function sortedSidesCm(d: Dimensions): [number, number, number] {
  const s = [d.lengthCm, d.widthCm, d.heightCm].sort((a, b) => b - a);
  return [s[0]!, s[1]!, s[2]!];
}

/** Dimensional weight. `divisor` is in cm³/kg (e.g. 6000 air freight, 5000 express/Amazon EU). */
export const dimWeightKg = (d: Dimensions, divisorCm3PerKg: number): number => volumeCm3(d) / divisorCm3PerKg;

/** Amazon US dimensional weight: in³ / 139 → lb. */
export function amazonUsDimWeightLb(d: Dimensions): number {
  const [l, w, h] = sortedSidesCm(d).map(cmToIn) as [number, number, number];
  // Amazon applies a minimum width and height of 2 inches for dim-weight purposes.
  return (l * Math.max(w, 2) * Math.max(h, 2)) / 139;
}
