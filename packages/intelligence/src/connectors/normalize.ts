/**
 * Scraper/API item → normalised item. Field names differ between actors and datasets, so each
 * field accepts a list of aliases (like the Helium 10 column aliases). Verify against the first
 * real run of each actor: if a field is missing, add its alias here — nothing else changes.
 */
import type { IntelMarket } from "../policy.js";
import type { DataSource, FactoryOffer, MetaAd, PresenceListing, PresenceMarketplace, TikTokProduct, ViralVideo } from "../types.js";
import type { AdsArchiveItem } from "./providers/meta-graph.js";
import { bool, isoDate, num, pick, rate, str } from "./trace.js";

type Obj = Record<string, unknown>;
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);

export function tiktokProduct(o: Obj, market: IntelMarket, source: DataSource): TikTokProduct | null {
  const id = str(pick(o, ["product_id", "productId", "id", "item_id"]));
  const title = str(pick(o, ["title", "product_title", "productName", "name"]));
  if (!id || !title) return null;
  const daily = arr(pick(o, ["daily_sales", "dailySales", "sales_trend"])).map((x) => num(x) ?? 0);
  const sales7d = num(pick(o, ["sold_count_7d", "sales_7d", "sales7d", "unitsSold7d"])) ?? daily.slice(-7).reduce((a, b) => a + b, 0);
  const salesPrev7d = num(pick(o, ["sold_count_prev_7d", "sales_prev_7d", "salesPrev7d"])) ?? daily.slice(-14, -7).reduce((a, b) => a + b, 0);
  const videos: ViralVideo[] = arr(pick(o, ["videos", "top_videos", "topVideos"])).map((v) => ({
    id: str(pick(v, ["id", "video_id", "videoId"])),
    caption: str(pick(v, ["desc", "caption", "text", "description"])),
    hookText: str(pick(v, ["hook_text", "hookText", "first_3s_text", "transcript_3s"])),
    views: num(pick(v, ["play_count", "views", "playCount"])) ?? 0,
    likes: num(pick(v, ["digg_count", "likes", "diggCount"])) ?? 0,
    comments: num(pick(v, ["comment_count", "comments", "commentCount"])) ?? 0,
    shares: num(pick(v, ["share_count", "shares", "shareCount"])) ?? 0,
    durationSec: num(pick(v, ["duration", "duration_sec", "durationSec"])) ?? 0,
  })).filter((v) => v.id);
  const priceRaw = pick(o, ["price.amount", "price", "sale_price", "salePrice"]);
  const p: TikTokProduct = {
    id: `tt-${market}-${id}`, market, title,
    price: num(priceRaw) ?? 0,
    currency: str(pick(o, ["price.currency", "currency"])) || (market === "US" ? "USD" : market === "UK" ? "GBP" : "EUR"),
    dailySales: daily, sales7d, salesPrev7d,
    commissionRate: rate(pick(o, ["commission_rate", "commissionRate", "affiliate_commission"])),
    creators: num(pick(o, ["creator_count", "creators", "creatorCount", "influencer_count"])) ?? 0,
    videos: num(pick(o, ["video_count", "videos_count", "videoCount"])) ?? videos.length,
    engagementRate: rate(pick(o, ["engagement_rate", "engagementRate", "avg_engagement_rate"])),
    topVideos: videos, source,
  };
  const img = str(pick(o, ["cover", "image", "cover_url", "imageUrl", "main_image"]));
  if (img) p.imageUrl = img;
  const url = str(pick(o, ["product_url", "url", "productUrl"]));
  if (url) p.url = url;
  const shop = str(pick(o, ["shop_name", "shopName", "seller_name"]));
  if (shop) p.shopName = shop;
  const cat = str(pick(o, ["category", "category_name", "categoryName"]));
  if (cat) p.category = cat;
  return p;
}

