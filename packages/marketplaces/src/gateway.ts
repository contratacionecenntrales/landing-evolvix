import { MARKETPLACE_PROFILES, type MarketplaceId } from "@evolvix/gatekeeper";
import { amazonMarketplace, type SpApiRegion } from "./amazon/endpoints.js";
import { amazonFeeQuote, amazonObservation } from "./amazon/map.js";
import type { CatalogItem, ItemOffersPayload, SpApiClient } from "./amazon/sp-api.js";
import { rateCardQuote } from "./fees.js";
import { HttpError, type Clock } from "./http.js";
import { MARKETPLACES_POLICY, type MarketplacesPolicy } from "./policy.js";
import type { TikTokOrderStatement, TikTokShopClient } from "./tiktok/client.js";
import { settlementSample, tiktokObservation, tiktokSettlementQuote } from "./tiktok/map.js";
import type { AmazonMarketView, ConnectorChannel, ConnectorMode, FeeQuote, LaunchSales, LaunchSalesRef, ListingRef, ListingSync, MarketObservation, SyncStepError } from "./types.js";
import type { WalmartClient } from "./walmart/client.js";
import { walmartObservation } from "./walmart/map.js";

export interface Connector<C> { client: C; mode: ConnectorMode }

export interface MarketplaceConnectors {
  amazon: Partial<Record<SpApiRegion, Connector<SpApiClient>>>;
  tiktok: Connector<TikTokShopClient> | null;
  walmart: Connector<WalmartClient> | null;
  /** Why a channel is not configured (LIVE without credentials). */
  unconfigured: Partial<Record<ConnectorChannel | `AMAZON_${SpApiRegion}`, string>>;
}

export type ConnectorStatus = { channel: string; mode: ConnectorMode | "UNCONFIGURED"; detail: string };

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Pulls what each marketplace says about a listing — observation (price, BSR, offers) and fees
 * at our price — through the connectors. Each step fails independently: a partial sync keeps
 * whatever succeeded and records the error.
 */
export class MarketplaceGateway {
  private tiktokOrders: Promise<TikTokOrderStatement[]> | null = null;

  constructor(
    private readonly connectors: MarketplaceConnectors,
    private readonly clock: Clock,
    private readonly policy: MarketplacesPolicy = MARKETPLACES_POLICY,
  ) {}

  status(): ConnectorStatus[] {
    const c = this.connectors;
    const row = (channel: string, conn: Connector<unknown> | null | undefined, key: keyof MarketplaceConnectors["unconfigured"]): ConnectorStatus =>
      conn ? { channel, mode: conn.mode, detail: conn.mode === "LIVE" ? "API oficial" : "respuestas grabadas (SANDBOX)" }
        : { channel, mode: "UNCONFIGURED", detail: c.unconfigured[key] ?? "sin credenciales" };
    return [
      row("Amazon SP-API (NA)", c.amazon.NA, "AMAZON_NA"),
      row("Amazon SP-API (EU)", c.amazon.EU, "AMAZON_EU"),
      row("TikTok Shop", c.tiktok, "TIKTOK"),
      row("Walmart Marketplace", c.walmart, "WALMART"),
    ];
  }

  async sync(listing: ListingRef): Promise<ListingSync> {
    const channel = MARKETPLACE_PROFILES[listing.marketplace].channel;
    const errors: SyncStepError[] = [];
    const observedAt = this.clock().toISOString();
    if (channel === "AMAZON") return this.syncAmazon(listing, observedAt, errors);
    if (channel === "TIKTOK") return this.syncTikTok(listing, observedAt, errors);
    return this.syncWalmart(listing, observedAt, errors);
  }

