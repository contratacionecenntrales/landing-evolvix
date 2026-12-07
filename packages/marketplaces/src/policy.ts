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
  /** F11 · sales of launched products (launch results without typing). */
  sales: {
    /** The Sales API serves up to two years; a launch older than that is read over its last 730 days. */
    maxWindowDays: 730,
    /** TikTok has no sales endpoint per product: settled orders are walked. Beyond these caps the reading is marked truncated. */
    tiktok: { maxStatementPages: 20, maxStatementOrderPages: 20, maxOrders: 2000 },
  },
} as const;

export type MarketplacesPolicy = typeof MARKETPLACES_POLICY;
