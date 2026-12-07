import {
  amazonFeeQuote, amazonImages, amazonMarketplace, HttpError, LwaTokenProvider, SpApiClient, WalmartClient,
  type CatalogItem, type Clock, type Sleep, type SpApiRegion, type Transport,
} from "@evolvix/marketplaces";
import type { MarketplaceId } from "@evolvix/gatekeeper";
import { enforceContract } from "./contracts.js";
import { INTEL_POLICY, type IntelMarket, type IntelPolicy } from "../policy.js";
import type { CallTrace, ConnectorMode, FactoryOffer, MetaAd, PresenceListing, PresenceMarketplace, TikTokProduct } from "../types.js";
import { factoryOffer, metaAdFromGraph, metaAdFromScraper, scrapedListing, tiktokProduct } from "./normalize.js";
import { ApifyClient, apifyInput } from "./providers/apify.js";
import { BrightDataClient } from "./providers/brightdata.js";
import { MetaGraphClient } from "./providers/meta-graph.js";
import { traced } from "./trace.js";

export class SourceNotConfiguredError extends Error {
  constructor(readonly source: string, reason: string) {
    super(`${source} sin configurar: ${reason}`);
    this.name = "SourceNotConfiguredError";
  }
}

export type AmazonPresenceMarketplace = Extract<PresenceMarketplace, `AMAZON_${string}`>;

/** Everything a scout can ask the outside world. One instance per scout run (its own call trace). */
export interface IntelSources {
  mode: ConnectorMode;
  tiktok(keyword: string, market: IntelMarket): Promise<TikTokProduct[]>;
  /** EU countries through the official Graph API (`ad_type=ALL`). */
  metaGraph(keyword: string, countries: string[], onPage?: (page: number, items: number) => void): Promise<MetaAd[]>;
  /** US/UK commercial ads through the Ad Library scraper. */
  metaScraper(keyword: string, country: string): Promise<MetaAd[]>;
  factory(keyword: string, platform: FactoryOffer["platform"], onProgress?: (status: string) => void): Promise<FactoryOffer[]>;
  /** Keyword search in one Amazon marketplace; the first `withOffers` results get Buy Box + SP-API fees. */
  amazonSearch(keyword: string, marketplace: AmazonPresenceMarketplace, withOffers: number): Promise<{ total: number; listings: PresenceListing[] }>;
  /** The same ASIN in another Amazon marketplace; null = not sold there (catalog 404). */
  amazonAsin(asin: string, marketplace: AmazonPresenceMarketplace, withFees: boolean): Promise<PresenceListing | null>;
  walmartSearch(keyword: string): Promise<PresenceListing[]>;
  scraped(keyword: string, marketplace: "TEMU_US" | "ALIEXPRESS_US" | "TIKTOK_US"): Promise<PresenceListing[]>;
}

export interface SourceConfig {
  mode: ConnectorMode;
  apify: { token: string; actors: Partial<Record<"TIKTOK" | "META" | "ALIBABA" | "1688" | "TEMU" | "ALIEXPRESS", { actor: string; input?: string }>> } | null;
  brightData: { token: string; alibabaDataset?: string; pollMs: number; maxPolls: number } | null;
  metaToken: string | null;
  factoryProvider: Record<FactoryOffer["platform"], "APIFY" | "BRIGHTDATA">;
  amazon: Partial<Record<SpApiRegion, { clientId: string; clientSecret: string; refreshToken: string }>>;
  walmart: { clientId: string; clientSecret: string } | null;
  unconfigured: Record<string, string>;
}

const AMAZON_ID: Record<AmazonPresenceMarketplace, MarketplaceId> = {
  AMAZON_US: "AMAZON_US", AMAZON_UK: "AMAZON_UK", AMAZON_DE: "AMAZON_DE", AMAZON_FR: "AMAZON_FR", AMAZON_IT: "AMAZON_IT", AMAZON_ES: "AMAZON_ES",
};

