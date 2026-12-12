/**
 * Data contracts of the scraped sources (F10). The normalisers are tolerant on purpose: actors differ in
 * field names, so every field accepts a list of aliases and a missing field falls back to 0 / empty.
 * Without a check, an actor that renames «price» would silently turn every product into a $0 product, and
 * a missing «sold_count_7d» would make every product look dead (or a missing commission look like 0 %).
 *
 * A contract states, per source, which raw fields must be present and in what share of the items:
 * - critical fields (identity, price, sales) below the policy share → the batch is rejected with the reason;
 * - important fields below their share → the batch is rejected too (the scoring would be biased).
 * The aliases are the normaliser's (normalize.ts): when a real actor names a field differently, add the alias
 * in both places; the contract test over the SANDBOX recordings keeps them in step.
 */
import { INTEL_POLICY, type IntelPolicy } from "../policy.js";
import { num, pick } from "./trace.js";

type Obj = Record<string, unknown>;

export type ContractKey = "TIKTOK_SHOP" | "META_ADS_SCRAPER" | "FACTORY" | "SCRAPED_LISTING" | "AMAZON_REVIEWS";
export type FieldLevel = "critical" | "important";

export interface ContractField {
  field: string;
  /** Spanish label for the CEO. */
  label: string;
  level: FieldLevel;
  /** Present when any alias has a value (numeric fields: a parseable number; arrays: non-empty). */
  aliases: string[];
  numeric?: boolean;
}

export interface DataContract {
  key: ContractKey;
  source: string;
  fields: ContractField[];
}

export const DATA_CONTRACTS: Record<ContractKey, DataContract> = {
  TIKTOK_SHOP: {
    key: "TIKTOK_SHOP", source: "TikTok Shop (scraper)",
    fields: [
      { field: "id", label: "id del producto", level: "critical", aliases: ["product_id", "productId", "id", "item_id"] },
      { field: "title", label: "título", level: "critical", aliases: ["title", "product_title", "productName", "name"] },
      { field: "price", label: "precio", level: "critical", aliases: ["price.amount", "price", "sale_price", "salePrice"], numeric: true },
      { field: "sales", label: "ventas (7 días o serie diaria)", level: "critical", aliases: ["sold_count_7d", "sales_7d", "sales7d", "unitsSold7d", "daily_sales", "dailySales", "sales_trend"], numeric: true },
      { field: "commission", label: "comisión de afiliado", level: "important", aliases: ["commission_rate", "commissionRate", "affiliate_commission"], numeric: true },
      { field: "creators", label: "creadores", level: "important", aliases: ["creator_count", "creators", "creatorCount", "influencer_count"], numeric: true },
    ],
  },
  META_ADS_SCRAPER: {
    key: "META_ADS_SCRAPER", source: "Meta Ad Library (scraper)",
    fields: [
      { field: "id", label: "id del anuncio", level: "critical", aliases: ["adArchiveID", "ad_archive_id", "adArchiveId", "id"] },
      { field: "startDate", label: "fecha de inicio (longevidad)", level: "critical", aliases: ["startDate", "start_date", "ad_delivery_start_time"] },
      { field: "page", label: "página anunciante", level: "important", aliases: ["pageName", "page_name", "pageID", "page_id", "pageId"] },
      { field: "copy", label: "texto del anuncio", level: "important", aliases: ["snapshot.body.text", "snapshot.body", "body", "ad_creative_body", "snapshot.title", "title"] },
    ],
  },
  FACTORY: {
    key: "FACTORY", source: "Alibaba / 1688",
    fields: [
      { field: "id", label: "id de la oferta", level: "critical", aliases: ["product_id", "productId", "offer_id", "offerId", "id"] },
      { field: "title", label: "título", level: "critical", aliases: ["title", "product_title", "subject", "name"] },
      { field: "price", label: "precio (o tramos)", level: "critical", aliases: ["price_tiers", "priceTiers", "prices", "price_ranges", "price", "unit_price"], numeric: true },
      { field: "moq", label: "MOQ", level: "important", aliases: ["moq", "min_order", "minOrderQuantity", "price_tiers", "priceTiers", "prices", "price_ranges"], numeric: true },
      { field: "supplier", label: "proveedor", level: "important", aliases: ["supplier.name", "supplier_name", "company_name", "shop_name"] },
    ],
  },
  SCRAPED_LISTING: {
    key: "SCRAPED_LISTING", source: "Temu / AliExpress",
    fields: [
      { field: "id", label: "id del producto", level: "critical", aliases: ["goods_id", "product_id", "productId", "item_id", "id"] },
      { field: "title", label: "título", level: "critical", aliases: ["title", "product_title", "name"] },
      { field: "price", label: "precio", level: "critical", aliases: ["price.amount", "sale_price", "price"], numeric: true },
    ],
  },
  // Mejora 3 · competitor reviews (review mining for M08): a review without stars or text cannot be classified
  AMAZON_REVIEWS: {
    key: "AMAZON_REVIEWS", source: "Reseñas de Amazon (scraper)",
    fields: [
      { field: "rating", label: "estrellas", level: "critical", aliases: ["ratingScore", "rating", "stars", "reviewRating", "score"] },
      { field: "text", label: "texto de la reseña", level: "critical", aliases: ["reviewDescription", "reviewText", "text", "body", "content", "review"] },
      { field: "asin", label: "ASIN", level: "important", aliases: ["productAsin", "asin", "product_asin", "originalAsin"] },
      { field: "date", label: "fecha", level: "important", aliases: ["date", "reviewDate", "review_date", "reviewedIn"] },
    ],
  },
};

