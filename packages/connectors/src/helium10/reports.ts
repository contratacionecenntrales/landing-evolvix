/**
 * Helium 10 export specifications.
 *
 * Each report declares the normalised fields we extract, the header aliases seen across
 * Helium 10 export versions (US/EU locales, old/new column names) and the "signature"
 * headers that identify the report type. Aliases are compared after `normalizeHeader`
 * (lowercase, alphanumerics only), so "Price  $" and "price ($)" both become "price".
 *
 * ⚠️ Helium 10 renames columns from time to time. To support a new variant, add the alias
 * here and a fixture/test — never special-case it in the parser.
 */
import type { AgentKind } from "../responsibility.js";

export type Helium10Report = "XRAY" | "BLACK_BOX" | "CEREBRO" | "MAGNET";
export type FieldType = "string" | "number" | "integer" | "percent" | "boolean";

export interface FieldSpec {
  key: string;
  type: FieldType;
  required: boolean;
  aliases: readonly string[];
}

export interface ReportSpec {
  report: Helium10Report;
  label: string;
  description: string;
  owner: AgentKind;
  /** Normalised headers that strongly identify this report, with weights. */
  signature: ReadonlyArray<readonly [header: string, weight: number]>;
  fields: readonly FieldSpec[];
  /** Cerebro: extra columns named after ASINs hold organic rank per competitor. */
  asinRankColumns?: boolean;
}

const f = (key: string, type: FieldType, required: boolean, ...aliases: string[]): FieldSpec => ({ key, type, required, aliases });

export const XRAY_SPEC: ReportSpec = {
  report: "XRAY",
  label: "Xray",
  description: "Competidores de la página 1 (precio, ventas, ingresos, reviews, BSR).",
  owner: "HUNTER",
  signature: [["displayorder", 3], ["productdetails", 2], ["activesellers", 2], ["fees", 1], ["reviewvelocity", 2], ["buybox", 1], ["revenue", 1], ["asinrevenue", 2]],
  fields: [
    f("asin", "string", true, "asin"),
    f("title", "string", false, "productdetails", "title", "producttitle", "product"),
    f("brand", "string", false, "brand"),
    f("price", "number", true, "price", "pricedollar", "priceusd", "priceeur", "pricegbp", "buyboxprice"),
    f("monthlySales", "integer", true, "sales", "asinsales", "monthlysales", "parentlevelsales", "estsales"),
    f("monthlyRevenue", "number", true, "revenue", "asinrevenue", "monthlyrevenue", "parentlevelrevenue", "estrevenue"),
    f("bsr", "integer", false, "bsr", "salesrank", "bestsellersrank"),
    f("reviews", "integer", true, "reviewcount", "reviews", "numberofreviews", "ratingscount"),
    f("rating", "number", true, "ratings", "rating", "reviewrating", "starrating"),
    f("activeSellers", "integer", false, "activesellers", "activesellersnumber", "sellers", "numberofsellers"),
    f("fbaFees", "number", false, "fees", "fbafees", "feesdollar"),
    f("seller", "string", false, "seller", "buybox", "buyboxowner", "sellername"),
    f("sellerCountry", "string", false, "sellercountryregion", "sellercountry", "origin"),
    f("fulfillment", "string", false, "fulfillment", "fulfilment", "fulfillmenttype"),
    f("sizeTier", "string", false, "sizetier"),
    f("category", "string", false, "category"),
    f("salesTrend90d", "percent", false, "salestrend90days", "salestrend90dayspercent", "salestrend"),
    f("displayOrder", "integer", false, "displayorder", "position"),
    f("sponsored", "boolean", false, "sponsored", "issponsored"),
    // seller intelligence: how old the listing and the seller are, and how fast reviews come in
    f("createdAt", "string", false, "creationdate", "datefirstavailable", "dateavailable", "listingcreated"),
    f("sellerAgeMonths", "integer", false, "selleragemo", "selleragemonths", "sellerage"),
    f("reviewVelocity", "integer", false, "reviewvelocity", "reviewsvelocity", "reviewspermonth"),
  ],
};

