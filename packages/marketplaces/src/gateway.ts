import { MARKETPLACE_PROFILES, type MarketplaceId } from "@evolvix/gatekeeper";
import { AdsReportPendingError, type AdsProfile, type AdvertisedProductRow, type AmazonAdsClient } from "./amazon/ads.js";
import { amazonMarketplace, type AmazonMarketplace, type SpApiRegion } from "./amazon/endpoints.js";
import { amazonFeeQuote, amazonImages, amazonObservation } from "./amazon/map.js";
import type { TikTokAdsClient, TikTokCampaignDayRow } from "./tiktok/ads.js";
import type { CatalogItem, InventorySummary, ItemOffersPayload, SpApiClient } from "./amazon/sp-api.js";
import { rateCardQuote } from "./fees.js";
import { HttpError, type Clock } from "./http.js";
import { MARKETPLACES_POLICY, type MarketplacesPolicy } from "./policy.js";
import type { TikTokOrderStatement, TikTokShopClient, TikTokSkuTransaction } from "./tiktok/client.js";
import { settlementSample, tiktokObservation, tiktokSettlementQuote } from "./tiktok/map.js";
import type { AmazonMarketView, ProductImage, ConnectorChannel, ConnectorMode, FeeQuote, LaunchAdvertising, LaunchInventory, LaunchSales, RawSample, LaunchSalesRef, ListingRef, ListingSync, MarketObservation, SyncStepError } from "./types.js";
import type { WalmartClient, WalmartSearchItem } from "./walmart/client.js";
import { walmartObservation } from "./walmart/map.js";

export interface Connector<C> { client: C; mode: ConnectorMode }

export interface MarketplaceConnectors {
  amazon: Partial<Record<SpApiRegion, Connector<SpApiClient>>>;
  tiktok: Connector<TikTokShopClient> | null;
  walmart: Connector<WalmartClient> | null;
  /** F11·E2 · Amazon Ads API per region (its own LWA app and refresh token, separate from SP-API). */
  ads?: Partial<Record<SpApiRegion, Connector<AmazonAdsClient>>>;
  /** Mejora 7 · TikTok API for Business (advertiser token): spend of the campaigns of a TikTok Shop product. */
  tiktokAds?: Connector<TikTokAdsClient> | null;
  /** Why a channel is not configured (LIVE without credentials). */
  unconfigured: Partial<Record<ConnectorChannel | `AMAZON_${SpApiRegion}` | `ADS_${SpApiRegion}` | "TIKTOK_ADS", string>>;
}

export type ConnectorStatus = { channel: string; mode: ConnectorMode | "UNCONFIGURED"; detail: string };

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const DAY_MS = 86_400_000;
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
/** Calendar day of an instant in a time zone (en-CA formats as YYYY-MM-DD). */
const dayIn = (at: Date, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0)) || 0;

/**
 * Pulls what each marketplace says about a listing — observation (price, BSR, offers) and fees
 * at our price — through the connectors. Each step fails independently: a partial sync keeps
 * whatever succeeded and records the error.
 */
export class MarketplaceGateway {
  private tiktokOrders: Promise<TikTokOrderStatement[]> | null = null;
  private inventories = new Map<string, Promise<{ summaries: InventorySummary[]; truncated: boolean }>>();
  /** Ads reports of this gateway's run, shared by every launch of a marketplace (key: region|profile|start|end). */
  private adsReports = new Map<string, Promise<AdvertisedProductRow[]>>();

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
      row("Amazon Ads (NA)", c.ads?.NA, "ADS_NA"),
      row("Amazon Ads (EU)", c.ads?.EU, "ADS_EU"),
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

