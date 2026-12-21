const LOCALE = "es-ES";

export const money = (n: number, currency = "USD") =>
  new Intl.NumberFormat(LOCALE, { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
export const pct = (n: number, digits = 1) =>
  Number.isFinite(n) ? `${(n * 100).toLocaleString(LOCALE, { maximumFractionDigits: digits, minimumFractionDigits: digits })} %` : "—";
export const int = (n: number) => Math.round(n).toLocaleString(LOCALE);
export const compact = (n: number) => new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 }).format(n);
export const dateTime = (d: Date | string) =>
  new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Madrid" }).format(new Date(d));

export const MARKETPLACE_LABEL: Record<string, string> = {
  AMAZON_US: "Amazon US", AMAZON_UK: "Amazon UK", AMAZON_DE: "Amazon DE", AMAZON_FR: "Amazon FR",
  AMAZON_IT: "Amazon IT", AMAZON_ES: "Amazon ES", AMAZON_PT: "Amazon.es · Portugal", TIKTOK_US: "TikTok Shop US", TIKTOK_UK: "TikTok Shop UK",
  TIKTOK_DE: "TikTok Shop DE", TIKTOK_FR: "TikTok Shop FR", TIKTOK_IT: "TikTok Shop IT", TIKTOK_ES: "TikTok Shop ES",
  WALMART_US: "Walmart US",
};