export interface FieldCoverage {
  field: string;
  label: string;
  level: FieldLevel;
  present: number;
  coverage: number;
  min: number;
  ok: boolean;
}

export interface ContractCheck {
  key: ContractKey;
  source: string;
  items: number;
  ok: boolean;
  fields: FieldCoverage[];
  /** Spanish explanation of the failing fields (empty when ok). */
  reason: string;
}

function present(o: Obj, f: ContractField): boolean {
  const v = pick(o, f.aliases);
  if (v === undefined) return false;
  if (Array.isArray(v)) return v.length > 0;
  if (f.numeric) return num(v) !== null;
  return typeof v !== "object" || v === null ? String(v).trim() !== "" : true;
}

/** Field coverage of a raw batch against its contract. An empty batch passes (no results is a valid answer). */
export function checkContract(key: ContractKey, raw: Obj[], policy: IntelPolicy = INTEL_POLICY): ContractCheck {
  const c = DATA_CONTRACTS[key];
  const n = raw.length;
  const fields = c.fields.map((f): FieldCoverage => {
    const count = raw.filter((o) => o && typeof o === "object" && present(o, f)).length;
    const min = policy.contracts.minCoverage[f.level];
    const coverage = n ? count / n : 1;
    return { field: f.field, label: f.label, level: f.level, present: count, coverage, min, ok: n === 0 || coverage >= min };
  });
  const bad = fields.filter((f) => !f.ok);
  return {
    key, source: c.source, items: n, ok: bad.length === 0, fields,
    reason: bad.length
      ? `${c.source}: ${bad.map((f) => `«${f.label}» solo en ${f.present}/${n} items (mínimo ${Math.round(f.min * 100)} %)`).join("; ")}. ` +
        "El formato del proveedor no coincide con el mapeo: añade el alias del campo en el normalizador y en el contrato antes de usar estos datos."
      : "",
  };
}

/** A batch that does not meet its contract: the scout fails with the reason instead of scoring biased data. */
export class DataContractError extends Error {
  constructor(readonly check: ContractCheck) {
    super(`Contrato de datos incumplido · ${check.reason}`);
    this.name = "DataContractError";
  }
}

export function enforceContract(key: ContractKey, raw: Obj[], policy: IntelPolicy = INTEL_POLICY): ContractCheck {
  const check = checkContract(key, raw, policy);
  if (!check.ok) throw new DataContractError(check);
  return check;
}
