/** Header normalisation: lowercase, strip accents & non-alphanumerics. "Price  $" → "price". */
export function normalizeHeader(h: string): string {
  return h
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

const EMPTY = new Set(["", "-", "--", "n/a", "na", "null", "none", "undefined", "—"]);

/**
 * Parse numbers as exported by Helium 10 / marketplaces in US or EU locale:
 * "$1,234.56", "1.234,56 €", "£12", "45%", "1.2K", "3M", "> 1,000", "(12.5)" (negative).
 * Returns `null` for empty markers and throws for unparseable text.
 */
export type NumberLocale = "US" | "EU";

export function parseNumber(raw: string, locale?: NumberLocale): number | null {
  let s = raw.trim();
  if (EMPTY.has(s.toLowerCase())) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  s = s.replace(/^[<>≈~]=?\s*/, "");
  s = s.replace(/[$€£¥%\s\u00a0]/g, "").replace(/^(usd|eur|gbp)/i, "").replace(/(usd|eur|gbp)$/i, "");
  let multiplier = 1;
  const suffix = /([kmb])$/i.exec(s);
  if (suffix) {
    multiplier = { k: 1e3, m: 1e6, b: 1e9 }[suffix[1]!.toLowerCase() as "k" | "m" | "b"];
    s = s.slice(0, -1);
  }
  if (s.startsWith("-")) { negative = !negative; s = s.slice(1); }
  s = locale === "EU" ? s.replace(/\./g, "").replace(",", ".")
    : locale === "US" ? s.replace(/,/g, "")
    : normaliseSeparators(s);
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`not a number: "${raw}"`);
  const n = Number(s) * multiplier;
  return negative ? -n : n;
}

/**
 * Decide which of "," / "." is the decimal separator.
 * - only dots:   one dot → decimal ("12.99"); several → thousands ("1.234.567")
 * - only commas: groups of 3 after a ≤3-digit head → thousands ("1,234"); else decimal ("12,5")
 * - both:        the right-most one is the decimal separator ("1.234,56" / "1,234.56")
 */
function normaliseSeparators(s: string): string {
  const commas = s.split(",").length - 1;
  const dots = s.split(".").length - 1;
  if (commas === 0) return dots > 1 ? s.replace(/\./g, "") : s;
  if (dots === 0) {
    const parts = s.split(",");
    const thousands = parts.slice(1).every((p) => p.length === 3) && parts[0]!.length <= 3;
    if (thousands) return parts.join("");
    return commas === 1 ? s.replace(",", ".") : s; // "1,2,3" stays invalid
  }
  return s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
}

/** Percent cells → fraction: "45%" → 0.45, "45" → 0.45, "0.45" → 0.45 (|x| ≤ 1 is taken as a fraction). */
export function parsePercent(raw: string, locale?: NumberLocale): number | null {
  const n = parseNumber(raw, locale);
  if (n === null) return null;
  return raw.includes("%") || Math.abs(n) > 1 ? n / 100 : n;
}

export function parseBoolean(raw: string): boolean | null {
  const s = raw.trim().toLowerCase();
  if (EMPTY.has(s)) return null;
  if (["yes", "y", "true", "1", "si", "sí", "x"].includes(s)) return true;
  if (["no", "n", "false", "0"].includes(s)) return false;
  throw new Error(`not a boolean: "${raw}"`);
}

/**
 * Decide the number locale of a whole file from its cells. EU evidence: a decimal comma
 * ("29,99", "1.234,56"); US evidence: a decimal point after thousands commas ("1,234.56")
 * or a 1–2 digit decimal part ("12.99"). Semicolon-delimited files lean EU on a tie.
 */
export function detectNumberLocale(cells: readonly string[], delimiter = ","): NumberLocale {
  let eu = 0;
  let us = 0;
  for (const raw of cells) {
    const c = raw.replace(/[$€£\s%]/g, "");
    if (/^-?\d{1,3}(\.\d{3})*,\d{1,2}$/.test(c)) eu++;
    else if (/^-?\d{1,3}(,\d{3})*\.\d{1,2}$/.test(c)) us++;
  }
  if (eu === us) return delimiter === ";" ? "EU" : "US";
  return eu > us ? "EU" : "US";
}