export function metaAdFromGraph(a: AdsArchiveItem, countries: string[]): MetaAd | null {
  const start = isoDate(a.ad_delivery_start_time ?? a.ad_creation_time);
  if (!a.id || !start) return null;
  const located = (a.target_locations ?? []).filter((l) => !l.excluded).map((l) => l.name).filter((n) => countries.includes(n));
  const ad: MetaAd = {
    id: `meta-${a.id}`, pageId: a.page_id ?? "", pageName: a.page_name ?? "",
    countries: located.length ? located : countries,
    body: a.ad_creative_bodies?.[0] ?? "", title: a.ad_creative_link_titles?.[0] ?? "",
    caption: a.ad_creative_link_captions?.[0] ?? "", description: a.ad_creative_link_descriptions?.[0] ?? "",
    startDate: start, stopDate: isoDate(a.ad_delivery_stop_time), platforms: a.publisher_platforms ?? [], source: "META_GRAPH",
  };
  if (a.ad_snapshot_url) ad.snapshotUrl = a.ad_snapshot_url;
  if (typeof a.eu_total_reach === "number") ad.euReach = a.eu_total_reach;
  return ad;
}

export function metaAdFromScraper(o: Obj, country: string): MetaAd | null {
  const id = str(pick(o, ["adArchiveID", "ad_archive_id", "adArchiveId", "id"]));
  const start = isoDate(pick(o, ["startDate", "start_date", "ad_delivery_start_time"]));
  if (!id || !start) return null;
  const active = pick(o, ["isActive", "is_active"]);
  const stop = active === true ? null : isoDate(pick(o, ["endDate", "end_date", "ad_delivery_stop_time"]));
  const ad: MetaAd = {
    id: `meta-${id}`,
    pageId: str(pick(o, ["pageID", "page_id", "pageId"])), pageName: str(pick(o, ["pageName", "page_name"])),
    countries: [country],
    body: str(pick(o, ["snapshot.body.text", "snapshot.body", "body", "ad_creative_body"])),
    title: str(pick(o, ["snapshot.title", "title", "ad_creative_link_title"])),
    caption: str(pick(o, ["snapshot.caption", "caption", "ad_creative_link_caption"])),
    description: str(pick(o, ["snapshot.link_description", "link_description", "description"])),
    startDate: start, stopDate: stop,
    platforms: (pick(o, ["publisherPlatform", "publisher_platforms", "platforms"]) as string[] | undefined) ?? [],
    source: "APIFY",
  };
  const link = str(pick(o, ["snapshot.link_url", "link_url", "linkUrl"]));
  if (link) ad.linkUrl = link;
  const img = str(pick(o, ["snapshot.images.0.original_image_url", "snapshot.images.0.resized_image_url", "image", "imageUrl"]));
  if (img) ad.imageUrl = img;
  const snap = str(pick(o, ["snapshot_url", "adSnapshotUrl", "url"]));
  if (snap) ad.snapshotUrl = snap;
  return ad;
}