  private async syncAmazon(listing: ListingRef, observedAt: string, errors: SyncStepError[]): Promise<ListingSync> {
    const mp = amazonMarketplace(listing.marketplace);
    const conn = this.connectors.amazon[mp.region];
    if (!conn) return this.unconfigured(listing, `AMAZON_${mp.region}`);
    const { client, mode } = conn;
    const before = client.calls;
    const asin = listing.externalId;
    const [catalog, offers, fees] = await Promise.all([
      client.getCatalogItem(asin, mp.id).catch((e): CatalogItem | null => { errors.push({ step: "catalog", message: msg(e) }); return null; }),
      client.getItemOffers(asin, mp.id).catch((e): ItemOffersPayload | null => { errors.push({ step: "offers", message: msg(e) }); return null; }),
      client.getMyFeesEstimateForAsin(asin, mp.id, { CurrencyCode: mp.currency, Amount: listing.sellingPrice }, { fba: true, identifier: listing.listingId })
        .then((r) => amazonFeeQuote(listing.marketplace, asin, listing.sellingPrice, mp.currency, r, mode))
        .catch((e): FeeQuote | null => { errors.push({ step: "fees", message: msg(e) }); return null; }),
    ]);
    const observation = catalog || offers ? amazonObservation(listing.marketplace, mp, asin, catalog, offers, observedAt, mode) : null;
    return { listing, mode, observation, fees, errors, calls: client.calls - before };
  }

  /**
   * Cross-market view of an ASIN in one Amazon marketplace (the market study): catalog first —
   * a 404 means the ASIN is not sold there — then offers, then fees at that marketplace's own
   * Buy Box (or lowest offer) price, so every marketplace is judged at the price it really pays.
   */
  async amazonMarketView(asin: string, marketplace: MarketplaceId): Promise<AmazonMarketView> {
    const mp = amazonMarketplace(marketplace);
    const conn = this.connectors.amazon[mp.region];
    const base = { marketplace, asin, observation: null, fees: null, feePrice: null };
    if (!conn) {
      return { ...base, presence: "UNCONFIGURED", mode: "UNCONFIGURED", calls: 0,
        errors: [{ step: "config", message: this.connectors.unconfigured[`AMAZON_${mp.region}`] ?? "conector sin credenciales" }] };
    }
    const { client, mode } = conn;
    // Counted here, not from client.calls: the six marketplaces of a study run concurrently.
    let calls = 1;
    const errors: SyncStepError[] = [];
    const observedAt = this.clock().toISOString();
    let catalog: CatalogItem;
    try {
      catalog = await client.getCatalogItem(asin, mp.id);
    } catch (e) {
      const notListed = e instanceof HttpError && e.status === 404;
      if (!notListed) errors.push({ step: "catalog", message: msg(e) });
      return { ...base, presence: notListed ? "NOT_LISTED" : "ERROR", mode, errors, calls };
    }
    calls++;
    const offers = await client.getItemOffers(asin, mp.id)
      .catch((e): ItemOffersPayload | null => { errors.push({ step: "offers", message: msg(e) }); return null; });
    const observation = amazonObservation(marketplace, mp, asin, catalog, offers, observedAt, mode);
    const feePrice = observation.price ?? observation.lowestPrice ?? null;
    let fees: FeeQuote | null = null;
    if (feePrice !== null) {
      calls++;
      fees = await client.getMyFeesEstimateForAsin(asin, mp.id, { CurrencyCode: mp.currency, Amount: feePrice }, { fba: true, identifier: `study-${asin}` })
        .then((r) => amazonFeeQuote(marketplace, asin, feePrice, mp.currency, r, mode))
        .catch((e): FeeQuote | null => { errors.push({ step: "fees", message: msg(e) }); return null; });
    }
    return { ...base, presence: "LISTED", mode, observation, fees, feePrice, errors, calls };
  }

  private async syncTikTok(listing: ListingRef, observedAt: string, errors: SyncStepError[]): Promise<ListingSync> {
    const conn = this.connectors.tiktok;
    if (!conn) return this.unconfigured(listing, "TIKTOK");
    const { client, mode } = conn;
    const before = client.calls;
    let observation: MarketObservation | null = null;
    try {
      observation = tiktokObservation(listing.marketplace, await client.getProduct(listing.externalId), observedAt, mode);
    } catch (e) { errors.push({ step: "product", message: msg(e) }); }

    let fees: FeeQuote | null = null;
    try {
      const sample = settlementSample(listing.externalId, await this.tiktokSettlements(client));
      if (sample.units >= this.policy.tiktok.minSettledUnits) {
        fees = tiktokSettlementQuote(listing.marketplace, listing.externalId, listing.sellingPrice,
          MARKETPLACE_PROFILES[listing.marketplace].currency, sample, observedAt.slice(0, 10), mode);
      }
    } catch (e) { errors.push({ step: "settlements", message: msg(e) }); }
    fees ??= rateCardQuote(listing, mode);
    return { listing, mode, observation, fees, errors, calls: client.calls - before };
  }

