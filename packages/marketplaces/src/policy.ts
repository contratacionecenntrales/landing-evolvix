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
    /** Mejora 6 · FBA Inventory summaries are walked per marketplace (all SKUs of the seller); beyond this cap the stock is marked truncated. */
    maxInventoryPages: 20,
  },
  /**
   * F11·E2 · Amazon Ads (Sponsored Products reporting v3). Amazon keeps ~95 days of report data and allows at most
   * 31 days per report: the TACoS is read over the last 90 complete days (or since the launch, if more recent), in
   * reports aligned to the end of the window so every launch of a marketplace shares them.
   */
  /**
   * Mejora 7 · TikTok API for Business: campaigns are attributed to a product when their name carries the TikTok product id
   * (convention, verifiable in Ads Manager); daily reports in chunks of ≤ 30 days, from the launch (sales window cap).
   */
  tiktokAds: { maxReportDays: 30 },
  ads: {
    windowDays: 90,
    maxReportDays: 31,
    /** Polling a report being generated; when it is still pending the reading says so and the next one picks it up. */
    maxPolls: 8,
    pollMs: 15_000,
  },
} as const;

export type MarketplacesPolicy = typeof MARKETPLACES_POLICY;
