/**
 * Mejora 8 · Control de gasto 24/7 (policy `evolvix-spend-2026.12`).
 *
 * With a cycle every 30 minutes the use of Claude (agents and Jarvis) and of the scrapers (Apify, Bright Data) grows on
 * its own. Each local day (Europe/Madrid) the usage is measured from the system's own tables (LIVE runs only: SANDBOX
 * costs nothing) and compared with daily caps:
 * - always in units the system measures exactly: LLM tokens (in + out) and scraper items;
 * - in euros only when the CEO sets the prices (no price is invented: they change by model and plan).
 * At the cap the autopilot stops spending that day (no missions / no reviews) and says why; the rest keeps working.
 *
 * Pure: usage, caps and prices in; status out.
 */
export const SPEND_POLICY = {
  version: "evolvix-spend-2026.12",
  /** Daily caps (overridable per server with EVOLVIX_DAILY_CAP_LLM_TOKENS / EVOLVIX_DAILY_CAP_SCRAPER_ITEMS). */
  caps: { llmTokens: 2_000_000, scraperItems: 3_000 },
  /** Share of a cap from which the room warns. */
  warnAt: 0.8,
} as const;
export type SpendPolicy = { version: string; caps: { llmTokens: number; scraperItems: number }; warnAt: number };

export interface SpendUsage { llmTokensIn: number; llmTokensOut: number; llmRuns: number; scraperItems: number; scraperReports: number }
/** Euros per unit, only when configured (EVOLVIX_LLM_EUR_PER_MTOK_IN / _OUT, EVOLVIX_SCRAPER_EUR_PER_1000_ITEMS). */
export interface SpendPrices { llmInPerMTok: number | null; llmOutPerMTok: number | null; scraperPer1000Items: number | null }
export interface SpendCaps { llmTokens: number; scraperItems: number; /** EVOLVIX_DAILY_CAP_EUR (total), only with prices. */ eur: number | null }

export type SpendState = "OK" | "WARN" | "CAPPED";
export interface SpendLine { used: number; cap: number; ratio: number; state: SpendState }
export interface SpendStatus {
  policyVersion: string;
  date: string;
  mode: "LIVE" | "SANDBOX";
  llm: SpendLine & { runs: number };
  scrapers: SpendLine & { reports: number };
  /** Euros spent today (null when a price is missing) and the euro cap. */
  eur: { used: number | null; cap: number | null; state: SpendState | null; missingPrices: string[] };
  /** The autopilot must not start this kind of work today. */
  blocked: { llm: boolean; scrapers: boolean };
  lines: string[];
}

const state = (ratio: number, warnAt: number): SpendState => (ratio >= 1 ? "CAPPED" : ratio >= warnAt ? "WARN" : "OK");
const fmt = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 0 });
const eur = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;

/** Caps and prices from the server's environment (names only are documented; values are numbers, not secrets). */
export function spendConfig(env: Record<string, string | undefined>, policy: SpendPolicy = SPEND_POLICY): { caps: SpendCaps; prices: SpendPrices } {
  const num = (k: string) => { const v = env[k]; if (v === undefined || v.trim() === "") return null; const n = Number(v.replace(",", ".")); return Number.isFinite(n) && n >= 0 ? n : null; };
  return {
    caps: { llmTokens: num("EVOLVIX_DAILY_CAP_LLM_TOKENS") ?? policy.caps.llmTokens, scraperItems: num("EVOLVIX_DAILY_CAP_SCRAPER_ITEMS") ?? policy.caps.scraperItems, eur: num("EVOLVIX_DAILY_CAP_EUR") },
    prices: { llmInPerMTok: num("EVOLVIX_LLM_EUR_PER_MTOK_IN"), llmOutPerMTok: num("EVOLVIX_LLM_EUR_PER_MTOK_OUT"), scraperPer1000Items: num("EVOLVIX_SCRAPER_EUR_PER_1000_ITEMS") },
  };
}

export function spendStatus(usage: SpendUsage, caps: SpendCaps, prices: SpendPrices, date: string, mode: "LIVE" | "SANDBOX", policy: SpendPolicy = SPEND_POLICY): SpendStatus {
  const tokens = usage.llmTokensIn + usage.llmTokensOut;
  const llmRatio = caps.llmTokens > 0 ? tokens / caps.llmTokens : 1;
  const scrRatio = caps.scraperItems > 0 ? usage.scraperItems / caps.scraperItems : 1;
  const llm = { used: tokens, cap: caps.llmTokens, ratio: llmRatio, state: state(llmRatio, policy.warnAt), runs: usage.llmRuns };
  const scrapers = { used: usage.scraperItems, cap: caps.scraperItems, ratio: scrRatio, state: state(scrRatio, policy.warnAt), reports: usage.scraperReports };

  const missingPrices = [
    prices.llmInPerMTok === null && "EVOLVIX_LLM_EUR_PER_MTOK_IN",
    prices.llmOutPerMTok === null && "EVOLVIX_LLM_EUR_PER_MTOK_OUT",
    prices.scraperPer1000Items === null && "EVOLVIX_SCRAPER_EUR_PER_1000_ITEMS",
  ].filter((x): x is string => Boolean(x));
  const used = missingPrices.length ? null
    : (usage.llmTokensIn / 1e6) * prices.llmInPerMTok! + (usage.llmTokensOut / 1e6) * prices.llmOutPerMTok! + (usage.scraperItems / 1000) * prices.scraperPer1000Items!;
  const eurState = used !== null && caps.eur !== null ? state(caps.eur > 0 ? used / caps.eur : 1, policy.warnAt) : null;
  const eurCapped = eurState === "CAPPED";

  const blocked = { llm: llm.state === "CAPPED" || eurCapped, scrapers: scrapers.state === "CAPPED" || eurCapped };
  const lines: string[] = [];
  if (mode === "SANDBOX") lines.push("SANDBOX: sin gasto real (las llamadas usan respuestas grabadas).");
  lines.push(`Claude hoy: ${fmt(tokens)} de ${fmt(caps.llmTokens)} tokens (${Math.round(llmRatio * 100)} %, ${usage.llmRuns} ejecuciones).`);
  lines.push(`Scrapers hoy: ${fmt(usage.scraperItems)} de ${fmt(caps.scraperItems)} resultados (${Math.round(scrRatio * 100)} %, ${usage.scraperReports} informes).`);
  if (used !== null) lines.push(`Gasto estimado hoy: ${eur(used)}${caps.eur !== null ? ` de ${eur(caps.eur)}` : " (sin tope en euros)"}.`);
  else lines.push(`Euros: sin precios configurados (${missingPrices.join(", ")}); los topes van en tokens y resultados.`);
  if (blocked.llm) lines.push("Tope diario de Claude alcanzado: el piloto no lanza revisiones con los agentes hasta mañana.");
  if (blocked.scrapers) lines.push("Tope diario de scrapers alcanzado: el piloto no lanza misiones del enjambre hasta mañana.");
  return { policyVersion: policy.version, date, mode, llm, scrapers, eur: { used: used === null ? null : Math.round(used * 100) / 100, cap: caps.eur, state: eurState, missingPrices }, blocked, lines };
}