  private async syncWalmart(listing: ListingRef, observedAt: string, errors: SyncStepError[]): Promise<ListingSync> {
    const conn = this.connectors.walmart;
    if (!conn) return this.unconfigured(listing, "WALMART");
    const { client, mode } = conn;
    const before = client.calls;
    let observation: MarketObservation | null = null;
    try {
      observation = walmartObservation(listing.marketplace, listing.externalId, await client.searchCatalog(listing.productName), observedAt, mode);
      if (!observation) errors.push({ step: "search", message: `el artículo ${listing.externalId} no aparece en la búsqueda de Walmart` });
    } catch (e) { errors.push({ step: "search", message: msg(e) }); }
    return { listing, mode, observation, fees: rateCardQuote(listing, mode), errors, calls: client.calls - before };
  }

  /**
   * F11 · sales of a launched product over [from, to): Amazon through the Sales API (units, orders, sales) and
   * the fee estimate at the real average price; TikTok Shop through its settled orders (units, revenue,
   * effective commission, FBT and affiliate costs). Walmart has no sales connector yet. Nothing is estimated
   * here: a figure the API does not give stays null and the error says why.
   */
  async launchSales(ref: LaunchSalesRef): Promise<LaunchSales> {
    const profile = MARKETPLACE_PROFILES[ref.marketplace];
    const maxFrom = ref.to.getTime() - this.policy.sales.maxWindowDays * 86_400_000;
    const from = new Date(Math.max(ref.from.getTime(), maxFrom));
    const base: LaunchSales = {
      marketplace: ref.marketplace, externalId: ref.externalId, mode: "UNCONFIGURED", source: null,
      from: from.toISOString(), to: ref.to.toISOString(), units: null, orders: null, grossRevenue: null,
      currency: profile.currency, fees: null, affiliateCost: null, truncated: false, errors: [], calls: 0,
    };
    if (from.getTime() >= ref.to.getTime()) return { ...base, errors: [{ step: "window", message: "la fecha de lanzamiento es posterior a la lectura" }] };

    if (profile.channel === "AMAZON") {
      const mp = amazonMarketplace(ref.marketplace);
      const conn = this.connectors.amazon[mp.region];
      if (!conn) return { ...base, errors: [{ step: "config", message: this.connectors.unconfigured[`AMAZON_${mp.region}`] ?? "conector sin credenciales" }] };
      const out: LaunchSales = { ...base, mode: conn.mode, source: "SP_API_SALES", calls: 1 };
      try {
        const m = await conn.client.getOrderMetrics(ref.externalId, mp.id, from, ref.to);
        out.units = m.unitCount;
        out.orders = m.orderCount;
        out.grossRevenue = Number(m.totalSales.amount);
        out.currency = m.totalSales.currencyCode || mp.currency;
      } catch (e) {
        out.errors.push({ step: "sales", message: msg(e) });
        return out;
      }
      if (out.units && out.grossRevenue) {
        // fees as the marketplace computes them at the price buyers really paid (2 decimals, like any price)
        const price = Math.round((out.grossRevenue / out.units) * 100) / 100;
        out.calls++;
        out.fees = await conn.client.getMyFeesEstimateForAsin(ref.externalId, mp.id, { CurrencyCode: mp.currency, Amount: price }, { fba: true, identifier: `sales-${ref.externalId}` })
          .then((r) => amazonFeeQuote(ref.marketplace, ref.externalId, price, mp.currency, r, conn.mode))
          .catch((e): FeeQuote | null => { out.errors.push({ step: "fees", message: msg(e) }); return null; });
      }
      return out;
    }

    if (profile.channel === "TIKTOK") {
      const conn = this.connectors.tiktok;
      if (!conn) return { ...base, errors: [{ step: "config", message: this.connectors.unconfigured.TIKTOK ?? "conector sin credenciales" }] };
      const { client, mode } = conn;
      const before = client.calls;
      const out: LaunchSales = { ...base, mode, source: "TIKTOK_SETTLEMENTS" };
      try {
        const { orders, truncated } = await this.settledOrders(client, from, ref.to);
        const sample = settlementSample(ref.externalId, orders);
        out.truncated = truncated;
        out.units = sample.units;
        out.orders = sample.orders;
        out.grossRevenue = sample.revenue;
        out.affiliateCost = sample.affiliate;
        out.currency = orders[0]?.currency ?? profile.currency;
        if (sample.units > 0 && sample.revenue > 0) {
          const price = Math.round((sample.revenue / sample.units) * 100) / 100;
          out.fees = tiktokSettlementQuote(ref.marketplace, ref.externalId, price, profile.currency, sample, ref.to.toISOString().slice(0, 10), mode);
        }
      } catch (e) { out.errors.push({ step: "settlements", message: msg(e) }); }
      out.calls = client.calls - before;
      return out;
    }

    return { ...base, mode: this.connectors.walmart?.mode ?? "UNCONFIGURED",
      errors: [{ step: "sales", message: "Walmart: la lectura de ventas no está conectada todavía; registra el resultado a mano" }] };
  }

