import type { Currency, FxRates } from "../types.js";

/** Convert using rates quoted as units per 1 USD. */
export function convert(amount: number, from: Currency, to: Currency, fx: FxRates): number {
  if (from === to) return amount;
  const rFrom = fx[from];
  const rTo = fx[to];
  if (!(rFrom > 0) || !(rTo > 0)) throw new Error(`fx: missing or invalid rate for ${from}→${to}`);
  return (amount / rFrom) * rTo;
}