  /**
   * Photos of an ASIN in one Amazon marketplace (catalog only, one call): the niche dossier shows the competitors' photos with it.
   * Never throws: no connector, an ASIN not sold there or an ASIN without a recording (SANDBOX) → no images and the reason.
   */
  async catalogImages(asin: string, marketplace: MarketplaceId): Promise<{ images: ProductImage[]; mode: ConnectorMode | "UNCONFIGURED"; error: string | null }> {
    const mp = amazonMarketplace(marketplace);
    const conn = this.connectors.amazon[mp.region];
    if (!conn) return { images: [], mode: "UNCONFIGURED", error: this.connectors.unconfigured[`AMAZON_${mp.region}`] ?? "conector sin credenciales" };
    try {
      return { images: amazonImages(await conn.client.getCatalogItem(asin, mp.id), mp.id), mode: conn.mode, error: null };
    } catch (e) {
      return { images: [], mode: conn.mode, error: /sin grabación/.test(msg(e)) ? "sin grabación de este ASIN" : e instanceof HttpError && e.status === 404 ? "no se vende en este marketplace" : msg(e) };
    }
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
      currency: profile.currency, fees: null, affiliateCost: null, truncated: false, advertising: null, inventory: null, errors: [], calls: 0,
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
        // the stock does not depend on the sales reading (mejora 6)
        const before = conn.client.calls;
        out.inventory = await this.fbaInventory(ref.externalId, mp, conn.client);
        out.calls += conn.client.calls - before;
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
      out.advertising = await this.advertising(ref.externalId, mp, conn.client, from, ref.to);
      out.calls += out.advertising.calls;
      const callsBefore = conn.client.calls;
      out.inventory = await this.fbaInventory(ref.externalId, mp, conn.client);
      out.calls += conn.client.calls - callsBefore;
      return out;
    }

    if (profile.channel === "TIKTOK") {
      const conn = this.connectors.tiktok;
      if (!conn) return { ...base, errors: [{ step: "config", message: this.connectors.unconfigured.TIKTOK ?? "conector sin credenciales" }] };
      const { client, mode } = conn;
      const before = client.calls;
      const out: LaunchSales = { ...base, mode, source: "TIKTOK_SETTLEMENTS", inventory: unsupportedInventory("TikTok Shop: el stock aún no se lee por API; la cobertura no se calcula") };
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
      if (out.grossRevenue !== null) {
        out.advertising = await this.tiktokAdvertising(ref.externalId, from, ref.to, out.grossRevenue, out.currency);
        out.calls += out.advertising.calls;
      }
      return out;
    }