  /** Every settled order of the window, walking the pages up to the policy caps. */
  private async settledOrders(client: TikTokShopClient, from: Date, to: Date): Promise<{ orders: TikTokOrderStatement[]; truncated: boolean }> {
    const caps = this.policy.sales.tiktok;
    const fromUnix = Math.floor(from.getTime() / 1000);
    const toUnix = Math.floor(to.getTime() / 1000);
    let truncated = false;
    const statements: string[] = [];
    let token: string | undefined;
    for (let page = 0; ; page++) {
      if (page >= caps.maxStatementPages) { truncated = true; break; }
      const r = await client.statementsPage(fromUnix, toUnix, token);
      for (const st of r.statements) if (!statements.includes(st.id)) statements.push(st.id);
      if (!r.nextPageToken) break;
      token = r.nextPageToken;
    }
    const orderIds: string[] = [];
    for (const id of statements) {
      let t: string | undefined;
      for (let page = 0; ; page++) {
        if (page >= caps.maxStatementOrderPages) { truncated = true; break; }
        const r = await client.statementOrderIdsPage(id, t);
        for (const o of r.orderIds) if (!orderIds.includes(o)) orderIds.push(o);
        if (!r.nextPageToken) break;
        t = r.nextPageToken;
      }
    }
    if (orderIds.length > caps.maxOrders) truncated = true;
    const orders: TikTokOrderStatement[] = [];
    for (const id of orderIds.slice(0, caps.maxOrders)) orders.push(await client.orderStatement(id));
    return { orders, truncated };
  }

  /** Settled orders of the window, fetched once per gateway (shared by every TikTok listing of a run). */
  private tiktokSettlements(client: TikTokShopClient): Promise<TikTokOrderStatement[]> {
    this.tiktokOrders ??= (async () => {
      const to = Math.floor(this.clock().getTime() / 1000);
      const from = to - this.policy.tiktok.settlementWindowDays * 86_400;
      const statements = (await client.statements(from, to)).slice(0, this.policy.tiktok.maxStatements);
      const orderIds: string[] = [];
      for (const s of statements) {
        for (const id of await client.statementOrderIds(s.id)) if (!orderIds.includes(id)) orderIds.push(id);
      }
      const out: TikTokOrderStatement[] = [];
      for (const id of orderIds.slice(0, this.policy.tiktok.maxOrders)) out.push(await client.orderStatement(id));
      return out;
    })();
    return this.tiktokOrders;
  }

  private unconfigured(listing: ListingRef, key: keyof MarketplaceConnectors["unconfigured"]): ListingSync {
    return {
      listing, mode: "LIVE", observation: null, fees: null, calls: 0,
      errors: [{ step: "config", message: this.connectors.unconfigured[key] ?? "conector sin credenciales" }],
    };
  }
}
