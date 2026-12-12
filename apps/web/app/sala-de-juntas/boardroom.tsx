"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import type { AgentNode, MissionPlan, MissionStatus, SwarmEvent, TaskStatus } from "@evolvix/intelligence";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { applyEvent, elapsed, replay, type AgentLive, type MissionLive } from "@/lib/swarm-state";
import { cn } from "@/lib/utils";
import { launchMissionAction, type LaunchState } from "./actions";

interface MissionProps {
  id: string;
  plan: MissionPlan;
  status: MissionStatus;
  mode: string;
  runner: string;
  createdAt: string;
  error: string | null;
  project: { id: string; name: string } | null;
  events: SwarmEvent[];
  reports: Array<{ agentKey: string; kind: string; itemCount: number; findingCount: number; inputHash: string }>;
}

interface Props {
  org: AgentNode[];
  markets: string[];
  missions: Array<{ id: string; query: string; status: MissionStatus; mode: string; createdAt: string }>;
  projects: Array<{ id: string; name: string }>;
  mission: MissionProps | null;
}

const MARKET_LABEL: Record<string, string> = { US: "EE. UU.", UK: "Reino Unido", DE: "Alemania", FR: "Francia", IT: "Italia", ES: "España" };
const STATUS_LABEL: Record<TaskStatus | MissionStatus, string> = {
  QUEUED: "En cola", RUNNING: "Trabajando", SUCCEEDED: "Completado", FAILED: "Fallido", SKIPPED: "Omitido", PARTIAL: "Parcial",
};
const STATUS_TONE: Record<TaskStatus | MissionStatus, string> = {
  QUEUED: "border-line text-ink-2",
  RUNNING: "border-accent text-accent-strong",
  SUCCEEDED: "border-good text-good-text",
  PARTIAL: "border-warning text-ink",
  FAILED: "border-critical text-critical",
  SKIPPED: "border-line text-ink-2",
};
const DOT: Record<TaskStatus, string> = {
  QUEUED: "bg-ink-2/40", RUNNING: "bg-accent animate-pulse", SUCCEEDED: "bg-good", FAILED: "bg-critical", SKIPPED: "bg-ink-2/30",
};
const ACTION_LABEL = { VALIDATE: "Validar (12 puntos)", MORE_DATA: "Pedir más datos", DISCARD: "Descartar" } as const;
const ACTION_TONE = { VALIDATE: "border-good text-good-text", MORE_DATA: "border-warning text-ink", DISCARD: "border-critical text-critical" } as const;
const EFFECT_LABEL: Record<string, string> = {
  PENALISED: "penalizada", DISCARDED: "descartada", FLAGGED: "marcada", BOOSTED_URGENCY: "urgencia ↑", NOTED: "anotado",
};
/** Agents outside the market-intelligence swarm join it in later stages (they already work from their own screens). */
const STAGE_OF: Record<string, string> = { PRODUCT_SUPPLY: "Etapa 2", GROWTH: "Etapa 3" };
const TERMINAL_ORDER = ["SCOUT_TIKTOK", "SCOUT_META", "SCOUT_FACTORY", "SCOUT_ARBITRAGE", "HUNTER", "HEAD_MARKET_INTEL", "JARVIS"];
const FINISHED: MissionStatus[] = ["SUCCEEDED", "PARTIAL", "FAILED"];

