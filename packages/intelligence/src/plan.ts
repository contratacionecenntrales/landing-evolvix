import { INTEL_POLICY, type IntelMarket, type IntelPolicy } from "./policy.js";
import type { MissionPlan } from "./types.js";
import { normalizeText } from "./analysis/text.js";

/**
 * The CEO's order → mission plan (pure, deterministic):
 * «Investiga el nicho de accesorios para mascotas en USA y Europa» →
 * niche «accesorios para mascotas», keywords ["pet accessories"], markets US + UK/DE/FR/IT/ES.
 * Explicit keywords/markets (form) override what is derived.
 */
export function planMission(
  query: string,
  overrides: { keywords?: string[]; markets?: IntelMarket[]; projectId?: string | null } = {},
  policy: IntelPolicy = INTEL_POLICY,
): MissionPlan {
  const notes: string[] = [];
  let text = normalizeText(query).replace(/[«»"“”.,;:!¡¿?()]/g, " ").replace(/\s+/g, " ").trim();

  const markets = new Set<IntelMarket>();
  // market words, longest first, matched as whole words
  const words = Object.keys(policy.plan.marketWords).sort((a, b) => b.length - a.length);
  for (const w of words) {
    const re = new RegExp(`(^|\\s)${w.replace(/[.]/g, "\\.")}(?=\\s|$)`, "g");
    if (re.test(text)) {
      for (const m of policy.plan.marketWords[w]!) markets.add(m);
      text = text.replace(re, " ");
    }
  }
  text = text.replace(/\s(en|in|y|and|e|und)(\s(en|in|y|and|e|und))*\s*$/g, " ").replace(/\s+(en|in)\s+(y\s+)?$/, " ");

  for (const lead of [...policy.plan.leadPhrases].sort((a, b) => b.length - a.length)) {
    if (text.startsWith(lead + " ")) { text = text.slice(lead.length).trim(); break; }
  }
  const niche = text.replace(/\s+(en|in|y|and)(\s+(y|and))?\s*$/g, "").replace(/\s+/g, " ").trim();

  let keywords = overrides.keywords?.map((k) => k.trim()).filter(Boolean) ?? [];
  if (!keywords.length) {
    const phrase = Object.keys(policy.plan.glossary).sort((a, b) => b.length - a.length).find((g) => niche.includes(g));
    if (phrase) {
      keywords = [policy.plan.glossary[phrase]!];
      notes.push(`«${phrase}» → palabra clave «${keywords[0]}» (glosario ${policy.version})`);
    } else {
      keywords = [niche];
      notes.push(`Sin traducción en el glosario: se busca «${niche}» tal cual (corrígelo en el formulario si hace falta)`);
    }
  }

  let finalMarkets = overrides.markets?.length ? [...overrides.markets] : [...markets];
  if (!finalMarkets.length) {
    finalMarkets = [...policy.plan.defaultMarkets];
    notes.push("Sin mercados en la orden: US y los 5 de Europa");
  }
  const order: IntelMarket[] = ["US", "UK", "DE", "FR", "IT", "ES"];
  finalMarkets.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return { query, niche: niche || keywords[0]!, keywords, markets: finalMarkets, projectId: overrides.projectId ?? null, notes };
}
