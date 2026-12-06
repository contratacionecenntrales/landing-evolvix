/** Versioned connector policy (sampling windows, retry budget). Configuration, not logic. */
export const MARKETPLACES_POLICY = {
  version: "evolvix-marketplaces-2026.12",
  http: { retries: 4, baseDelayMs: 1000, maxDelayMs: 30_000 },
  tiktok: {
    /** Settlements considered for real fee rates. */
    settlementWindowDays: 30,
    maxStatements: 10,
    maxOrders: 50,
    /** Below this many settled units the rate card is used instead (sample too small). */
    minSettledUnits: 20,
  },
} as const;

export type MarketplacesPolicy = typeof MARKETPLACES_POLICY;
