"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Maximize2, Minimize2, Minus } from "lucide-react";
import type { MissionBoard, MissionChannel, MissionNode, MissionReadingOut, NodeState, Tone } from "@evolvix/ops";
import { CountUp } from "@/components/live-motion";
import { MoneyPanel } from "./money-panel";

const TZ = "Europe/Madrid";
const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
const int = (x: number) => String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const dec = (x: number, d = 1) => x.toFixed(d).replace(".", ",");
const clock = (t: number, tz: string) => new Intl.DateTimeFormat("es-ES", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(t));
const hm = (iso: string) => new Intl.DateTimeFormat("es-ES", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const hms = (iso: string) => clock(new Date(iso).getTime(), TZ);
const compact = (x: number) => (x >= 1_000_000 ? `${dec(x / 1_000_000, 2)} M` : x >= 10_000 ? `${dec(x / 1000)} k` : int(x));
const duration = (s: number) => {
  const d = Math.floor(s / 86_400);
  return `${d ? `${d}d ` : ""}${pad((s % 86_400) / 3600)}:${pad((s % 3600) / 60)}:${pad(s % 60)}`;
};
const ago = (s: number) => (s < 60 ? `${Math.max(0, Math.round(s))} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${dec(s / 3600)} h`);

const STATE: Record<NodeState, { label: string; lamp: string; text: string }> = {
  EN_CURSO: { label: "En curso", lamp: "bg-accent mc-blink", text: "text-accent-strong" },
  ACTIVO: { label: "Activo (última hora)", lamp: "bg-accent", text: "text-ink" },
  GUARDIA: { label: "De guardia (24 h)", lamp: "bg-series-3", text: "text-ink" },
  FALLO: { label: "Falló", lamp: "bg-critical", text: "text-critical" },
  ESPERA: { label: "En espera", lamp: "bg-axis", text: "text-ink-2" },
};
const LEVEL = {
  NOMINAL: { label: "NOMINAL", cls: "border-good text-good-text", dot: "bg-good" },
  ATENCION: { label: "ATENCIÓN", cls: "border-warning text-warning", dot: "bg-warning mc-blink" },
  ALERTA: { label: "ALERTA", cls: "border-critical text-critical", dot: "bg-critical mc-blink" },
} as const;
const VOTE = {
  SI: { label: "GO", cls: "border-good text-good-text", dot: "bg-good" },
  NO: { label: "NO-GO", cls: "border-critical text-critical", dot: "bg-critical" },
  DUDA: { label: "HOLD", cls: "border-warning text-warning", dot: "bg-warning" },
} as const;
const toneText = (t: Tone) => (t === "good" ? "text-good-text" : t === "bad" ? "text-critical" : "text-ink-2");

function fmtReading(r: { unit: MissionReadingOut["unit"] }, v: number) {
  switch (r.unit) {
    case "EUR": return `${v < 0 ? "−" : ""}${int(Math.abs(v))} €`;
    case "PCT": return `${dec(v * 100)} %`;
    case "PTS": return dec(v);
    default: return int(v);
  }
}

function TrendIcon({ trend, tone }: { trend: "SUBE" | "BAJA" | "ESTABLE" | null; tone: Tone }) {
  const cls = `size-3.5 shrink-0 ${toneText(tone)}`;
  if (trend === "SUBE") return <ArrowUpRight className={cls} aria-label="sube" />;
  if (trend === "BAJA") return <ArrowDownRight className={cls} aria-label="baja" />;
  return <Minus className="size-3.5 shrink-0 text-ink-2" aria-label="estable" />;
}

/** Section frame of the console: a hairline box with a mono caption. */
function Panel({ title, right, children, className = "", testId }: { title: string; right?: React.ReactNode; children: React.ReactNode; className?: string; testId?: string }) {
  return (
    <section className={`mc-panel rounded-[10px] border border-line bg-surface ${className}`} data-testid={testId}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-2">
        <h2 className="font-mono text-[11px] font-medium tracking-[0.14em] text-ink-2 uppercase">{title}</h2>
        {right ? <div className="font-mono text-[11px] text-ink-2">{right}</div> : null}
      </div>
      <div className="p-3.5">{children}</div>
    </section>
  );
}

/** One telemetry channel: the last 60 minutes as thin bars (one per minute), hover for the minute and its count. */
function Channel({ c }: { c: MissionChannel }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...c.values);
  const startMs = new Date(c.start).getTime();
  const minute = (i: number) => hm(new Date(startMs + (i + 1) * c.binMinutes * 60_000).toISOString());
  return (
    <div className="relative min-w-0 rounded-[8px] border border-line bg-surface-2 p-3" data-testid="mc-channel">
      <div className="flex items-baseline justify-between gap-2">
        <div className="truncate text-[12px] text-ink-2" title={c.label}>{c.label}</div>
        <div className="flex shrink-0 items-center gap-1 font-mono text-[11px] text-ink-2" title={`Hora anterior: ${int(c.prevHour)}`}>
          <TrendIcon trend={c.trend} tone={c.tone} />
          {c.delta === 0 ? "=" : `${c.delta > 0 ? "+" : "−"}${compact(Math.abs(c.delta))}`}
        </div>
      </div>
      <div className="mt-0.5 font-mono text-[22px] leading-tight font-semibold text-ink"><CountUp value={c.lastHour} format={compact} ms={700} /></div>
      <div className="text-[11px] text-ink-2">{c.unit} en la última hora · antes {compact(c.prevHour)}</div>
      <div className="relative mt-2 flex h-12 items-end gap-px border-b border-axis" role="img" aria-label={`${c.label} por minuto: ${c.values.join(", ")}`} onMouseLeave={() => setHover(null)}>
        {c.values.map((v, i) => (
          <div key={i} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)}>
            <div className={`w-full rounded-t-[2px] transition-[height] duration-700 ease-out ${c.key === "failures" || c.key === "alerts" ? "bg-critical" : "bg-series-1"} ${hover === i ? "opacity-100" : "opacity-80"}`}
              style={{ height: v ? `${Math.max(6, (v / max) * 100)}%` : "0%" }} />
          </div>
        ))}
        {c.values.every((v) => v === 0) ? <div className="absolute inset-0 grid place-items-center font-mono text-[10px] text-ink-2">sin actividad en 60 min</div> : null}
      </div>
      {hover !== null ? (
        <div className="tip pointer-events-none absolute right-2 bottom-1 z-10 rounded-md px-2 py-0.5 font-mono text-[11px]">
          {minute(hover)} · {int(c.values[hover]!)} {c.unit}
        </div>
      ) : (
        <div className="mt-1 flex justify-between font-mono text-[10px] text-ink-2"><span>−60 min</span><span>ahora</span></div>
      )}
    </div>
  );
}

