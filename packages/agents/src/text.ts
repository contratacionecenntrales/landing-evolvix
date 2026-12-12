/** Lowercase, strip accents, collapse whitespace — the comparison form used by text tools. */
export function normalizeText(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Word tokens of normalised text (letters/digits). */
export function tokens(s: string): string[] {
  return normalizeText(s).split(/[^a-z0-9]+/).filter(Boolean);
}

export function utf8Bytes(s: string): number {
  return Buffer.byteLength(s, "utf8");
}

/** Does `text` (normalised) contain a word starting with `stem` (multi-word stems allowed)? */
export function hasStem(normalized: string, stem: string): boolean {
  const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}`).test(normalized);
}

export const r2 = (x: number): number => Math.round((x + Number.EPSILON) * 100) / 100;
export const r4 = (x: number): number => Math.round((x + Number.EPSILON) * 10_000) / 10_000;
