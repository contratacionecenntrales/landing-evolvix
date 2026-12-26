import { DEPARTMENT_AGENTS, normalizeText, type DepartmentAgent } from "@evolvix/agents";
import { JARVIS_POLICY, type JarvisIntent, type JarvisPolicy } from "./policy.js";

export interface RoutedMessage {
  /** Department agents the message asks for, in canonical order. */
  agents: DepartmentAgent[];
  intents: JarvisIntent[];
  regions: Array<"US" | "EU" | "UK">;
  /** Words that triggered each agent / intent (audit trail of the routing). */
  matched: Record<string, string[]>;
}

/** Word-start match; stems of ≤ 3 characters must be whole words ("eu" ≠ "euros"). */
export function matchStem(normalized: string, stem: string): boolean {
  const e = stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tail = stem.length <= 3 ? "(?![a-z0-9])" : "";
  return new RegExp(`(^|[^a-z0-9])${e}${tail}`).test(normalized);
}

/**
 * Deterministic routing of a CEO message (Spanish/English) to department agents and Jarvis
 * intents, from the policy lexicon. In LIVE mode the model routes; this router drives SANDBOX
 * and is shown as the routing hint in the trace.
 */
export function routeMessage(message: string, policy: JarvisPolicy = JARVIS_POLICY): RoutedMessage {
  const n = normalizeText(message);
  const matched: Record<string, string[]> = {};
  const hit = (key: string, stems: string[]) => {
    const found = stems.filter((s) => matchStem(n, s));
    if (found.length) matched[key] = found;
    return found.length > 0;
  };
  const agents = DEPARTMENT_AGENTS.filter((a) => hit(a, policy.routing.agents[a]));
  const intents = (Object.keys(policy.routing.intents) as JarvisIntent[]).filter((i) => hit(i, policy.routing.intents[i]));
  const analysis = hit("ANALYSIS", policy.routing.analysisStems);
  // "¿Qué decidimos…?" asks memory, not for a new analysis.
  if (agents.length === 0 && (analysis || intents.includes("DECISION")) && !intents.includes("RECALL")) {
    for (const a of policy.routing.defaultAnalysisAgents) agents.push(a);
    matched.DEFAULT = policy.routing.defaultAnalysisAgents;
  }
  // Remembering a criterion ("recuerda que el margen mínimo es 35 %") is not a request for work, and a
  // research order ("investiga el nicho de…") is a swarm mission, not a product analysis; a question about the first
  // investment ("¿cómo va el proyecto?", "¿qué toca con la aduana?") reads the Director's plan unless it asks for an analysis.
  const finalAgents = (intents.includes("REMEMBER") && !analysis) || intents.includes("MISSION") || (intents.includes("PROJECT") && !analysis) ? [] : agents;
  const regions = (Object.keys(policy.routing.regions) as Array<"US" | "EU" | "UK">).filter((r) => hit(`REGION_${r}`, policy.routing.regions[r]));
  return { agents: [...new Set(finalAgents)], intents, regions, matched };
}

export interface ProductRef { productId: string; name: string; projectName: string | null; evaluatedAt: string | null }
export interface ProductMatch { productId: string; name: string; score: number }

const significant = (s: string, stop: Set<string>) => normalizeText(s).split(/[^a-z0-9]+/).filter((t) => t.length > 2 && !stop.has(t));
const sameWord = (a: string, b: string) => a === b || (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5));

/**
 * Resolve products named in a message: name words found in the message (niche-name words count
 * half) over the product's name length capped at 3, with 5-letter stem matching
 * (silicona ≈ silicone). The category does not count (too generic).
 */
export function matchProducts(message: string, products: ProductRef[], policy: JarvisPolicy = JARVIS_POLICY): ProductMatch[] {
  const stop = new Set(policy.stopWords);
  // each word of the message counts once, as itself or as its English catalogue terms (glossary in the policy)
  const modifiers = new Set(policy.productModifiers);
  const q = [...new Set(significant(message, stop))].map((w) => [w, ...(policy.productGlossary[w] ?? [])]);
  return products
    .map((p) => {
      const name = significant(p.name, stop);
      const niche = significant(p.projectName ?? "", stop);
      const inName = (forms: string[]) => forms.some((t) => name.some((v) => sameWord(t, v)));
      const weight = (forms: string[]) => (modifiers.has(forms[0]!) ? 0.5 : 1);
      const nameHits = q.filter(inName).reduce((acc, forms) => acc + weight(forms), 0);
      const nicheHits = q.filter((forms) => !inName(forms) && forms.some((t) => niche.some((v) => sameWord(t, v)))).length;
      const raw = (nameHits + 0.5 * nicheHits) / Math.max(1, Math.min(3, name.length));
      return { productId: p.productId, name: p.name, score: Math.round(Math.min(1, raw) * 10_000) / 10_000, at: p.evaluatedAt ?? "" };
    })
    .filter((m) => m.score >= policy.routing.minProductMatch)
    .sort((a, b) => b.score - a.score || b.at.localeCompare(a.at) || a.name.localeCompare(b.name))
    .map(({ at: _a, ...m }) => m);
}