export function StatusBadge({ status }: { status: TaskStatus | MissionStatus }) {
  return <Badge className={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;
}

function useMission(mission: MissionProps | null) {
  const router = useRouter();
  const [state, dispatch] = useReducer(
    (s: MissionLive, e: SwarmEvent | { reset: MissionLive }) => ("reset" in e ? e.reset : applyEvent(s, e)),
    mission, (m) => {
      const s = replay(m?.events ?? [], m?.id ?? null);
      return m && !m.events.length ? { ...s, status: m.status } : s;
    },
  );
  const [connected, setConnected] = useState(false);
  const missionId = mission?.id ?? null;

  useEffect(() => {
    const s = replay(mission?.events ?? [], missionId);
    dispatch({ reset: mission && !mission.events.length ? { ...s, status: mission.status } : s });
    if (!missionId || FINISHED.includes(s.status)) return;
    const es = new EventSource(`/api/swarm/stream?mission=${missionId}&after=${s.lastEventId}`);
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.addEventListener("swarm", (msg) => {
      const e = JSON.parse((msg as MessageEvent<string>).data) as SwarmEvent;
      dispatch(e);
      if (e.type === "mission.completed") { es.close(); setConnected(false); router.refresh(); }
    });
    return () => { es.close(); setConnected(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missionId]);

  return { state, connected };
}

/** The browser's clock, only after mounting: the server's and the browser's clocks differ (a running timer would not hydrate). */
function useNow(active: boolean): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export function Boardroom({ org, markets, missions, projects, mission }: Props) {
  const { state, connected } = useMission(mission);
  const running = !!mission && !FINISHED.includes(state.status);
  const now = useNow(running);
  const nodes = useMemo(() => new Map(org.map((n) => [n.key, n])), [org]);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-ink-2">War Room · Pantalla 4</p>
          <h1 className="text-xl font-semibold">Sala de Juntas — ejecución simultánea</h1>
          <p className="text-sm text-ink-2">Los Scouts trabajan en paralelo, el Head of Market Intelligence cruza y filtra, y JARVIS solo recibe el Executive Brief.</p>
        </div>
        {mission ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <StatusBadge status={state.status} />
            <Badge>{mission.mode}</Badge>
            <Badge title="Dónde corre el motor">motor: {mission.runner === "worker" ? "worker BullMQ" : mission.runner === "cli" ? "terminal" : "proceso web"}</Badge>
            {running ? <Badge className={connected ? "border-good text-good-text" : "border-warning"}>{connected ? "● en directo" : "conectando…"}</Badge> : null}
          </div>
        ) : null}
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="flex flex-col gap-6">
          {mission ? <MissionSummary mission={mission} state={state} /> : (
            <Card><CardContent className="py-8 text-center text-sm text-ink-2">Aún no hay misiones. Lanza la primera con el formulario.</CardContent></Card>
          )}
          <OrgChart org={org} state={state} active={!!mission} />
          {mission ? (
            <>
              <section aria-labelledby="terminals" className="flex flex-col gap-3">
                <h2 id="terminals" className="text-sm font-semibold">Terminales en paralelo</h2>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {TERMINAL_ORDER.map((k) => (
                    <Terminal key={k} node={nodes.get(k)} agentKey={k} live={state.agents[k]} now={now}
                      report={mission.reports.find((r) => r.agentKey === k)} />
                  ))}
                </div>
              </section>
              <Debate state={state} nodes={nodes} />
              <Proposals state={state} missionId={mission.id} />
            </>
          ) : null}
        </div>

        <aside className="flex flex-col gap-6">
          <Launcher markets={markets} projects={projects} />
          <Card>
            <CardHeader><CardTitle>Misiones</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-1 p-2">
              {missions.length ? missions.map((m) => (
                <Link key={m.id} href={`/sala-de-juntas?mission=${m.id}`}
                  className={cn("flex flex-col gap-1 rounded-md px-2 py-1.5 text-xs hover:bg-surface-2", m.id === mission?.id && "bg-surface-2")}>
                  <span className="line-clamp-2 font-medium">{m.query}</span>
                  <span className="flex items-center gap-2 text-ink-2">
                    <StatusBadge status={m.id === mission?.id ? state.status : m.status} />
                    {new Date(m.createdAt).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" })}
                  </span>
                </Link>
              )) : <p className="px-2 py-1 text-xs text-ink-2">Sin misiones.</p>}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function MissionSummary({ mission, state }: { mission: MissionProps; state: MissionLive }) {
  const { plan } = mission;
  return (
    <Card>
      <CardHeader>
        <CardTitle>«{plan.query}»</CardTitle>
        <CardDescription>
          Nicho: {plan.niche} · Mercados: {plan.markets.map((m) => MARKET_LABEL[m] ?? m).join(", ")}
          {mission.project ? <> · Helium 10: <Link className="underline" href={`/nichos/${mission.project.id}`}>{mission.project.name}</Link></> : null}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        <div className="flex flex-wrap gap-1">
          {plan.keywords.map((k) => <Badge key={k} className="font-mono">{k}</Badge>)}
        </div>
        {plan.notes.length ? <ul className="list-disc pl-5 text-xs text-ink-2">{plan.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
        {state.headline ? <p className="rounded-md bg-surface-2 p-3"><strong>JARVIS:</strong> {state.headline}</p> : null}
        {mission.error && state.status === "FAILED" ? <p className="font-mono text-xs text-critical">{mission.error}</p> : null}
        {state.status === "QUEUED" && !state.lastEventId ? (
          <p className="text-xs text-ink-2">Misión en cola: esperando a que el worker (<code>pnpm worker</code>) la recoja.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

// ─── Org chart ───────────────────────────────────────────────────────────────
function OrgChart({ org, state, active }: { org: AgentNode[]; state: MissionLive; active: boolean }) {
  const jarvis = org.filter((n) => n.level === 3);
  const managers = org.filter((n) => n.level === 2);
  return (
    <section aria-labelledby="org" className="flex flex-col gap-3">
      <h2 id="org" className="text-sm font-semibold">Organigrama vivo</h2>
      <div className="flex flex-col items-center gap-4 rounded-lg border border-line bg-surface p-4">
        <div className="flex justify-center">{jarvis.map((n) => <OrgNode key={n.key} node={n} live={state.agents[n.key]} active={active} wide />)}</div>
        <div className="h-4 w-px bg-line" aria-hidden />
        <div className="grid w-full gap-4 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">
          {managers.map((m) => (
            <div key={m.key} className="flex flex-col items-stretch gap-2">
              <OrgNode node={m} live={state.agents[m.key]} active={active} />
              <div className="ml-4 flex flex-col gap-1.5 border-l border-line pl-3">
                {org.filter((n) => n.reportsTo === m.key).map((n) => <OrgNode key={n.key} node={n} live={state.agents[n.key]} active={active} small />)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function OrgNode({ node, live, active, wide, small }: { node: AgentNode; live?: AgentLive; active: boolean; wide?: boolean; small?: boolean }) {
  const allDay = ["PLATFORM", "IMPORT", "LOGISTICS", "QUALITY", "LEGAL", "TAX", "SECTORS", "MARKETING", "DESIGN"].includes(node.department) || node.key === "PROJECT_DIRECTOR" || node.key === "SELLER_ANALYST";
  const stage = node.swarm || allDay ? null : STAGE_OF[node.department] ?? "Próximamente";
  const status: TaskStatus = live?.status ?? "QUEUED";
  return (
    <div className={cn("rounded-lg border border-line bg-surface px-3 py-2 shadow-[var(--shadow)]", small && "bg-surface-2/60 shadow-none", wide && "min-w-72 text-center", stage && "opacity-50", status === "RUNNING" && "border-accent")}
      title={node.title}>
      <div className={cn("flex items-center gap-2", wide && "justify-center")}>
        {node.swarm && active && live ? <span className={cn("size-2 shrink-0 rounded-full", DOT[status])} aria-label={STATUS_LABEL[status]} /> : null}
        <span className={cn("min-w-0 flex-1 font-medium leading-snug", small ? "text-xs" : "text-sm", wide && "flex-none")}>{node.name}</span>
        {stage ? <Badge className="shrink-0 text-[10px]">{stage}</Badge> : allDay ? <Badge className="shrink-0 text-[10px]" title="Trabaja día y noche dentro del piloto automático">24/7</Badge> : node.department === "PRODUCT_SUPPLY" || node.department === "GROWTH" ? <Badge className="shrink-0 text-[10px]" title="Trabaja sobre productos evaluados cuando Jarvis delega desde el Command Center">por producto</Badge> : null}
      </div>
      {!small ? <p className="mt-0.5 text-xs text-ink-2">{node.title}</p> : null}
      {node.swarm && active && live ? (
        <div className="mt-1.5 h-1 overflow-hidden rounded bg-line" role="progressbar" aria-valuenow={Math.round(live.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className={cn("h-full transition-all", status === "FAILED" ? "bg-critical" : status === "SUCCEEDED" ? "bg-good" : "bg-accent")} style={{ width: `${Math.round(live.progress * 100)}%` }} />
        </div>
      ) : null}
    </div>
  );
}

// ─── Terminals ───────────────────────────────────────────────────────────────
const LOG_COLOR = { log: "text-[#c9d1d9]", call: "text-[#7ee787]", error: "text-[#ff7b72]", ok: "text-[#79c0ff]" } as const;

function Terminal({ node, agentKey, live, now, report }: {
  node?: AgentNode; agentKey: string; live?: AgentLive; now: number | null;
  report?: { itemCount: number; findingCount: number; inputHash: string };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const logs = live?.logs ?? [];
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight }); }, [logs.length]);
  const status: TaskStatus = live?.status ?? "QUEUED";
  const secs = live && now !== null ? elapsed(live, now) : null;
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-line bg-[#0d1117]" data-agent={agentKey} data-status={status}>
      <div className="flex items-center gap-2 border-b border-[#30363d] px-3 py-2 text-xs text-[#e6edf3]">
        <span className={cn("size-2 rounded-full", DOT[status])} />
        <span className="truncate font-semibold">{node?.name ?? agentKey}</span>
        <span className="ml-auto shrink-0 font-mono text-[#8b949e]">{secs !== null ? `${secs.toFixed(1)} s` : "—"}</span>
      </div>
      <div className="h-0.5 bg-[#21262d]"><div className={cn("h-full transition-all", status === "FAILED" ? "bg-[#ff7b72]" : "bg-[#3fb950]")} style={{ width: `${Math.round((live?.progress ?? 0) * 100)}%` }} /></div>
      <div ref={ref} className="h-52 overflow-y-auto px-3 py-2 font-mono text-[11px] leading-relaxed">
        {logs.length ? logs.map((l) => (
          <div key={`${l.id}-${l.text}`} className={cn("whitespace-pre-wrap break-words", LOG_COLOR[l.kind])}>
            <span className="text-[#6e7681]">{l.at.slice(11, 19)} </span>{l.text}
          </div>
        )) : <div className="text-[#6e7681]">{STATUS_LABEL[status].toLowerCase()}…</div>}
      </div>
      <div className="flex items-center gap-2 border-t border-[#30363d] px-3 py-1.5 text-[11px] text-[#8b949e]">
        <span className="truncate">{live?.message ?? STATUS_LABEL[status]}</span>
        {report ? <span className="ml-auto shrink-0 font-mono" title={`SHA-256 de los items: ${report.inputHash}`}>#{report.inputHash.slice(0, 8)}</span> : null}
      </div>
    </div>
  );
}

// ─── Manager debate ──────────────────────────────────────────────────────────
function Debate({ state, nodes }: { state: MissionLive; nodes: Map<string, AgentNode> }) {
  if (!state.conflicts.length && !state.filtered.length && !state.briefHeadline) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Debate del Head of Market Intelligence</CardTitle>
        <CardDescription>{state.briefHeadline ?? "Cruzando fuentes…"}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <div className="flex flex-col gap-2">
          {groupConflicts(state.conflicts).map(([name, list], gi) => (
            <details key={name} open={gi < 2} className="rounded-md border border-line">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="font-medium">{name}</span>
                <span className="text-xs text-ink-2">{list.length} punto(s) de debate</span>
                <span className="ml-auto flex flex-wrap gap-1">{[...new Set(list.map((c) => c.effect))].map((e) => <Badge key={e}>{EFFECT_LABEL[e] ?? e}</Badge>)}</span>
              </summary>
              <ol className="flex flex-col divide-y divide-line border-t border-line">
                {list.map((c) => (
                  <li key={c.id} className="p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">⚖ {c.title}</span>
                      <Badge className="ml-auto">{EFFECT_LABEL[c.effect] ?? c.effect}</Badge>
                    </div>
                    {c.positions.length ? (
                      <ul className="mt-2 flex flex-col gap-1 text-xs">
                        {c.positions.map((p, i) => (
                          <li key={i}><span className="font-semibold">{nodes.get(p.agentKey)?.name ?? p.agentKey}:</span> {p.says}</li>
                        ))}
                      </ul>
                    ) : null}
                    <p className="mt-2 text-xs"><span className="font-semibold">Resolución:</span> {c.resolution}</p>
                  </li>
                ))}
              </ol>
            </details>
          ))}
          {!state.conflicts.length ? <p className="text-sm text-ink-2">Sin contradicciones entre fuentes.</p> : null}
        </div>
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-2">Ruido descartado</h3>
          <ul className="flex flex-col gap-1 text-xs">
            {state.filtered.map((f, i) => <li key={i}><span className="font-medium">{f.name}</span> <span className="text-ink-2">— {f.reason}</span></li>)}
            {!state.filtered.length ? <li className="text-ink-2">Nada descartado todavía.</li> : null}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

/** Conflicts grouped by opportunity (mission-level ones, such as a missing source, first). */
function groupConflicts(conflicts: MissionLive["conflicts"]): Array<[string, MissionLive["conflicts"]]> {
  const groups = new Map<string, MissionLive["conflicts"]>();
  for (const c of conflicts) {
    const name = c.name ?? "Misión";
    groups.set(name, [...(groups.get(name) ?? []), c]);
  }
  return [...groups.entries()].sort((a, b) => (a[0] === "Misión" ? -1 : b[0] === "Misión" ? 1 : 0));
}

// ─── Jarvis ──────────────────────────────────────────────────────────────────
function Proposals({ state, missionId }: { state: MissionLive; missionId: string }) {
  if (!state.proposals.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Entrega a JARVIS — propuestas al CEO</CardTitle>
        <CardDescription>JARVIS propone; decide el CEO. «Validar» envía la oportunidad a la validación de 12 puntos desde el Radar.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y divide-line">
          {state.proposals.map((p) => (
            <li key={p.opportunityKey} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <span className="w-10 text-right font-mono tabular-nums">{Math.round(p.score * 100)}</span>
              <span className="min-w-40 flex-1 font-medium">{p.name}</span>
              <Badge className={ACTION_TONE[p.action]}>{ACTION_LABEL[p.action]}</Badge>
              <p className="w-full pl-13 text-xs text-ink-2">{p.reason}</p>
            </li>
          ))}
        </ul>
        <Link href={`/radar?mission=${missionId}`} className="mt-3 inline-block text-sm underline">Abrir en el Radar Viral &amp; Ad Spy →</Link>
      </CardContent>
    </Card>
  );
}

// ─── Launcher ────────────────────────────────────────────────────────────────
function Submit() {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending}>{pending ? "Desplegando…" : "Desplegar el enjambre"}</Button>;
}

function Launcher({ markets, projects }: { markets: string[]; projects: Array<{ id: string; name: string }> }) {
  const [state, action] = useActionState<LaunchState, FormData>(launchMissionAction, undefined);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Nueva misión</CardTitle>
        <CardDescription>Palabras clave y mercados salen de la orden; corrígelos si hace falta.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="flex flex-col gap-3 text-sm">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium">Orden</span>
            <Textarea name="query" rows={3} required placeholder="Investiga el nicho de accesorios para mascotas en USA y Europa" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium">Palabras clave (opcional, en inglés, separadas por comas)</span>
            <input name="keywords" className="h-9 rounded-md border border-line bg-surface px-2" placeholder="pet grooming, lick mat" />
          </label>
          <fieldset className="flex flex-col gap-1">
            <legend className="text-xs font-medium">Mercados (opcional)</legend>
            <div className="flex flex-wrap gap-2">
              {markets.map((m) => (
                <label key={m} className="flex items-center gap-1 text-xs"><input type="checkbox" name="markets" value={m} /> {m}</label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium">Nicho con exports de Helium 10 (Hunter)</span>
            <select name="projectId" className="h-9 rounded-md border border-line bg-surface px-2" defaultValue="">
              <option value="">Sin nicho (Hunter se omite)</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          {state?.error ? <p className="text-xs text-critical" role="alert">{state.error}</p> : null}
          <Submit />
        </form>
      </CardContent>
    </Card>
  );
}