export const BLACK_BOX_SPEC: ReportSpec = {
  report: "BLACK_BOX",
  label: "Black Box",
  description: "Oportunidades de producto filtradas por ingresos, reviews y precio.",
  owner: "HUNTER",
  signature: [["monthlyrevenue", 2], ["monthlysales", 2], ["pricetrend90days", 2], ["salestrend90days", 1], ["variations", 1], ["sellertype", 1], ["reviewrating", 1]],
  fields: [
    f("asin", "string", true, "asin"),
    f("title", "string", false, "title", "productdetails", "producttitle", "product"),
    f("brand", "string", false, "brand"),
    f("category", "string", false, "category", "subcategory"),
    f("price", "number", true, "price", "pricedollar", "priceusd", "priceeur"),
    f("monthlySales", "integer", true, "monthlysales", "sales", "parentlevelsales"),
    f("monthlyRevenue", "number", true, "monthlyrevenue", "revenue", "parentlevelrevenue"),
    f("bsr", "integer", false, "bsr", "salesrank"),
    f("reviews", "integer", true, "reviewcount", "reviews"),
    f("rating", "number", false, "reviewrating", "rating", "ratings"),
    f("sellers", "integer", false, "sellers", "activesellers", "numberofsellers"),
    f("sellerType", "string", false, "sellertype", "fulfillment"),
    f("sizeTier", "string", false, "sizetier"),
    f("weightLb", "number", false, "weight", "weightlb", "weightlbs"),
    f("priceTrend90d", "percent", false, "pricetrend90days", "pricetrend"),
    f("salesTrend90d", "percent", false, "salestrend90days", "salestrend"),
  ],
};

const KEYWORD_COMMON: readonly FieldSpec[] = [
  f("keyword", "string", true, "keywordphrase", "keyword", "searchterm", "phrase"),
  f("searchVolume", "integer", true, "searchvolume", "searchvol", "volume", "monthlysearchvolume"),
  f("searchVolumeTrend", "percent", false, "searchvolumetrend", "searchvolumetrendpercent"),
  f("suggestedBid", "number", false, "h10ppcsuggbid", "ppcsuggbid", "suggestedbid", "h10ppcsuggestedbid", "ppcbid"),
  f("suggestedBidMin", "number", false, "h10ppcsuggminbid", "ppcsuggminbid"),
  f("suggestedBidMax", "number", false, "h10ppcsuggmaxbid", "ppcsuggmaxbid"),
  f("competingProducts", "integer", false, "competingproducts"),
  f("sponsoredAsins", "integer", false, "sponsoredasins"),
  f("cpr", "integer", false, "cpr", "cpr8daygiveaways"),
  f("titleDensity", "integer", false, "titledensity"),
  f("amazonRecommended", "boolean", false, "amazonrecommended"),
];

export const CEREBRO_SPEC: ReportSpec = {
  report: "CEREBRO",
  label: "Cerebro",
  description: "Keywords por las que rankean los ASIN competidores (reverse ASIN).",
  owner: "LISTING",
  signature: [["cerebroiqscore", 5], ["positionrank", 2], ["organicrank", 1], ["sponsoredrank", 1], ["rankingcompetitorscount", 2], ["competitorrankavg", 2], ["abatotalclickshare", 1], ["keywordsales", 1]],
  asinRankColumns: true,
  fields: [
    ...KEYWORD_COMMON,
    f("iqScore", "integer", false, "cerebroiqscore", "iqscore"),
    f("keywordSales", "integer", false, "keywordsales"),
    f("organicRank", "integer", false, "organicrank", "organic", "positionrank"),
    f("sponsoredRank", "integer", false, "sponsoredrank", "sponsoredproduct"),
    f("rankingCompetitors", "integer", false, "rankingcompetitorscount", "rankingcompetitors"),
    f("competitorRankAvg", "number", false, "competitorrankavg"),
  ],
};

export const MAGNET_SPEC: ReportSpec = {
  report: "MAGNET",
  label: "Magnet",
  description: "Investigación de keywords a partir de una semilla (volumen, puja, competencia).",
  owner: "LISTING",
  signature: [["magnetiqscore", 5], ["smartcomplete", 2], ["wordcount", 1], ["searchvolume", 0.5], ["keywordphrase", 0.5]],
  fields: [
    ...KEYWORD_COMMON,
    f("iqScore", "integer", false, "magnetiqscore", "iqscore"),
    f("smartComplete", "boolean", false, "smartcomplete"),
    f("wordCount", "integer", false, "wordcount"),
  ],
};

export const REPORT_SPECS: Record<Helium10Report, ReportSpec> = {
  XRAY: XRAY_SPEC,
  BLACK_BOX: BLACK_BOX_SPEC,
  CEREBRO: CEREBRO_SPEC,
  MAGNET: MAGNET_SPEC,
};

/** Amazon ASIN pattern (used for Cerebro per-competitor rank columns). */
export const ASIN_RE = /^B0[0-9A-Z]{8}$/;