/** Builds the sources of one scout run over a base transport, tracing every call into `sink`. */
export function buildSources(
  cfg: SourceConfig, base: Transport, sink: (c: CallTrace) => void,
  deps: { clock: Clock; sleep: Sleep; correlationId: () => string; now?: () => number; policy?: IntelPolicy },
): IntelSources {
  const policy = deps.policy ?? INTEL_POLICY;
  const transport = traced(base, sink, deps.now);
  const apify = cfg.apify ? new ApifyClient(cfg.apify.token, transport) : null;
  const bright = cfg.brightData ? new BrightDataClient(cfg.brightData.token, transport, deps.sleep, cfg.brightData) : null;
  const meta = cfg.metaToken ? new MetaGraphClient(cfg.metaToken, transport, policy.meta.graphApiVersion) : null;
  const sp: Partial<Record<SpApiRegion, SpApiClient>> = {};
  for (const [region, c] of Object.entries(cfg.amazon) as Array<[SpApiRegion, { clientId: string; clientSecret: string; refreshToken: string }]>) {
    sp[region] = new SpApiClient(region, new LwaTokenProvider(c, transport, deps.clock), transport);
  }
  const walmart = cfg.walmart ? new WalmartClient(cfg.walmart, transport, deps.clock, deps.correlationId) : null;

  const actor = (k: keyof NonNullable<SourceConfig["apify"]>["actors"], source: string) => {
    const a = cfg.apify?.actors[k];
    if (!apify || !a) throw new SourceNotConfiguredError(source, cfg.unconfigured[source] ?? `falta APIFY_TOKEN o el actor de ${source}`);
    return { client: apify, ...a };
  };
  const spFor = (mp: AmazonPresenceMarketplace) => {
    const m = amazonMarketplace(AMAZON_ID[mp]);
    const c = sp[m.region];
    if (!c) throw new SourceNotConfiguredError(`Amazon SP-API (${m.region})`, cfg.unconfigured[`AMAZON_${m.region}`] ?? "faltan credenciales LWA");
    return { client: c, m };
  };

  const listingFromCatalog = (mp: AmazonPresenceMarketplace, item: CatalogItem, marketplaceId: string, currency: string): PresenceListing => {
    const summary = item.summaries?.find((s) => s.marketplaceId === marketplaceId);
    const ranks = item.salesRanks?.find((r) => r.marketplaceId === marketplaceId);
    const main = ranks?.displayGroupRanks?.[0] ?? ranks?.classificationRanks?.[0];
    const l: PresenceListing = { id: `${mp}-${item.asin}`, marketplace: mp, title: summary?.itemName ?? item.asin, currency, source: "SP_API",
      url: `https://www.amazon.${({ AMAZON_US: "com", AMAZON_UK: "co.uk", AMAZON_DE: "de", AMAZON_FR: "fr", AMAZON_IT: "it", AMAZON_ES: "es" } as const)[mp]}/dp/${item.asin}` };
    if (main) { l.bsr = main.rank; l.bsrCategory = main.title; }
    const img = amazonImages(item, marketplaceId)[0];
    if (img) l.imageUrl = img.url;
    return l;
  };

  const enrichOffers = async (mp: AmazonPresenceMarketplace, asin: string, l: PresenceListing, withFees: boolean) => {
    const { client, m } = spFor(mp);
    const offers = await client.getItemOffers(asin, m.id);
    const buyBox = offers.Summary.BuyBoxPrices?.find((p) => p.condition.toLowerCase() === "new");
    const lowest = offers.Summary.LowestPrices?.filter((p) => p.condition.toLowerCase() === "new").map((p) => (p.LandedPrice ?? p.ListingPrice).Amount) ?? [];
    const price = buyBox ? (buyBox.LandedPrice ?? buyBox.ListingPrice).Amount : lowest.length ? Math.min(...lowest) : undefined;
    l.offers = offers.Summary.TotalOfferCount;
    l.amazonRetail = offers.Offers.some((o) => o.SellerId === m.retailSellerId);
    if (price !== undefined) l.price = price;
    if (withFees && price !== undefined) {
      const q = amazonFeeQuote(AMAZON_ID[mp], asin, price, m.currency,
        await client.getMyFeesEstimateForAsin(asin, m.id, { CurrencyCode: m.currency, Amount: price }, { fba: true, identifier: `intel-${asin}` }), cfg.mode);
      l.fees = { referralFee: q.referralFee, fulfillmentFee: q.fulfillmentFee, source: q.sourceLabel };
    }
  };

  return {
    mode: cfg.mode,

    async tiktok(keyword, market) {
      const a = actor("TIKTOK", "TikTok Shop");
      const items = await a.client.run(a.actor, apifyInput(a.input, { query: keyword, country: market, maxItems: policy.tiktok.maxItems }));
      enforceContract("TIKTOK_SHOP", items, policy);
      return items.map((o) => tiktokProduct(o, market, "APIFY")).filter((x): x is TikTokProduct => x !== null);
    },

    async metaGraph(keyword, countries, onPage) {
      if (!meta) throw new SourceNotConfiguredError("Meta Graph API", cfg.unconfigured["META"] ?? "falta META_ADS_ACCESS_TOKEN");
      const raw = await meta.adsArchive({ searchTerms: keyword, countries }, policy.meta.maxPages, onPage);
      return raw.map((a) => metaAdFromGraph(a, countries)).filter((x): x is MetaAd => x !== null);
    },

    async metaScraper(keyword, country) {
      const a = actor("META", "Meta Ad Library (scraper)");
      const items = await a.client.run(a.actor, apifyInput(a.input, { query: keyword, country, maxItems: 50 }));
      enforceContract("META_ADS_SCRAPER", items, policy);
      return items.map((o) => metaAdFromScraper(o, country)).filter((x): x is MetaAd => x !== null);
    },

    async factory(keyword, platform, onProgress) {
      const provider = cfg.factoryProvider[platform];
      let raw: Record<string, unknown>[];
      if (provider === "BRIGHTDATA") {
        if (!bright || !cfg.brightData?.alibabaDataset) throw new SourceNotConfiguredError(`${platform} (Bright Data)`, cfg.unconfigured["BRIGHTDATA"] ?? "faltan BRIGHTDATA_TOKEN o BRIGHTDATA_ALIBABA_DATASET");
        raw = await bright.collect(cfg.brightData.alibabaDataset, [{ keyword, platform: platform.toLowerCase(), limit: policy.factory.maxItems }], (s) => onProgress?.(s));
      } else {
        const a = actor(platform === "ALIBABA" ? "ALIBABA" : "1688", platform === "ALIBABA" ? "Alibaba" : "1688");
        raw = await a.client.run(a.actor, apifyInput(a.input, { query: keyword, country: "CN", maxItems: policy.factory.maxItems }));
      }
      enforceContract("FACTORY", raw, policy);
      const source = provider === "BRIGHTDATA" ? "BRIGHTDATA" : "APIFY";
      return raw.map((o) => factoryOffer(o, platform, source)).filter((x): x is FactoryOffer => x !== null);
    },

    async amazonSearch(keyword, mp, withOffers) {
      const { client, m } = spFor(mp);
      const res = await client.searchCatalogItems(keyword, m.id, 10);
      const listings = res.items.map((it) => listingFromCatalog(mp, it, m.id, m.currency));
      // Search order is relevance; enrich the best sellers first
      const byRank = [...listings].sort((a, b) => (a.bsr ?? Infinity) - (b.bsr ?? Infinity)).slice(0, withOffers);
      for (const l of byRank) await enrichOffers(mp, l.id.slice(mp.length + 1), l, true);
      return { total: res.numberOfResults, listings };
    },

    async amazonAsin(asin, mp, withFees) {
      const { client, m } = spFor(mp);
      let item: CatalogItem;
      try {
        item = await client.getCatalogItem(asin, m.id);
      } catch (e) {
        if (e instanceof HttpError && e.status === 404) return null;
        throw e;
      }
      const l = listingFromCatalog(mp, item, m.id, m.currency);
      await enrichOffers(mp, asin, l, withFees);
      return l;
    },

    async walmartSearch(keyword) {
      if (!walmart) throw new SourceNotConfiguredError("Walmart", cfg.unconfigured["WALMART"] ?? "faltan WALMART_CLIENT_ID y WALMART_CLIENT_SECRET");
      return (await walmart.searchCatalog(keyword)).map((i) => {
        const l: PresenceListing = { id: `WALMART_US-${i.itemId}`, marketplace: "WALMART_US", title: i.title ?? i.itemId, currency: i.price?.currencyUnit ?? "USD", source: "WALMART_API" };
        if (i.price) l.price = i.price.amount;
        if (i.reviewsCount !== undefined) l.reviews = i.reviewsCount;
        if (i.customerRating) l.rating = Number(i.customerRating);
        if (i.offerCount !== undefined) l.offers = i.offerCount;
        return l;
      });
    },

    async scraped(keyword, mp) {
      if (mp === "TIKTOK_US") {
        const a = actor("TIKTOK", "TikTok Shop");
        const items = await a.client.run(a.actor, apifyInput(a.input, { query: keyword, country: "US", maxItems: policy.tiktok.maxItems }));
        enforceContract("TIKTOK_SHOP", items, policy);
        return items.map((o) => tiktokProduct(o, "US", "APIFY")).filter((x): x is TikTokProduct => x !== null).map((p) => {
          const l: PresenceListing = { id: `TIKTOK_US-${p.id}`, marketplace: "TIKTOK_US", title: p.title, currency: p.currency, price: p.price, dailySales: p.sales7d / 7, source: "APIFY" };
          if (p.imageUrl) l.imageUrl = p.imageUrl;
          return l;
        });
      }
      const a = actor(mp === "TEMU_US" ? "TEMU" : "ALIEXPRESS", mp === "TEMU_US" ? "Temu" : "AliExpress");
      const items = await a.client.run(a.actor, apifyInput(a.input, { query: keyword, country: "US", maxItems: 20 }));
      enforceContract("SCRAPED_LISTING", items, policy);
      return items.map((o) => scrapedListing(o, mp)).filter((x): x is PresenceListing => x !== null);
    },
  };
}
