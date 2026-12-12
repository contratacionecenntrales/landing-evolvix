"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import type { LiveBoard as Board, LiveSeries } from "@evolvix/ops";
import { CountUp, SwarmNetwork, Ticker } from "./live-motion";

const TZ = "Europe/Madrid";
const time = (iso: string, seconds = true) =>
  new Intl.DateTimeFormat("es-ES", { timeZone: TZ, hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}), hour12: false }).format(new Date(iso));
const day = (iso: string) => new Intl.DateTimeFormat("es-ES", { timeZone: TZ, day: "numeric", month: "short" }).format(new Date(iso));
const int = (x: number) => String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const eur = (x: number | null) => (x === null ? "—" : `${x < 0 ? "−" : ""}${int(Math.abs(x))} €`);
const pct = (x: number | null) => (x === null ? "—" : `${(x * 100).toFixed(1).replace(".", ",")} %`);
const compact = (x: number) => (x >= 1_000_000 ? `${(x / 1_000_000).toFixed(2).replace(".", ",")} M` : x >= 10_000 ? `${(x / 1000).toFixed(1).replace(".", ",")} k` : int(x));

/** Bin i of a series → its closing instant. */
const binEnd = (s: LiveSeries, i: number) => new Date(new Date(s.start).getTime() + (i + 1) * s.binMinutes * 60_000).toISOString();
const binLabel = (s: LiveSeries, i: number) => (s.binMinutes >= 1440 ? day(binEnd(s, i)) : `${time(new Date(new Date(binEnd(s, i)).getTime() - s.binMinutes * 60_000).toISOString(), false)}–${time(binEnd(s, i), false)}`);

