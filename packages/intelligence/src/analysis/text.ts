import { INTEL_POLICY, type AdAngle, type FunnelType, type HookType, type IntelPolicy } from "../policy.js";

/** Lowercase, strip accents only for matching keys, keep letters/digits/hyphen. */
export function normalizeText(s: string): string {
  return s.toLowerCase().replace(/[‐-―]/g, "-").replace(/\s+/g, " ").trim();
}

/**
 * Tokens for entity resolution: lowercase words, stopwords removed, canonicalised across languages
 * (policy lexicon: «perro», «Hund», «chien» → dog) and naive plural stripping.
 */
export function tokens(title: string, policy: IntelPolicy = INTEL_POLICY): string[] {
  const stop = new Set(policy.match.stopwords);
  const out: string[] = [];
  for (const raw of normalizeText(title).split(/[^\p{L}\p{N}-]+/u)) {
    if (!raw) continue;
    const parts = policy.match.canonical[raw] ? [raw] : raw.split("-").filter(Boolean).concat(raw.includes("-") ? [raw] : []);
    for (const w0 of parts) {
      let w = policy.match.canonical[w0] ?? w0;
      if (!policy.match.canonical[w0] && w.length > 4 && w.endsWith("s") && !w.endsWith("ss")) w = policy.match.canonical[w.slice(0, -1)] ?? w.slice(0, -1);
      if (w.length < 2 || stop.has(w) || /^\d+$/.test(w)) continue;
      out.push(w);
    }
  }
  return [...new Set(out)];
}

/** IDF over a corpus of token sets: rare words (product-specific) weigh more than niche words («pet», «dog»). */
export function idf(corpus: string[][]): Map<string, number> {
  const df = new Map<string, number>();
  for (const doc of corpus) for (const t of new Set(doc)) df.set(t, (df.get(t) ?? 0) + 1);
  const n = corpus.length;
  const out = new Map<string, number>();
  for (const [t, d] of df) out.set(t, Math.log((n + 1) / (d + 0.5)));
  return out;
}

/** Cosine similarity of two token sets weighted by IDF. */
export function similarity(a: string[], b: string[], weights: Map<string, number>): number {
  if (!a.length || !b.length) return 0;
  const w = (t: string) => weights.get(t) ?? 1;
  const sb = new Set(b);
  let dot = 0;
  for (const t of new Set(a)) if (sb.has(t)) dot += w(t) ** 2;
  const na = Math.sqrt([...new Set(a)].reduce((s, t) => s + w(t) ** 2, 0));
  const nb = Math.sqrt([...sb].reduce((s, t) => s + w(t) ** 2, 0));
  return na && nb ? dot / (na * nb) : 0;
}

function matchesAny(text: string, needles: string[]): boolean {
  const t = ` ${normalizeText(text)} `;
  return needles.some((n) => t.includes(n.toLowerCase()));
}

/** Hook patterns of the first 3 seconds (a video can carry several). */
export function classifyHook(text: string, policy: IntelPolicy = INTEL_POLICY): HookType[] {
  return (Object.entries(policy.tiktok.hooks) as Array<[HookType, string[]]>).filter(([, words]) => matchesAny(text, words)).map(([k]) => k);
}

export function classifyAngles(text: string, policy: IntelPolicy = INTEL_POLICY): AdAngle[] {
  return (Object.entries(policy.meta.angles) as Array<[AdAngle, string[]]>).filter(([, words]) => matchesAny(text, words)).map(([k]) => k);
}

export function detectOffers(text: string, policy: IntelPolicy = INTEL_POLICY): string[] {
  return policy.meta.offers.filter((o) => new RegExp(o.pattern, "i").test(text)).map((o) => o.label);
}

/** Landing funnel from the display link / URL (first matching rule; generic .com last). */
export function classifyFunnel(linkOrCaption: string, policy: IntelPolicy = INTEL_POLICY): FunnelType {
  const s = linkOrCaption.toLowerCase();
  if (!s.trim()) return "UNKNOWN";
  for (const f of policy.meta.funnels) if (f.domains.some((d) => s.includes(d))) return f.type;
  return "UNKNOWN";
}

/** Landing domain from a URL or a display caption like «PAWFECT.SHOP». */
export function domainOf(linkOrCaption: string): string {
  const s = linkOrCaption.trim().toLowerCase();
  if (!s) return "";
  try { return new URL(s.startsWith("http") ? s : `https://${s}`).hostname.replace(/^www\./, ""); } catch { return s; }
}

/** Compliance attributes inferred from the product title (lexicon) — fed to the Gatekeeper's rules. */
export function complianceAttributes(text: string, policy: IntelPolicy = INTEL_POLICY): string[] {
  return Object.entries(policy.compliance).filter(([, words]) => matchesAny(text, words)).map(([k]) => k);
}

/** «Pet Self-Cleaning Slicker Brush …» → a stable key. */
export function slug(s: string): string {
  return normalizeText(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}