export function factoryOffer(o: Obj, platform: FactoryOffer["platform"], source: DataSource): FactoryOffer | null {
  const id = str(pick(o, ["product_id", "productId", "offer_id", "offerId", "id"]));
  const title = str(pick(o, ["title", "product_title", "subject", "name"]));
  if (!id || !title) return null;
  const tiers = arr(pick(o, ["price_tiers", "priceTiers", "prices", "price_ranges"]))
    .map((t) => ({ minQty: num(pick(t, ["min_qty", "minQty", "min", "quantity"])) ?? 1, price: num(pick(t, ["price", "unit_price"])) ?? Number.NaN }))
    .filter((t) => Number.isFinite(t.price));
  const single = num(pick(o, ["price", "unit_price"]));
  if (!tiers.length && single !== null) tiers.push({ minQty: 1, price: single });
  if (!tiers.length) return null;
  const custom = (pick(o, ["customization", "customisation", "services"]) as string[] | undefined) ?? [];
  const has = (s: string) => custom.some((c) => c.toLowerCase().includes(s));
  const currency = (str(pick(o, ["currency"])) || (platform === "1688" ? "CNY" : "USD")).toUpperCase() === "CNY" ? "CNY" : "USD";
  const offer: FactoryOffer = {
    id: `fac-${platform}-${id}`, platform, title,
    supplierName: str(pick(o, ["supplier.name", "supplier_name", "company_name", "shop_name"])),
    supplierYears: num(pick(o, ["supplier.years", "supplier_years", "years_on_platform", "gold_supplier_years"])) ?? 0,
    verified: bool(pick(o, ["supplier.verified", "verified", "verified_supplier"])),
    tradeAssurance: bool(pick(o, ["supplier.trade_assurance", "trade_assurance", "tradeAssurance"])),
    rating: num(pick(o, ["supplier.rating", "rating", "review_score"])),
    currency, incoterm: (str(pick(o, ["incoterm", "trade_term"])) || (platform === "1688" ? "EXW" : "FOB")).toUpperCase() === "EXW" ? "EXW" : "FOB",
    priceTiers: tiers,
    moq: num(pick(o, ["moq", "min_order", "minOrderQuantity"])) ?? Math.min(...tiers.map((t) => t.minQty)),
    productionDays: num(pick(o, ["lead_time_days", "leadTimeDays", "production_days", "delivery_days"])),
    oem: bool(pick(o, ["oem"])) || has("oem"), odm: bool(pick(o, ["odm"])) || has("odm"),
    privateLabel: bool(pick(o, ["private_label", "privateLabel"])) || has("private label") || has("logo"),
    newArrival: bool(pick(o, ["new_arrival", "newArrival", "is_new"])),
    orders30d: num(pick(o, ["orders_30d", "orders30d", "inquiries_30d", "sold_30d"])),
    originCountry: str(pick(o, ["origin", "origin_country", "country"])) || "CN",
    source,
  };
  const L = num(pick(o, ["package.length_cm", "package_length_cm"]));
  const Wd = num(pick(o, ["package.width_cm", "package_width_cm"]));
  const H = num(pick(o, ["package.height_cm", "package_height_cm"]));
  if (L && Wd && H) offer.packageCm = { lengthCm: L, widthCm: Wd, heightCm: H };
  const kg = num(pick(o, ["package.weight_kg", "package_weight_kg", "gross_weight_kg"]));
  if (kg) offer.packageKg = kg;
  const url = str(pick(o, ["url", "product_url", "detail_url"]));
  if (url) offer.url = url;
  const img = str(pick(o, ["image", "main_image", "imageUrl", "image_url"]));
  if (img) offer.imageUrl = img;
  return offer;
}

/** Temu / AliExpress / TikTok Shop US search result → presence listing. */
export function scrapedListing(o: Obj, marketplace: PresenceMarketplace): PresenceListing | null {
  const id = str(pick(o, ["goods_id", "product_id", "productId", "item_id", "id"]));
  const title = str(pick(o, ["title", "product_title", "name"]));
  if (!id || !title) return null;
  const l: PresenceListing = {
    id: `${marketplace}-${id}`, marketplace, title,
    currency: str(pick(o, ["price.currency", "currency"])) || "USD", source: "APIFY",
  };
  const price = num(pick(o, ["price.amount", "sale_price", "price"]));
  if (price !== null) l.price = price;
  const reviews = num(pick(o, ["reviews", "review_count", "reviewCount", "comment_num"]));
  if (reviews !== null) l.reviews = reviews;
  const rating = num(pick(o, ["rating", "star", "score"]));
  if (rating !== null) l.rating = rating;
  const sold7 = num(pick(o, ["sold_count_7d", "sales_7d"]));
  const sold30 = num(pick(o, ["orders_30d", "sold_30d"]));
  if (sold7 !== null) l.dailySales = sold7 / 7;
  else if (sold30 !== null) l.dailySales = sold30 / 30;
  const url = str(pick(o, ["product_url", "url"]));
  if (url) l.url = url;
  const img = str(pick(o, ["cover", "image", "imageUrl"]));
  if (img) l.imageUrl = img;
  return l;
}
