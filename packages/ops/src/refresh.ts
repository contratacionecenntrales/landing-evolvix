import { evaluateCandidate, type CandidateInput, type GatekeeperPolicy, type GatekeeperResult } from "@evolvix/gatekeeper";
import { applyFeeQuotes, type FeeChange, type FeeQuote } from "@evolvix/marketplaces";

export interface Refreshed {
  input: CandidateInput;
  result: GatekeeperResult;
  changes: FeeChange[];
}

/**
 * Re-run the Gatekeeper with the latest fee quotes. Null when the quotes change nothing
 * (no new evaluation is stored for an identical input).
 */
export function refreshEvaluation(
  input: CandidateInput, quotes: FeeQuote[], evaluatedAt: Date, policy?: GatekeeperPolicy,
): Refreshed | null {
  const { input: next, changes } = applyFeeQuotes(input, quotes);
  if (!changes.length) return null;
  const result = evaluateCandidate(next, { evaluatedAt, ...(policy ? { policy } : {}) });
  return { input: next, result, changes };
}