/** Measured telemetry of this server, kept in the browser push by push (one point every 2 s). */
function Scope({ label, unit, points, digits = 1 }: { label: string; unit: string; points: number[]; digits?: number }) {
  const W = 300, H = 56;
  const max = Math.max(...points, 1e-9) * 1.15;
  const min = 0;
  const x = (i: number) => (i * W) / Math.max(1, points.length - 1);
  const y = (v: number) => H - 2 - ((v - min) / (max - min)) * (H - 6);
  const d = points.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <div className="min-w-0" data-testid="mc-scope">
      <div className="flex items-baseline justify-between text-[11px]">
        <span className="text-ink-2">{label}</span>
        <span className="font-mono text-ink">{last === undefined ? "—" : `${dec(last, digits)} ${unit}`}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-14 w-full" preserveAspectRatio="none" role="img" aria-label={`${label}: ${points.map((p) => dec(p, digits)).join(", ")}`}>
        {[0.25, 0.5, 0.75].map((k) => <line key={k} x1="0" x2={W} y1={H * k} y2={H * k} stroke="var(--grid)" strokeWidth="1" />)}
        {points.length > 1 ? <path d={d} fill="none" stroke="var(--series-1)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /> : null}
        {last !== undefined ? <circle cx={x(points.length - 1)} cy={y(last)} r="3" fill="var(--series-1)" stroke="var(--surface)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /> : null}
      </svg>
    </div>
  );
}

function Reading({ r }: { r: MissionReadingOut }) {
  const body = (
    <div className="h-full rounded-[8px] border border-line bg-surface-2 p-3 transition-colors hover:border-[var(--border-strong)]" data-testid="mc-reading">
      <div className="line-clamp-2 min-h-[2.4em] text-[11.5px] leading-[1.2] text-ink-2" title={r.label}>{r.label}</div>
      <div className="mt-0.5 font-mono text-[20px] leading-tight font-semibold text-ink">
        {r.value === null ? "—" : <CountUp value={r.value} format={(v) => fmtReading(r, v)} />}
      </div>
      <div className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-ink-2">
        {r.delta === null ? <span>{r.value === null ? "sin dato todavía" : "sin lectura anterior"}</span> : (
          <>
            <TrendIcon trend={r.trend} tone={r.tone} />
            <span>{r.delta === 0 ? "sin cambio" : `${r.delta > 0 ? "+" : "−"}${fmtReading(r, Math.abs(r.delta))}`}</span>
            {r.tone !== "neutral" ? <span>· {r.tone === "good" ? "mejor" : "peor"}</span> : null}
          </>
        )}
      </div>
    </div>
  );
  return r.href ? <Link href={r.href} className="block min-w-0">{body}</Link> : body;
}

function NodeRow({ n }: { n: MissionNode }) {
  const s = STATE[n.state];
  const max = Math.max(1, ...n.bins);
  const row = (
    <div className={`grid grid-cols-[10px_minmax(0,1fr)_64px_52px] items-center gap-2 rounded-[6px] px-1.5 py-1 hover:bg-hover ${n.state === "EN_CURSO" ? "mc-flash" : ""}`} data-testid="mc-node" data-state={n.state}
      title={`${n.name} · ${s.label}${n.lastText ? `\n${n.lastText}` : ""}${n.lastAt ? `\nÚltima vez: ${hms(n.lastAt)}` : ""}\n24 h: ${n.last24h} (${n.ok24h} bien, ${n.fail24h} fallo(s))`}>
      <span className={`size-2 rounded-full ${s.lamp}`} aria-label={s.label} />
      <div className="min-w-0">
        <div className={`truncate text-[12px] ${n.level >= 2 ? "font-semibold" : ""} ${s.text}`}>{n.name}</div>
        <div className="truncate font-mono text-[10.5px] text-ink-2">{n.lastText ?? n.title}</div>
      </div>
      <div className="flex h-5 items-end gap-px" aria-hidden>
        {n.bins.map((v, i) => <div key={i} className={`flex-1 rounded-t-[1px] ${v ? (n.state === "FALLO" ? "bg-critical" : "bg-series-1") : "bg-grid"}`} style={{ height: v ? `${Math.max(20, (v / max) * 100)}%` : "12%" }} />)}
      </div>
      <div className="text-right font-mono text-[10.5px] leading-tight text-ink-2"><span className="text-ink">{n.last1h}</span>/h<br />{n.last24h}/24h</div>
    </div>
  );
  return n.href ? <Link href={n.href}>{row}</Link> : row;
}

export function MissionControl({ initial }: { initial: MissionBoard }) {
  const [board, setBoard] = useState(initial);
  const [received, setReceived] = useState<number | null>(null);
  const [tick, setTick] = useState<number | null>(null);
  const [skew, setSkew] = useState(0);
  const [link, setLink] = useState<"CONECTANDO" | "EN DIRECTO" | "SIN ENLACE">("CONECTANDO");
  const [scope, setScope] = useState<{ db: number[]; heap: number[]; load: number[] }>({ db: [], heap: [], load: [] });
  const [pushes, setPushes] = useState(0);
  const [full, setFull] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const root = useRef<HTMLDivElement>(null);
  const seen = useRef<Set<string>>(new Set(initial.log.map((l) => `${l.at}|${l.source}|${l.text}`)));

  const take = useCallback((b: MissionBoard) => {
    const t = Date.now();
    setBoard(b);
    setReceived(t);
    setSkew(new Date(b.now).getTime() - t);
    setPushes((p) => p + 1);
    if (b.system) {
      const s = b.system;
      setScope((o) => ({ db: [...o.db, s.dbMs].slice(-90), heap: [...o.heap, s.heapMb].slice(-90), load: [...o.load, s.load1].slice(-90) }));
    }
    const nowFresh = new Set<string>();
    for (const l of b.log) {
      const k = `${l.at}|${l.source}|${l.text}`;
      if (!seen.current.has(k)) { nowFresh.add(k); seen.current.add(k); }
    }
    if (nowFresh.size) setFresh(nowFresh);
  }, []);

  useEffect(() => {
    take(initial);
    const es = new EventSource("/api/mision");
    es.addEventListener("board", (e) => { setLink("EN DIRECTO"); take(JSON.parse((e as MessageEvent).data) as MissionBoard); });
    es.onerror = () => setLink("SIN ENLACE");
    const id = window.setInterval(() => setTick(Date.now()), 1000);
    setTick(Date.now());
    const onFs = () => setFull(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => { es.close(); window.clearInterval(id); document.removeEventListener("fullscreenchange", onFs); };
  }, [initial, take]);

  const now = tick === null ? null : tick + skew;
  const age = tick !== null && received !== null ? (tick - received) / 1000 : null;
  const linkState = age !== null && age > 10 ? "SIN ENLACE" : link;
  const level = LEVEL[board.status.level];
  const met = now !== null && board.met.since ? Math.max(0, (now - new Date(board.met.since).getTime()) / 1000) : null;
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  };
  const workerOff = board.met.workerStatus === "DOWN" || board.met.workerStatus === "NEVER";
  const nodes = useMemo(() => board.departments.reduce((n, d) => n + d.nodes.length, 0), [board]);

  return (
    <div ref={root} className={`mc-dark rounded-[12px] bg-page text-ink ${full ? "overflow-auto p-5" : "p-3 sm:p-4"}`} data-testid="mission-control">
      {/* ─── status bar ─── */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line pb-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-[8px] border border-line bg-surface font-mono text-[13px] font-bold text-accent-strong">E</span>
          <div>
            <div className="font-mono text-[12px] font-semibold tracking-[0.18em] text-ink">EVOLVIX · CONTROL DE MISIÓN</div>
            <div className="font-mono text-[10.5px] text-ink-2">{board.mode} · {nodes} puestos · {board.policyVersion}</div>
          </div>
        </div>
        <div className={`flex items-center gap-2 rounded-[6px] border px-2.5 py-1 font-mono text-[12px] font-semibold tracking-wider ${level.cls}`} data-testid="mc-status">
          <span className={`size-2 rounded-full ${level.dot}`} aria-hidden />{level.label}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[12px]">
          <span title="Tiempo desde que arrancó el worker (el motor de la empresa)"><span className="text-ink-2">MET </span><span className="text-ink" data-testid="mc-met">{met === null ? (board.met.workerStatus === "NOT_EXPECTED" ? "sin worker (en la web)" : "SIN WORKER") : `T+ ${duration(met)}`}</span></span>
          <span><span className="text-ink-2">UTC </span><span className="text-ink">{now === null ? "--:--:--" : clock(now, "UTC")}</span></span>
          <span><span className="text-ink-2">MADRID </span><span className="text-ink">{now === null ? "--:--:--" : clock(now, TZ)}</span></span>
          <span className="flex items-center gap-1.5" data-testid="mc-link">
            <span className={`size-1.5 rounded-full ${linkState === "EN DIRECTO" ? "bg-good mc-blink" : linkState === "SIN ENLACE" ? "bg-critical" : "bg-warning"}`} aria-hidden />
            <span className="text-ink">{linkState}</span>
            <span className="text-ink-2">· dato de hace {age === null ? "—" : ago(age)} · {pushes} recepciones</span>
          </span>
        </div>
        <button type="button" onClick={toggleFull} className="ml-auto inline-flex items-center gap-1.5 rounded-[6px] border border-line bg-surface px-2.5 py-1 font-mono text-[11.5px] text-ink hover:bg-hover" data-testid="mc-fullscreen">
          {full ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}{full ? "Salir" : "Pantalla completa"}
        </button>
      </div>
      {board.status.reasons.length ? (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11.5px] text-ink-2" data-testid="mc-reasons">
          {board.status.reasons.map((r) => <span key={r}>▸ {r}</span>)}
        </div>
      ) : null}

      {/* ─── key readings ─── */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8" data-testid="mc-readings">
        {board.readings.map((r) => <Reading key={r.key} r={r} />)}
      </div>

      {/* ─── sales and money ─── */}
      {board.money ? <MoneyPanel money={board.money} now={now ?? new Date(board.now).getTime()} /> : null}

      {/* ─── poll · telemetry · clocks ─── */}
      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,300px)_minmax(0,1fr)_minmax(0,300px)]">
        <Panel title="Votación GO / NO-GO" right={board.poll?.at ? hm(board.poll.at) : undefined} testId="mc-poll">
          {board.poll ? (
            <>
              <div className="text-[12.5px] font-semibold text-ink">{board.poll.product}</div>
              <div className="mt-0.5 font-mono text-[11px] text-ink-2">{board.poll.go} GO · {board.poll.noGo} NO-GO · {board.poll.hold} HOLD</div>
              <ul className="mt-2.5 flex flex-col gap-1.5">
                {board.poll.heads.map((h) => {
                  const v = VOTE[h.vote];
                  return (
                    <li key={h.key} className="flex items-start gap-2" title={h.reason} data-testid="mc-poll-head">
                      <span className={`mt-px inline-flex w-[58px] shrink-0 items-center justify-center gap-1 rounded-[4px] border py-px font-mono text-[10.5px] font-semibold ${v.cls}`}><span className={`size-1.5 rounded-full ${v.dot}`} aria-hidden />{v.label}</span>
                      <div className="min-w-0"><div className="text-[12px] text-ink">{h.area}</div><div className="truncate text-[10.5px] text-ink-2">{h.reason}</div></div>
                    </li>
                  );
                })}
              </ul>
              {board.poll.table ? (
                <div className={`mt-3 rounded-[6px] border px-2.5 py-1.5 font-mono text-[11.5px] ${VOTE[board.poll.table].cls}`}>
                  MESA: {VOTE[board.poll.table].label}<div className="mt-0.5 font-sans text-[11px] text-ink-2">{board.poll.tableReason}</div>
                </div>
              ) : null}
              <Link href="/responsables" className="mt-2 inline-block text-[11.5px] text-ink-2 underline-offset-2 hover:text-ink hover:underline">Ver todos los productos →</Link>
            </>
          ) : <p className="text-[12px] text-ink-2">La mesa aún no ha votado. Vota cada hora (worker) o al abrir Responsables.</p>}
        </Panel>

        <Panel title="Telemetría · última hora, minuto a minuto" right="frente a la hora anterior" testId="mc-telemetry">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {board.channels.map((c) => <Channel key={c.key} c={c} />)}
          </div>
        </Panel>

        <div className="flex flex-col gap-3">
          <Panel title="Cuentas atrás" testId="mc-countdowns">
            <ul className="flex flex-col gap-2.5">
              {board.countdowns.map((c) => {
                const left = now !== null && c.dueAt ? (new Date(c.dueAt).getTime() - now) / 1000 : null;
                return (
                  <li key={c.key}>
                    <div className="text-[11.5px] text-ink-2">{c.label}</div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[20px] font-semibold text-ink" data-testid={`mc-countdown-${c.key}`}>
                        {c.paused ? "EN PAUSA" : left === null ? (c.dueAt ? "—" : "SIN REGISTRO") : left > 0 ? `T− ${duration(left)}` : `T+ ${duration(-left)}`}
                      </span>
                      <span className="font-mono text-[10.5px] text-ink-2">cada {c.everyMinutes} min</span>
                    </div>
                    {c.lastAt ? <div className="font-mono text-[10.5px] text-ink-2">último: {hms(c.lastAt)}{left !== null && left <= 0 && !c.paused ? (workerOff ? " · vencido: el worker no está en marcha" : " · vencido: le toca en el próximo turno del worker") : ""}</div> : null}
                  </li>
                );
              })}
            </ul>
          </Panel>
          <Panel title="Este servidor · cada 2 s" right={board.system ? `${board.system.cpus} vCPU` : undefined} testId="mc-system">
            {board.system ? (
              <div className="flex flex-col gap-3">
                <Scope label="Latencia de la base de datos" unit="ms" points={scope.db} digits={1} />
                <Scope label="Carga de la máquina (1 min)" unit="" points={scope.load} digits={2} />
                <Scope label="Memoria de la web" unit="MB" points={scope.heap} digits={0} />
                <div className="flex justify-between font-mono text-[10.5px] text-ink-2">
                  <span>web en marcha {duration(board.system.uptimeS)}</span><span>RSS {int(board.system.rssMb)} MB</span>
                </div>
              </div>
            ) : <p className="text-[12px] text-ink-2">Sin medidas.</p>}
          </Panel>
        </div>
      </div>

      {/* ─── every agent ─── */}
      <Panel className="mt-3" title="Todos los puestos · qué hace cada agente" right={
        <span className="flex flex-wrap gap-x-3 gap-y-1">
          {(Object.keys(STATE) as NodeState[]).map((k) => (
            <span key={k} className="inline-flex items-center gap-1" data-testid={`mc-count-${k}`}><span className={`size-1.5 rounded-full ${STATE[k].lamp}`} aria-hidden />{STATE[k].label.split(" (")[0]} {board.states[k]}</span>
          ))}
        </span>
      } testId="mc-roster">
        <div className="grid gap-x-4 gap-y-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {board.departments.map((d) => (
            <div key={d.key} className="min-w-0" data-testid="mc-department">
              <div className="mb-1 flex items-center justify-between border-b border-line pb-1">
                <span className="font-mono text-[10.5px] tracking-[0.12em] text-ink-2 uppercase">{d.label}</span>
                <span className="font-mono text-[10.5px] text-ink-2">{d.busy}/{d.nodes.length} activos</span>
              </div>
              {d.nodes.map((n) => <NodeRow key={n.key} n={n} />)}
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-ink-2">Barras: lo que hizo cada puesto en cada una de las últimas 24 horas. «/h» y «/24h»: trabajos terminados. La mesa de lanzamiento, Marketing y Diseño calculan dentro de cada plan del Director.</p>
      </Panel>

      {/* ─── log ─── */}
      <Panel className="mt-3" title="Registro de la misión" right={`${board.log.length} últimos movimientos`} testId="mc-log">
        <ol className="max-h-[360px] overflow-auto font-mono text-[11.5px] leading-relaxed">
          {board.log.map((l) => {
            const k = `${l.at}|${l.source}|${l.text}`;
            return (
              <li key={k} className={`grid grid-cols-[64px_minmax(0,180px)_minmax(0,1fr)] gap-3 border-b border-line/60 px-1 py-0.5 ${fresh.has(k) ? "mc-flash" : ""}`} data-testid="mc-log-line">
                <span className="text-ink-2">{l.running ? "AHORA" : hms(l.at)}</span>
                <span className="truncate text-ink">{l.who}</span>
                <span className={`truncate ${l.ok === false ? "text-critical" : "text-ink-2"}`}>
                  {l.ok === false ? "✕ " : l.running ? "▶ " : ""}{l.href ? <Link href={l.href} className="hover:text-ink hover:underline">{l.text}</Link> : l.text}
                </span>
              </li>
            );
          })}
          {board.log.length === 0 ? <li className="text-ink-2">Sin movimientos en las últimas 24 h.</li> : null}
        </ol>
      </Panel>
    </div>
  );
}
