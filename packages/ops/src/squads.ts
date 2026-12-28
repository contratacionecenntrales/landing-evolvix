/**
 * Equipos de investigación por mercado (2026-12-21; el CEO: «muchos agentes por mercados investigando 24/7»).
 *
 * One squad per country (its lead + the four scouts of the swarm: TikTok Shop & Viral, Meta Ads, Alibaba/1688 radar and
 * cross-marketplace arbitrage) that runs a swarm mission restricted to its market on the next research theme. The
 * focus markets (US and Portugal) go more often. Pure: the runtime reads when each squad last went; this decides which
 * squad goes now. Prudent with money: one squad per cycle, never while another mission runs, never past the scrapers'
 * daily cap; in SANDBOX only the recorded niches answer (a theme without recordings fails explicitly).
 */
import { isFocusMarket, MARKET_SPACES, type MarketKey } from "./markets.js";

/** Countries the swarm's scouts understand (Portugal buys on amazon.es: its scouts look at Spain). */
export type SquadScoutMarket = "US" | "UK" | "DE" | "FR" | "IT" | "ES";

export const SQUADS_POLICY = {
  version: "evolvix-squads-2026.12",
  /** A focus market's squad goes out this often. */
  focusEveryHours: 2,
  /** Any other market's squad. */
  otherEveryHours: 8,
  maxPerCycle: 1,
  scouts: ["TikTok Shop & Viral Spy", "Meta Ads Library Spy", "Alibaba & 1688 Radar", "Cross-Marketplace Arbitrage"],
  squads: [
    { market: "US", scoutMarkets: ["US"] },
    { market: "PT", scoutMarkets: ["ES"], note: "Portugal compra en amazon.es: los scouts miran España." },
    { market: "UK", scoutMarkets: ["UK"] },
    { market: "ES", scoutMarkets: ["ES"] },
    { market: "DE", scoutMarkets: ["DE"] },
    { market: "FR", scoutMarkets: ["FR"] },
    { market: "IT", scoutMarkets: ["IT"] },
  ] as ReadonlyArray<{ market: MarketKey; scoutMarkets: readonly SquadScoutMarket[]; note?: string }>,
} as const;
export type SquadsPolicy = typeof SQUADS_POLICY;

export interface SquadFact {
  market: MarketKey;
  /** When its last mission was launched (null = never). */
  lastAt: string | null;
  /** Missions launched in the window the runtime reads (rotation index). */
  missions: number;
  lastStatus: string | null;
  lastMissionId: string | null;
}

export interface SquadFacts {
  now: string;
  themes: string[];
  squads: SquadFact[];
  missionInFlight: boolean;
  scrapersBlocked: boolean;
  /** Another mission already goes out this cycle (the theme rotation or the Director's). */
  otherMissionThisCycle: boolean;
}

export interface SquadStatus {
  market: MarketKey;
  name: string;
  code: string;
  focus: boolean;
  everyHours: number;
  scoutMarkets: readonly SquadScoutMarket[];
  lastAt: string | null;
  lastStatus: string | null;
  lastMissionId: string | null;
  missions: number;
  dueAt: string;
  due: boolean;
  nextTheme: string | null;
  note: string | null;
}

export interface SquadLaunch { market: MarketKey; query: string; scoutMarkets: SquadScoutMarket[]; reason: string }

export interface SquadPlan { policyVersion: string; next: SquadLaunch[]; squads: SquadStatus[]; notes: string[] }

const HOUR = 3_600_000;

export function squadPlan(f: SquadFacts, policy: SquadsPolicy = SQUADS_POLICY): SquadPlan {
  const now = new Date(f.now).getTime();
  const themes = f.themes.map((t) => t.trim()).filter(Boolean);
  const squads: SquadStatus[] = policy.squads.map((s, i) => {
    const fact = f.squads.find((x) => x.market === s.market);
    const space = MARKET_SPACES.find((m) => m.key === s.market)!;
    const focus = isFocusMarket(s.market);
    const everyHours = focus ? policy.focusEveryHours : policy.otherEveryHours;
    const last = fact?.lastAt ? new Date(fact.lastAt).getTime() : null;
    const dueAt = last === null ? now : last + everyHours * HOUR;
    const missions = fact?.missions ?? 0;
    return {
      market: s.market, name: space.name, code: space.code, focus, everyHours, scoutMarkets: s.scoutMarkets,
      lastAt: fact?.lastAt ?? null, lastStatus: fact?.lastStatus ?? null, lastMissionId: fact?.lastMissionId ?? null, missions,
      dueAt: new Date(dueAt).toISOString(), due: now >= dueAt,
      // each squad starts the rotation at a different theme, so the countries do not all research the same thing at once
      nextTheme: themes.length ? themes[(missions + i) % themes.length]! : null,
      note: s.note ?? null,
    };
  });

  const notes: string[] = [];
  const due = squads.filter((s) => s.due).sort((a, b) =>
    Number(b.focus) - Number(a.focus) || (a.lastAt ?? "").localeCompare(b.lastAt ?? "") || policy.squads.findIndex((x) => x.market === a.market) - policy.squads.findIndex((x) => x.market === b.market));
  let next: SquadLaunch[] = [];
  if (!due.length) notes.push("Equipos por mercado: ninguno toca ahora.");
  else if (!themes.length) notes.push("Equipos por mercado: sin temas de investigación (Configuración).");
  else if (f.scrapersBlocked) notes.push("Equipos por mercado: tope diario de scrapers alcanzado, esperan a mañana.");
  else if (f.missionInFlight) notes.push(`Equipos por mercado: ${due.length} esperan a que termine la misión en curso.`);
  else if (f.otherMissionThisCycle) notes.push(`Equipos por mercado: ${due.length} esperan al siguiente ciclo (ya sale una misión en este).`);
  else {
    next = due.slice(0, policy.maxPerCycle).map((s) => ({
      market: s.market, query: s.nextTheme!, scoutMarkets: [...s.scoutMarkets],
      reason: s.lastAt ? `Equipo de ${s.name}: han pasado ≥ ${s.everyHours} h desde su última misión.` : `Equipo de ${s.name}: primera misión.`,
    }));
    if (due.length > next.length) notes.push(`Equipos por mercado: ${due.length - next.length} más esperan su turno (${due.slice(next.length).map((s) => s.code).join(", ")}).`);
  }
  return { policyVersion: policy.version, next, squads, notes };
}