    return { ...base, mode: this.connectors.walmart?.mode ?? "UNCONFIGURED",
      inventory: unsupportedInventory("Walmart: el stock aún no se lee por API"),
      errors: [{ step: "sales", message: "Walmart: la lectura de ventas no está conectada todavía; registra el resultado a mano" }] };
  }

  /**
   * Mejora 6 · FBA stock of one ASIN: the seller's inventory summaries of the marketplace (walked once per gateway and
   * shared by every launch of that marketplace), summed over the ASIN's SKUs. Never fails the sales reading.
   */
  private async fbaInventory(asin: string, mp: AmazonMarketplace, sp: SpApiClient): Promise<LaunchInventory> {
    const empty: LaunchInventory = { status: "FAILED", source: "SP_API_FBA_INVENTORY", fulfillable: null, inbound: null, reserved: null, unfulfillable: null, skus: 0, truncated: false, detail: null };
    let all = this.inventories.get(mp.id);
    if (!all) {
      all = (async () => {
        const summaries: InventorySummary[] = [];
        let token: string | null = null;
        for (let page = 0; page < this.policy.sales.maxInventoryPages; page++) {
          const r = await sp.getInventorySummaries(mp.id, token);
          summaries.push(...r.summaries);
          token = r.nextToken;
          if (!token) return { summaries, truncated: false };
        }
        return { summaries, truncated: true };
      })();
      this.inventories.set(mp.id, all);
    }
    let read: { summaries: InventorySummary[]; truncated: boolean };
    try { read = await all; } catch (e) { return { ...empty, detail: `FBA Inventory: ${msg(e)}` }; }
    const mine = read.summaries.filter((s) => s.asin === asin);
    if (!mine.length) {
      return { ...empty, status: "NOT_FOUND", truncated: read.truncated,
        detail: read.truncated ? `El ASIN no aparece en las primeras ${this.policy.sales.maxInventoryPages} páginas del inventario FBA` : "El ASIN no tiene stock FBA en este marketplace (¿se envía por FBM o aún no hay envío?)" };
    }
    const sum = (f: (s: InventorySummary) => number | undefined) => mine.reduce((a, s) => a + (f(s) ?? 0), 0);
    return {
      status: "READ", source: "SP_API_FBA_INVENTORY", skus: mine.length, truncated: read.truncated, detail: null,
      fulfillable: sum((s) => s.inventoryDetails?.fulfillableQuantity),
      inbound: sum((s) => (s.inventoryDetails?.inboundWorkingQuantity ?? 0) + (s.inventoryDetails?.inboundShippedQuantity ?? 0) + (s.inventoryDetails?.inboundReceivingQuantity ?? 0)),
      reserved: sum((s) => s.inventoryDetails?.reservedQuantity?.totalReservedQuantity),
      unfulfillable: sum((s) => s.inventoryDetails?.unfulfillableQuantity?.totalUnfulfillableQuantity),
    };
  }

  /** Every settled order of the window, walking the pages up to the policy caps. */
  /**
   * F11·E2 · Sponsored Products spend and attributed sales of our ASIN over the last complete days (policy window,
   * from the launch day if more recent), plus everything the ASIN sold in those same days (Sales API by day, in the
   * advertiser's time zone) as the TACoS base. Never fails the sales reading: a problem is a status with its reason.
   */
  private async advertising(asin: string, mp: AmazonMarketplace, sp: SpApiClient, launch: Date, to: Date): Promise<LaunchAdvertising> {
    const p = this.policy.ads;
    const conn = this.connectors.ads?.[mp.region];
    const empty: LaunchAdvertising = {
      status: "UNCONFIGURED", mode: "UNCONFIGURED", source: null, from: null, to: null, days: 0, timeZone: null, coversLaunch: false,
      spend: null, attributedSales: null, adOrders: null, adUnits: null, clicks: null, impressions: null,
      windowUnits: null, windowGrossRevenue: null, detail: null, calls: 0,
    };
    if (!conn) return { ...empty, detail: this.connectors.unconfigured[`ADS_${mp.region}`] ?? "Amazon Ads sin credenciales" };
    const client = conn.client;
    const before = client.calls;
    const out: LaunchAdvertising = { ...empty, mode: conn.mode, source: "AMAZON_ADS_SPONSORED_PRODUCTS" };
    const done = (o: Partial<LaunchAdvertising>): LaunchAdvertising => ({ ...out, ...o, calls: client.calls - before + (o.calls ?? 0) });
    try {
      const profile = await client.profileFor(mp.id);
      if (!profile) return done({ status: "NO_PROFILE", detail: `La cuenta de Amazon Ads no tiene perfil de vendedor en ${mp.id}: sin campañas en este marketplace o sin acceso.` });
      const tz = profile.timezone || "UTC";
      // complete days only: the window ends yesterday in the advertiser's time zone
      const end = addDays(dayIn(to, tz), -1);
      const launchDay = dayIn(launch, tz);
      const windowStart = addDays(end, -(p.windowDays - 1));
      const start = launchDay > windowStart ? launchDay : windowStart;
      if (start > end) return done({ status: "NOT_AVAILABLE", timeZone: tz, detail: "Aún no hay un día completo de publicidad desde el lanzamiento." });

      // reports aligned to the end of the window (shared by every launch of the marketplace), only those that overlap
      const rows: AdvertisedProductRow[] = [];
      for (let chunkEnd = end; chunkEnd >= start; chunkEnd = addDays(chunkEnd, -p.maxReportDays)) {
        const chunkStart = [addDays(chunkEnd, -(p.maxReportDays - 1)), windowStart].sort().at(-1)!;
        const key = `${mp.region}|${profile.profileId}|${chunkStart}|${chunkEnd}`;
        let report = this.adsReports.get(key);
        if (!report) {
          report = client.advertisedProductReport(profile.profileId, chunkStart, chunkEnd, p);
          this.adsReports.set(key, report);
          report.catch(() => this.adsReports.delete(key));
        }
        // only the chunk's own days: a report never counts a day twice
        rows.push(...(await report).filter((r) => r.date >= chunkStart && r.date <= chunkEnd));
      }
      const mine = rows.filter((r) => r.advertisedAsin === asin && r.date >= start && r.date <= end);
      const r2 = (n: number) => Math.round(n * 100) / 100;
      const sum = (f: (r: AdvertisedProductRow) => unknown) => mine.reduce((a, r) => a + num(f(r)), 0);

      const salesBefore = sp.calls;
      const days = await sp.getDailyOrderMetrics(asin, mp.id, start, end, tz);
      const inWindow = days.filter((d) => { const day = d.interval.slice(0, 10); return day >= start && day <= end; });
      return done({
        status: "READ", from: start, to: end, days: daysBetween(start, end) + 1, timeZone: tz, coversLaunch: start === launchDay,
        spend: r2(sum((r) => r.cost)), attributedSales: r2(sum((r) => r.sales7d)), adOrders: sum((r) => r.purchases7d), adUnits: sum((r) => r.unitsSoldClicks7d),
        clicks: sum((r) => r.clicks), impressions: sum((r) => r.impressions),
        windowUnits: inWindow.reduce((a, d) => a + num(d.unitCount), 0),
        windowGrossRevenue: r2(inWindow.reduce((a, d) => a + num(d.totalSales?.amount), 0)),
        calls: sp.calls - salesBefore,
      });
    } catch (e) {
      if (e instanceof AdsReportPendingError) return done({ status: "PENDING", detail: `${e.message}: la próxima lectura lo recoge.` });
      return done({ status: "FAILED", detail: msg(e) });
    }
  }

  /**
   * Mejora 7 · TikTok Ads spend of the product's campaigns (name carries the TikTok product id) over the whole sales
   * window, in complete days of the advertiser's time zone. The TACoS base is the settled revenue of the same reading.
   * Never fails the sales reading: a problem is a status with its reason.
   */
  private async tiktokAdvertising(productId: string, from: Date, to: Date, settledRevenue: number, currency: string): Promise<LaunchAdvertising> {
    const conn = this.connectors.tiktokAds;
    const empty: LaunchAdvertising = {
      status: "UNCONFIGURED", mode: "UNCONFIGURED", source: null, from: null, to: null, days: 0, timeZone: null, coversLaunch: false,
      spend: null, attributedSales: null, adOrders: null, adUnits: null, clicks: null, impressions: null,
      windowUnits: null, windowGrossRevenue: null, detail: null, calls: 0,
    };
    if (!conn) return { ...empty, detail: this.connectors.unconfigured.TIKTOK_ADS ?? "TikTok Ads sin credenciales" };
    const client = conn.client;
    const before = client.calls;
    const out: LaunchAdvertising = { ...empty, mode: conn.mode, source: "TIKTOK_ADS_CAMPAIGNS" };
    const done = (o: Partial<LaunchAdvertising>): LaunchAdvertising => ({ ...out, ...o, calls: client.calls - before });
    try {
      const adv = await client.advertiser();
      const tz = adv.timezone || "UTC";
      if (adv.currency && adv.currency !== currency) {
        return done({ status: "FAILED", timeZone: tz, detail: `La cuenta de TikTok Ads factura en ${adv.currency} y la tienda vende en ${currency}: el TACoS no se calcula para no mezclar divisas.` });
      }
      const start = dayIn(from, tz);
      const end = addDays(dayIn(to, tz), -1);
      if (start > end) return done({ status: "NOT_AVAILABLE", timeZone: tz, detail: "Aún no hay un día completo de publicidad desde el lanzamiento." });
      const rows: TikTokCampaignDayRow[] = [];
      for (let chunkStart = start; chunkStart <= end; chunkStart = addDays(chunkStart, this.policy.tiktokAds.maxReportDays)) {
        const chunkEnd = [addDays(chunkStart, this.policy.tiktokAds.maxReportDays - 1), end].sort()[0]!;
        rows.push(...(await client.campaignDays(chunkStart, chunkEnd)).filter((r) => r.day >= chunkStart && r.day <= chunkEnd));
      }
      const mine = rows.filter((r) => r.campaignName.includes(productId));
      if (!mine.length) {
        return done({ status: "NOT_AVAILABLE", from: start, to: end, days: daysBetween(start, end) + 1, timeZone: tz,
          detail: `Ninguna campaña de TikTok Ads lleva el id del producto (${productId}) en el nombre: añádelo al nombre de sus campañas o introduce el TACoS a mano.` });
      }
      const r2 = (n: number) => Math.round(n * 100) / 100;
      const sum = (f: (r: TikTokCampaignDayRow) => number) => mine.reduce((a, r) => a + f(r), 0);
      const campaigns = [...new Set(mine.map((r) => r.campaignName))];
      return done({
        status: "READ", from: start, to: end, days: daysBetween(start, end) + 1, timeZone: tz, coversLaunch: true,
        spend: r2(sum((r) => r.spend)), attributedSales: r2(sum((r) => r.attributedValue)), adOrders: sum((r) => r.attributedOrders),
        clicks: sum((r) => r.clicks), impressions: sum((r) => r.impressions),
        windowGrossRevenue: r2(settledRevenue),
        detail: `${campaigns.length} campaña(s): ${campaigns.join(" · ")}`,
      });
    } catch (e) {
      return done({ status: "FAILED", detail: msg(e) });
    }
  }

  // ─── F12 · raw samples for the go-live check (read-only, through the same clients) ───────────────────────

  /** Settled SKU lines of the last `days` days (every product of the shop), as TikTok Finance returns them. */
  async tiktokSettlementSample(days: number): Promise<RawSample<{ orders: number; lines: TikTokSkuTransaction[]; truncated: boolean }>> {
    const conn = this.connectors.tiktok;
    if (!conn) return { mode: "UNCONFIGURED", configured: false, data: null, error: null, note: this.connectors.unconfigured.TIKTOK ?? null, calls: 0 };
    const before = conn.client.calls;
    try {
      const to = this.clock();
      const { orders, truncated } = await this.settledOrders(conn.client, new Date(to.getTime() - days * DAY_MS), to);
      return { mode: conn.mode, configured: true, data: { orders: orders.length, lines: orders.flatMap((o) => o.sku_statement_transactions ?? []), truncated }, error: null, note: null, calls: conn.client.calls - before };
    } catch (e) {
      return { mode: conn.mode, configured: true, data: null, error: msg(e), note: null, calls: conn.client.calls - before };
    }
  }

  /** Walmart catalog search, as the API returns the items. */
  async walmartSample(q: string): Promise<RawSample<WalmartSearchItem[]>> {
    const conn = this.connectors.walmart;
    if (!conn) return { mode: "UNCONFIGURED", configured: false, data: null, error: null, note: this.connectors.unconfigured.WALMART ?? null, calls: 0 };
    try {
      return { mode: conn.mode, configured: true, data: await conn.client.searchCatalog(q), error: null, note: null, calls: 1 };
    } catch (e) {
      return { mode: conn.mode, configured: true, data: null, error: msg(e), note: null, calls: 1 };
    }
  }

  /**
   * Amazon Ads of one region: the advertiser profiles and one daily Sponsored Products report of `day` (yesterday),
   * to check the report columns. A report still being made is a note, not an error.
   */
  async adsSample(region: SpApiRegion, day: string): Promise<RawSample<{ profiles: AdsProfile[]; rows: AdvertisedProductRow[] | null; reportProfile: number | null }>> {
    const conn = this.connectors.ads?.[region];
    if (!conn) return { mode: "UNCONFIGURED", configured: false, data: null, error: null, note: this.connectors.unconfigured[`ADS_${region}`] ?? null, calls: 0 };
    const client = conn.client;
    const before = client.calls;
    const out = (o: Partial<RawSample<{ profiles: AdsProfile[]; rows: AdvertisedProductRow[] | null; reportProfile: number | null }>>) =>
      ({ mode: conn.mode, configured: true, data: null, error: null, note: null, ...o, calls: client.calls - before });
    let profiles: AdsProfile[] = [];
    try {
      profiles = await client.profiles();
      const seller = profiles.find((p) => p.accountInfo?.type === "seller");
      if (!seller) return out({ data: { profiles, rows: null, reportProfile: null }, note: "sin perfiles de vendedor: no hay informe que comprobar" });
      const rows = await client.advertisedProductReport(seller.profileId, day, day, this.policy.ads);
      return out({ data: { profiles, rows, reportProfile: seller.profileId } });
    } catch (e) {
      if (e instanceof AdsReportPendingError) return out({ data: { profiles, rows: null, reportProfile: null }, note: `${e.message}: vuelve a comprobar en unos minutos` });
      return out({ data: profiles.length ? { profiles, rows: null, reportProfile: null } : null, error: msg(e) });
    }
  }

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

const unsupportedInventory = (detail: string): LaunchInventory => ({
  status: "UNSUPPORTED", source: null, fulfillable: null, inbound: null, reserved: null, unfulfillable: null, skus: 0, truncated: false, detail,
});