/** Area sparkline (one series: no legend), 2px line, end dot, crosshair + tooltip on hover. */
function Spark({ series, color, unit, testId }: { series: LiveSeries; color: string; unit: string; testId?: string }) {
  const id = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const W = 240, H = 64, pad = 4;
  const v = series.values;
  const max = Math.max(1, ...v);
  const x = (i: number) => pad + (i * (W - 2 * pad)) / Math.max(1, v.length - 1);
  const y = (n: number) => H - pad - (n / max) * (H - 2 * pad - 6);
  const line = v.map((n, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(" ");
  const area = `${line} L${x(v.length - 1).toFixed(1)},${H - pad} L${x(0).toFixed(1)},${H - pad} Z`;
  return (
    <div className="relative" data-testid={testId}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-16 w-full overflow-visible" role="img" aria-label={`${series.label}: ${v.join(", ")}`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.round(((e.clientX - r.left) / r.width) * (v.length - 1)); setHover(Math.max(0, Math.min(v.length - 1, i))); }}>
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity="0.45" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient>
        </defs>
        <path d={area} fill={`url(#g${id})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(v.length - 1)} cy={y(v[v.length - 1] ?? 0)} r="4" fill={color} stroke="var(--surface)" strokeWidth="2" />
        {hover !== null ? <><line x1={x(hover)} x2={x(hover)} y1={pad} y2={H - pad} stroke="var(--text-2)" strokeDasharray="2 3" strokeWidth="1" /><circle cx={x(hover)} cy={y(v[hover]!)} r="4" fill={color} stroke="var(--surface)" strokeWidth="2" /></> : null}
      </svg>
      {hover !== null ? (
        <div className="pointer-events-none absolute -top-9 z-10 tip rounded-lg px-2 py-1 text-[11px] whitespace-nowrap" style={{ left: `clamp(0px, calc(${(x(hover) / W) * 100}% - 60px), calc(100% - 120px))` }}>
          <span className="text-ink-2">{binLabel(series, hover)} · </span><span className="tabular font-semibold">{int(v[hover]!)} {unit}</span>
        </div>
      ) : null}
    </div>
  );
}

function Kpi({ label, value, hint, children, testId, accent }: { label: string; value: React.ReactNode; hint: string; children?: React.ReactNode; testId: string; accent?: boolean }) {
  return (
    <div className={`panel lift rounded-2xl p-5 ${accent ? "panel-glow glow-ring" : ""}`} data-testid={testId}>
      <div className="text-xs font-medium text-ink-2">{label}</div>
      <div className="mt-1 text-3xl font-bold tracking-tight tabular">{value}</div>
      <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-ink-2"><span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden /><span className="truncate" title={hint}>{hint}</span></div>
      {children ? <div className="mt-3">{children}</div> : null}
    </div>
  );
}

/** Activity bars (2 h in 5-min bins): thin bars with a 2px gap, 4px rounded tops anchored to the baseline, per-bar tooltip. */
function ActivityBars({ series }: { series: LiveSeries }) {
  const [hover, setHover] = useState<number | null>(null);
  const v = series.values;
  const max = Math.max(1, ...v);
  const ticks = [...new Set([0, Math.round(max / 2), max])];
  return (
    <div className="relative" data-testid="live-activity">
      <div className="relative flex h-56 gap-[2px] border-b border-axis pl-8" role="img" aria-label={`${series.label}: ${v.join(", ")}`}>
        <div className="pointer-events-none absolute inset-0 left-8 flex flex-col justify-between" aria-hidden>{[...ticks].reverse().map((t, i) => <div key={i} className={`border-t ${i === ticks.length - 1 ? "border-transparent" : "border-dashed border-line"}`} />)}</div>
        <div className="pointer-events-none absolute top-0 left-0 flex h-56 -translate-y-1.5 flex-col justify-between text-[10px] text-ink-2 tabular">{[...ticks].reverse().map((t, i) => <span key={i} className={i === ticks.length - 1 ? "translate-y-3" : ""}>{t}</span>)}</div>
        {v.map((n, i) => (
          <div key={i} className="group relative flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <div className="col-grow w-full rounded-t-[4px] transition-all duration-500"
              style={{ height: `${Math.max(n ? 3 : 0, (n / max) * 100)}%`, background: i === v.length - 1 ? "var(--accent-strong)" : "var(--series-1)", opacity: hover === null || hover === i ? 1 : 0.55 }} />
            {hover === i ? (
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 tip rounded-lg px-2 py-1 text-[11px] whitespace-nowrap">
                <span className="text-ink-2">{binLabel(series, i)} · </span><span className="font-semibold tabular">{n} evento(s)</span>
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {v.every((n) => n === 0) ? <div className="pointer-events-none absolute inset-0 grid place-items-center pl-8 text-xs text-ink-2">Sin eventos en las últimas 2 h: el enjambre espera la próxima misión del piloto (cada 12 h) o una tuya.</div> : null}
      <div className="mt-1.5 flex justify-between pl-8 text-[10px] text-ink-2 tabular"><span>{time(series.start, false)}</span><span>{time(binEnd(series, Math.floor(v.length / 2) - 1), false)}</span><span>ahora</span></div>
    </div>
  );
}

/** Radar: one blip per agent working now (position from its name: stable, never random). */
function Radar({ running }: { running: Board["running"] }) {
  const blips = running.map((r, i) => {
    let h = 0;
    for (const ch of r.agent) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const a = ((h % 360) * Math.PI) / 180;
    const d = 0.35 + ((h >> 9) % 55) / 100;
    return { ...r, i, cx: 50 + Math.cos(a) * d * 44, cy: 50 + Math.sin(a) * d * 44 };
  });
  return (
    <svg viewBox="0 0 100 100" className="size-44 shrink-0" role="img" aria-label={`${running.length} agente(s) trabajando ahora`}>
      <defs>
        <radialGradient id="rg"><stop offset="0%" stopColor="var(--series-1)" stopOpacity="0.25" /><stop offset="100%" stopColor="var(--series-1)" stopOpacity="0.02" /></radialGradient>
        <linearGradient id="sw" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="var(--accent)" stopOpacity="0" /><stop offset="100%" stopColor="var(--accent)" stopOpacity="0.5" /></linearGradient>
      </defs>
      <circle cx="50" cy="50" r="46" fill="url(#rg)" stroke="var(--grid)" />
      {[34, 22, 10].map((r) => <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="var(--grid)" />)}
      <line x1="4" y1="50" x2="96" y2="50" stroke="var(--grid)" /><line x1="50" y1="4" x2="50" y2="96" stroke="var(--grid)" />
      <g className="radar-sweep"><path d="M50 50 L96 50 A46 46 0 0 0 82.5 17.5 Z" fill="url(#sw)" /></g>
      {blips.map((b) => <circle key={b.i} cx={b.cx} cy={b.cy} r="2.6" fill="var(--accent)" stroke="var(--surface)" strokeWidth="1"><title>{b.agent}</title></circle>)}
      <circle cx="50" cy="50" r="3" fill="var(--accent)" />
    </svg>
  );
}

const KIND_STYLE: Record<string, string> = {
  ENJAMBRE: "bg-series-1/10 text-ink border-series-1/40",
  AGENTE: "bg-series-3/10 text-ink border-series-3/40",
  ALERTA: "bg-critical/10 text-ink border-critical/40",
  PILOTO: "bg-series-2/10 text-ink border-series-2/40",
  DECISION: "bg-good/10 text-ink border-good/40",
  SISTEMA: "bg-surface-3 text-ink-2 border-line",
  PROVEEDOR: "bg-accent-soft text-ink border-accent/40",
};

const WORKER_TEXT: Record<string, string> = { OK: "latiendo", LATE: "con retraso", DOWN: "caído", NEVER: "sin latido aún", NOT_EXPECTED: "en línea (sin Redis)" };

export function LiveBoard({ initial, greeting }: { initial: Board; greeting?: string }) {
  const [board, setBoard] = useState<Board>(initial);
  const [connected, setConnected] = useState(false);
  const [age, setAge] = useState<number | null>(null);
  useEffect(() => {
    const es = new EventSource("/api/live");
    es.addEventListener("board", (e) => { setBoard(JSON.parse((e as MessageEvent).data) as Board); setConnected(true); });
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    return () => es.close();
  }, []);
  useEffect(() => {
    const tick = () => setAge(Math.max(0, Math.round((Date.now() - new Date(board.now).getTime()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [board.now]);

  const k = board.kpis;
  const d = board.director;
  const a = board.autonomy;
  const seenFeed = useMemo(() => new Set(initial.feed.map((f) => f.at + f.text)), [initial]);

  return (
    <div className="flex flex-col gap-5" data-testid="live-board" data-now={board.now}>
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {greeting ? <div className="text-sm font-medium text-accent-strong" data-testid="greeting">{greeting} · Evolvix Global</div> : null}
          <h1 className="text-[28px] leading-tight font-bold tracking-tight">Centro de mando <span className="bg-gradient-to-r from-accent to-series-3 bg-clip-text text-transparent">en vivo</span></h1>
          <p className="text-sm text-ink-2">Toda la empresa en una pantalla: cada cifra es un recuento exacto de sus propias tablas, actualizado en directo cada pocos segundos.</p>
        </div>
        <div className="flex items-center gap-2 text-xs" data-testid="live-status">
          <span className={`flex items-center gap-2 rounded-full border px-3 py-1 font-semibold ${connected ? "border-accent/40 bg-accent-soft text-accent-strong" : "border-line text-ink-2"}`}>
            {connected ? <span className="live-dot" aria-hidden /> : null}{connected ? "En directo" : "Conectando…"}
          </span>
          <span className="text-ink-2 tabular">datos de las {time(board.now)}{age !== null ? ` · hace ${age} s` : ""}</span>
        </div>
      </section>


      <Ticker items={board.feed.slice(0, 10).map((f) => ({ kind: f.kind, text: f.text }))} />

      <section className="panel glow-ring relative overflow-hidden rounded-3xl p-6" data-testid="live-autonomy">
        <div aria-hidden className="aurora -top-24 -left-16 size-72 bg-accent" />
        <div aria-hidden className="aurora -right-20 -bottom-28 size-80 bg-series-3" style={{ animationDelay: "-6s" }} />
        <div className="relative grid gap-6 xl:grid-cols-[300px_1fr]">
          <div className="flex flex-col gap-4">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.18em] text-accent-strong uppercase"><span className="live-dot" aria-hidden />Empresa autónoma · 24/7</div>
              <h2 className="shimmer-text mt-1 text-2xl leading-tight font-extrabold tracking-tight">Investiga, evalúa, contacta y decide sola</h2>
              <p className="mt-1 text-xs text-ink-2">Lo que la empresa hizo sin nadie en las últimas 24 h. Solo pagar y publicar esperan a una persona.</p>
            </div>
            <dl className="grid grid-cols-2 gap-2.5">
              {[
                { k: "Misiones del enjambre", v: a.missions24h },
                { k: "Anuncios analizados", v: a.scouted.ads },
                { k: "Fábricas evaluadas", v: a.scouted.factories },
                { k: "Proveedores contactados", v: a.suppliers.contacted },
                { k: "Decisiones del CEO delegado", v: board.autopilot?.decisionsToday ?? 0 },
                { k: "Cotizaciones recibidas", v: a.suppliers.quoted },
              ].map((x, i) => (
                <div key={x.k} className="rise rounded-xl border border-line bg-surface/80 px-3 py-2.5 backdrop-blur" style={{ animationDelay: `${150 + i * 70}ms` }}>
                  <dd className="text-2xl font-bold"><CountUp value={x.v} format={int} ms={1200} /></dd>
                  <dt className="text-[11px] leading-tight text-ink-2">{x.k}</dt>
                </div>
              ))}
            </dl>
            <Link href="/proveedores" className="w-fit rounded-full bg-accent-strong px-4 py-1.5 text-xs font-semibold text-[var(--accent-ink)] shadow-[var(--shadow)] transition hover:brightness-110">Ver el contacto con proveedores →</Link>
          </div>
          <SwarmNetwork busy={board.running.map((r) => r.agent)} counts={{ ...a.scouted, contacted: a.suppliers.contacted, quoted: a.suppliers.quoted }} />
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi testId="live-kpi-products" label="Productos en el pipeline" value={<CountUp value={k.active} format={int} />} hint={`${int(k.products)} en total · ${int(k.approved)} aprobados`} accent>
          <Spark series={board.series.evaluations} color="var(--series-1)" unit="evaluaciones" testId="live-spark-evaluations" />
          <div className="mt-1 text-[11px] text-ink-2">{int(k.evaluations14d)} evaluaciones en 14 días · {int(k.pass14d)} PASS</div>
        </Kpi>
        <Kpi testId="live-kpi-runs" label="Agentes de IA · 24 h" value={<CountUp value={k.runs24h} format={int} />} hint={`ejecuciones · ${k.runSuccess24h === null ? "sin terminadas" : `${pct(k.runSuccess24h)} con éxito`}`}>
          <Spark series={board.series.runs} color="var(--series-3)" unit="ejecuciones" testId="live-spark-runs" />
          <div className="mt-1 text-[11px] text-ink-2">{compact(k.tokens24h)} tokens de IA registrados en 24 h{board.mode === "SANDBOX" ? " (SANDBOX no llama a la IA)" : ""}</div>
        </Kpi>
        <Kpi testId="live-kpi-alerts" label="Alertas abiertas" value={<CountUp value={k.alertsOpen} format={int} />} hint={k.alertsCritical ? `${int(k.alertsCritical)} ${k.alertsCritical === 1 ? "crítica" : "críticas"} · revisar` : "ninguna crítica"}>
          <div className="flex items-center gap-2 text-xs">
            <span className={`rounded-full border px-2 py-0.5 font-semibold ${k.alertsCritical ? "border-critical/50 bg-critical/15 text-ink" : "border-good/40 bg-good/10 text-good-text"}`}>{k.alertsCritical ? "▲ Crítico" : "✓ Bajo control"}</span>
            <Link href="/alertas" className="text-ink-2 underline-offset-2 hover:text-ink hover:underline">Ver alertas</Link>
          </div>
          <div className="mt-3 text-[11px] text-ink-2">{int(k.events2h)} eventos del enjambre en 2 h · {int(k.org)} puestos en el organigrama</div>
        </Kpi>
        <Kpi testId="live-kpi-director" label="Primera inversión · escenario base" value={d?.baseProfitEur == null ? "—" : <CountUp value={d.baseProfitEur} format={(x) => eur(x)} ms={1400} />} hint={d?.product ? `ROI ${pct(d.baseRoi)} · ${d.product}` : "sin plan del Director todavía"}>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-line bg-surface-2 px-2.5 py-2"><dt className="text-ink-2">Inversión</dt><dd className="font-semibold tabular">{eur(d?.totalEur ?? null)}</dd></div>
            <div className="rounded-lg border border-line bg-surface-2 px-2.5 py-2"><dt className="text-ink-2">Conservador</dt><dd className="font-semibold tabular">{eur(d?.conservativeProfitEur ?? null)}</dd></div>
            <div className="col-span-2 rounded-lg border border-line bg-surface-2 px-2.5 py-2"><dt className="text-ink-2">Caja recuperada (base)</dt><dd className="font-semibold tabular">{d?.paybackDate ?? "—"} · plan {d?.status ?? "—"}</dd></div>
          </dl>
        </Kpi>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="panel rounded-2xl p-5 xl:col-span-2">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div><h2 className="text-sm font-semibold">Actividad del enjambre</h2><p className="text-xs text-ink-2">Eventos registrados cada 5 minutos · últimas 2 horas ({int(k.events2h)} en total)</p></div>
            <Link href="/sala-de-juntas" className="rounded-full border border-line px-3 py-1 text-xs text-ink-2 hover:text-ink">Sala de Juntas</Link>
          </div>
          <ActivityBars series={board.series.activity} />
        </div>
        <div className="panel rounded-2xl p-5" data-testid="live-feed">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Flujo de actividad en directo</h2><span className="flex items-center gap-1.5 text-[11px] font-medium text-accent-strong"><span className="live-dot" aria-hidden />streaming</span></div>
          {board.feed.length === 0 ? <p className="text-xs text-ink-2">Aún no hay actividad registrada.</p> : (
            <ol className="-mr-2 flex max-h-[268px] flex-col gap-2.5 overflow-y-auto pr-2">
              {board.feed.map((f) => (
                <li key={f.at + f.text} className={`flex gap-2.5 text-xs ${seenFeed.has(f.at + f.text) ? "" : "feed-in"}`} data-testid="live-feed-item">
                  <span className="w-14 shrink-0 pt-0.5 font-mono text-[11px] text-ink-2 tabular">{time(f.at)}</span>
                  <span className={`h-fit shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ${KIND_STYLE[f.kind] ?? KIND_STYLE.SISTEMA}`}>{f.kind}</span>
                  {f.href ? <Link href={f.href} className="min-w-0 leading-snug hover:underline">{f.text}</Link> : <span className="min-w-0 leading-snug">{f.text}</span>}
                  {f.count ? <span className="ml-auto h-fit shrink-0 rounded-full bg-surface-3 px-1.5 text-[10px] font-semibold text-ink-2 tabular">×{f.count}</span> : null}
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="panel rounded-2xl p-5" data-testid="live-radar">
          <h2 className="text-sm font-semibold">Agentes trabajando ahora</h2>
          <p className="text-xs text-ink-2">Tareas del enjambre y ejecuciones de agentes en curso en este instante</p>
          <div className="mt-4 flex flex-wrap items-center gap-6">
            <Radar running={board.running} />
            <div className="min-w-0 flex-1">
              <div className="text-4xl font-bold tabular"><CountUp value={board.running.length} /></div>
              <div className="text-xs text-ink-2">en curso de {int(k.org)} puestos</div>
              <ul className="mt-3 flex flex-col gap-1.5 text-xs">
                {board.running.slice(0, 6).map((r, i) => <li key={i} className="truncate border-l-2 border-accent pl-2"><span className="font-semibold">{r.agent}</span>{r.message ? <span className="text-ink-2"> · {r.message}</span> : null}</li>)}
                {board.running.length === 0 ? <li className="text-ink-2">Nadie en curso: el piloto lanza el siguiente ciclo cada 30 min.</li> : null}
              </ul>
            </div>
          </div>
        </div>
        <div className="panel rounded-2xl p-5" data-testid="live-system">
          <h2 className="text-sm font-semibold">Estado de la plataforma</h2>
          <p className="text-xs text-ink-2">Worker, piloto automático, CEO delegado y Top 5 de hoy</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
            {[
              { k: "Worker", v: board.worker ? WORKER_TEXT[board.worker.status] ?? board.worker.status : "sin datos", ok: !board.worker || ["OK", "NOT_EXPECTED"].includes(board.worker.status), sub: board.worker?.lastBeatAt ? `último latido ${time(board.worker.lastBeatAt)}` : "—" },
              { k: "Piloto automático", v: board.autopilot ? (board.autopilot.enabled ? "activo" : "en pausa") : "sin ciclos", ok: board.autopilot?.enabled ?? false, sub: board.autopilot?.lastCycleAt ? `último ciclo ${time(board.autopilot.lastCycleAt)} · ${board.autopilot.cyclesToday} hoy` : "—" },
              { k: "CEO delegado", v: board.autopilot?.delegated ? "decide por ti" : "decides tú", ok: true, sub: `${board.autopilot?.decisionsToday ?? 0} decisión(es) hoy` },
              { k: "Top 5 de hoy", v: board.top5 ? `${board.top5.picks} de 5` : "sin calcular", ok: Boolean(board.top5), sub: board.top5 ? `informe del ${board.top5.date} · nunca se rellena` : "primer ciclo desde las 06:00" },
            ].map((x) => (
              <div key={x.k} className="rounded-xl border border-line bg-surface-2 p-3">
                <dt className="text-ink-2">{x.k}</dt>
                <dd className="mt-1 flex items-center gap-1.5 text-sm font-semibold"><span aria-hidden className={`size-2 rounded-full ${x.ok ? "bg-good" : "bg-warning"}`} />{x.v}</dd>
                <dd className="mt-0.5 text-[11px] text-ink-2 tabular">{x.sub}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[11px] text-ink-2">Modo {board.mode}{board.mode === "SANDBOX" ? ": datos de demostración grabados, ningún dato inventado" : ""} · {board.policyVersion}</p>
        </div>
      </section>
    </div>
  );
}
