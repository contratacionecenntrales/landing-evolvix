import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { CircleDot, Hand, Hourglass, Sparkles, Target, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AutoRefresh } from "@/components/auto-refresh";
import { BrainViz } from "@/components/brain-viz";
import { CountUp } from "@/components/live-motion";
import { getBrain } from "@/lib/brain";
import { getDirector } from "@/lib/director";
import { currentMarket } from "@/lib/market";
import { MarketScope } from "@/components/market-scope";
import { thinkNowAction } from "./actions";

export const dynamic = "force-dynamic";

const STAGE: Record<string, { label: string; cls: string }> = {
  PERCIBE: { label: "Percibe", cls: "border-series-3/50 text-ink" },
  DIAGNOSTICA: { label: "Diagnostica", cls: "border-warning/60 text-ink" },
  RECUERDA: { label: "Recuerda", cls: "border-line-strong text-ink-2" },
  DECIDE: { label: "Decide", cls: "border-accent/60 text-accent-strong" },
  ORDENA: { label: "Ordena", cls: "border-accent bg-accent/10 text-accent-strong" },
  PERSONA: { label: "Persona", cls: "border-series-2/60 text-ink" },
};
const when = (iso: string) => new Date(iso).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" });
const dec = (x: number) => x.toFixed(1).replace(".", ",");
const pct = (x: number) => `${Math.round(x * 100)} %`;

/** Progress over the last recorded cycles: one line, oldest to newest, in the series-1 ink. */
function Sparkline({ points }: { points: Array<{ at: string; progress: number }> }) {
  if (points.length < 2) return <p className="text-sm text-ink-2">La curva aparece con el segundo ciclo registrado.</p>;
  const w = 560, h = 120, pad = 6;
  const min = Math.max(0, Math.min(...points.map((p) => p.progress)) - 5);
  const max = Math.min(100, Math.max(...points.map((p) => p.progress)) + 5);
  const x = (i: number) => pad + (i / (points.length - 1)) * (w - pad * 2);
  const y = (v: number) => h - pad - ((v - min) / Math.max(1, max - min)) * (h - pad * 2);
  const d = points.map((p, i) => `${i ? "L" : "M"} ${x(i).toFixed(1)} ${y(p.progress).toFixed(1)}`).join(" ");
  const last = points[points.length - 1]!;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label={`Progreso de ${points[0]!.progress.toFixed(1)} a ${last.progress.toFixed(1)} en ${points.length} ciclos`} data-testid="brain-curve">
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={pad} x2={w - pad} y1={pad + f * (h - pad * 2)} y2={pad + f * (h - pad * 2)} stroke="var(--grid)" strokeWidth="1" />)}
      <path d={`${d} L ${x(points.length - 1)} ${h - pad} L ${x(0)} ${h - pad} Z`} fill="var(--series-1)" fillOpacity="0.08" />
      <path d={d} fill="none" stroke="var(--series-1)" strokeWidth="2" strokeLinejoin="round" className="draw" style={{ ["--len" as string]: 1400 }} />
      {points.map((p, i) => (
        <circle key={p.at} cx={x(i)} cy={y(p.progress)} r={i === points.length - 1 ? 4.5 : 3} fill="var(--series-1)" stroke="var(--surface)" strokeWidth="2">
          <title>{`${when(p.at)} · ${dec(p.progress)}/100`}</title>
        </circle>
      ))}
      <text x={x(points.length - 1) - 8} y={y(last.progress) - 10} textAnchor="end" fontSize="12" fontWeight="700" fill="var(--text)">{dec(last.progress)}</text>
    </svg>
  );
}

export default async function BrainPage() {
  const market = await currentMarket();
  const mk = market.space.key;
  // a country thinks with its own Director plan: plan it once if this market has none yet
  if (!market.global && !(await getDirector().latest(mk))) await getDirector().run("web:cerebro", undefined, undefined, mk).catch(() => null);
  const o = await getBrain().overview(48, mk);
  const t = o.thought;
  const ordered = t.orders.filter((x) => x.status === "ORDENADA");
  const waiting = t.orders.filter((x) => x.status === "ESPERA");
  const human = t.orders.filter((x) => x.status === "PERSONA");
  const curve = [...o.history].reverse().map((h) => ({ at: h.at, progress: h.progress }));
  const columns = [
    { title: "Ordenadas este ciclo", hint: "El piloto las ejecuta en el próximo ciclo (o ahora, con «Pensar y actuar»).", Icon: Zap, items: ordered, testid: "brain-ordered" },
    { title: "En espera", hint: "Útiles, pero el cerebro espera su momento (topes, plazos, gasto).", Icon: Hourglass, items: waiting, testid: "brain-waiting" },
    { title: "Necesita una persona", hint: "Lo que ninguna API hace: pagar, firmar, aportar un dato con licencia.", Icon: Hand, items: human, testid: "brain-human" },
  ];

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6" data-testid="brain">
      <AutoRefresh active everyMs={20_000} />
      <PageHeader
        eyebrow="El Cerebro · piensa y manda 24/7"
        title="Una sola meta: que el proyecto sea rentable"
        summary={market.global ? "Mide la empresa frente a su objetivo, encuentra el cuello de botella y ordena al piloto lo que toca."
          : `Piensa con el plan del Director para ${market.space.name}: sus resultados clave, su cuello de botella y lo que ordenaría.`}
        meta={<MarketScope market={market} />}
        info={<>Cada 30 minutos mide la empresa frente a su objetivo, encuentra el cuello de botella, recuerda qué órdenes funcionaron, decide y
          ordena al piloto automático lo que hay que hacer. Reglas fijas y aprendizaje medido ({o.policy.version}); nunca paga ni publica.
          {market.global ? null : <> En {market.space.name} lee el plan del Director de ese país y solo cuenta sus productos; un solo piloto trabaja
          para toda la empresa, así que ejecuta las órdenes del plan global (las misiones, el gasto, la memoria y la curva son de la empresa).</>}</>}
        actions={<form action={thinkNowAction}>
          <Button type="submit" data-testid="brain-think"><Sparkles className="size-4" /> Pensar y actuar ahora</Button>
        </form>}
      />

      <section className="panel relative overflow-hidden rounded-[10px] p-5">
        <div className="aurora -left-20 -top-24 size-72" style={{ background: "var(--accent)" }} />
        <div className="aurora -right-16 bottom-0 size-64" style={{ background: "var(--series-3)", animationDelay: "-6s" }} />
        <div className="relative grid gap-6 lg:grid-cols-[300px_1fr]">
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-2">Objetivo</p>
              <p className="mt-1 text-sm text-ink">{t.objective}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-2">Progreso hacia el objetivo</p>
              <p className="mt-1 text-5xl font-extrabold tabular-nums text-ink" data-testid="brain-progress">
                <CountUp value={t.progress} decimals={1} /><span className="text-xl font-semibold text-ink-2"> /100</span>
              </p>
              <p className="mt-1 text-sm text-ink-2">
                {t.delta === null ? "Primer ciclo: aún sin comparación." : `${t.delta >= 0 ? "▲" : "▼"} ${Math.abs(t.delta).toFixed(1).replace(".", ",")} desde el último ciclo registrado`}
                {" · "}{o.mode}
              </p>
            </div>
            {t.constraint && (
              <div className="rounded-xl border border-warning/60 bg-warning/10 p-3" data-testid="brain-constraint">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink"><Target className="size-3.5" /> Cuello de botella</p>
                <p className="mt-1 font-semibold text-ink">{t.constraint.label} · {pct(t.constraint.progress)}</p>
                <p className="mt-0.5 text-sm text-ink-2">{t.constraint.why}</p>
                <p className="mt-1 text-xs text-ink-2">Responsable: {t.constraint.department}</p>
              </div>
            )}
          </div>
          <BrainViz
            progress={t.progress}
            krs={t.krs.map((k) => ({ key: k.key, label: k.label, progress: k.progress, value: k.value }))}
            orders={t.orders.map((x) => ({ kr: x.kr, status: x.status, title: x.title, department: x.department }))}
            constraint={t.constraint?.key ?? null}
            paused={ordered.length === 0}
          />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Lo que piensa ahora</CardTitle>
            <CardDescription>Percibe, diagnostica, recuerda, decide y ordena: el razonamiento de este ciclo, paso a paso.</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-col gap-2" data-testid="brain-thoughts">
              {t.thoughts.map((th, i) => (
                <li key={`${th.stage}-${i}`} className="rise flex items-start gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2" style={{ animationDelay: `${i * 90}ms` }}>
                  <Badge className={`mt-0.5 w-24 shrink-0 justify-center ${STAGE[th.stage]?.cls ?? ""}`}>{STAGE[th.stage]?.label ?? th.stage}</Badge>
                  <span className="text-sm text-ink">{th.text}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Resultados clave</CardTitle>
            <CardDescription>Lo que mide para saber si el proyecto va a ser rentable. Peso × lo que falta = dónde empuja.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3" data-testid="brain-krs">
              {t.krs.map((k, i) => (
                <li key={k.key}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium text-ink">{k.label} <span className="text-xs text-ink-2">· peso {k.weight}</span></span>
                    <span className="tabular-nums text-ink">{k.value} <span className="text-xs text-ink-2">/ {k.target}</span></span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-3">
                    <div
                      className="bar-grow h-full rounded-full"
                      style={{ width: `${Math.max(2, k.progress * 100)}%`, background: t.constraint?.key === k.key ? "var(--warning)" : k.progress >= 1 ? "var(--good)" : "var(--accent)", animationDelay: `${i * 70}ms` }}
                    />
                  </div>
                  <p className="mt-0.5 text-xs text-ink-2">{k.why}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <section className="grid gap-4 lg:grid-cols-3">
        {columns.map(({ title, hint, Icon, items, testid }) => (
          <Card key={title} data-testid={testid}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Icon className="size-4 text-accent-strong" /> {title} <span className="text-ink-2">({items.length})</span></CardTitle>
              <CardDescription>{hint}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {items.length === 0 && <p className="text-sm text-ink-2">Nada en esta columna.</p>}
              {items.map((x, i) => (
                <div key={x.key} className="rise rounded-lg border border-line bg-surface-2 p-3" style={{ animationDelay: `${i * 80}ms` }} data-testid="brain-order">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">{x.title}</p>
                    <span className="shrink-0 rounded-md bg-surface-3 px-1.5 py-0.5 text-xs tabular-nums text-ink">{x.priority.toFixed(0)}</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-2">{x.why}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-2">
                    <CircleDot className="size-3" /> {x.department} · {x.agent}
                  </p>
                  {x.hold && <p className="mt-1 text-xs text-ink">⏸ {x.hold}</p>}
                  {x.target && "productId" in x.target && (
                    <Link href={`/evaluaciones/${x.target.evaluationId}`} className="mt-1 inline-block text-xs text-accent-strong underline-offset-2 hover:underline">{x.target.name}</Link>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader>
            <CardTitle>Lo que ha aprendido</CardTitle>
            <CardDescription>
              Para cada tipo de orden: cuántas veces la dio y cuántas mejoró después el resultado clave que buscaba. La tasa empieza en 50 % y
              se mueve con la evidencia; ordena primero lo que funciona.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3" data-testid="brain-learning">
              {t.learning.map((s) => (
                <li key={s.kind}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="text-ink">{s.label}</span>
                    <span className="tabular-nums text-ink">{pct(s.rate)} <span className="text-xs text-ink-2">· {s.improved}/{s.tried}</span></span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-3">
                    <div className="bar-grow h-full rounded-full" style={{ width: `${Math.max(2, s.rate * 100)}%`, background: "var(--series-3)" }} />
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Memoria · progreso por ciclo</CardTitle>
            <CardDescription>{o.history.length} ciclos registrados (los últimos 48). Cada punto es un ciclo del piloto mandado por el cerebro.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Sparkline points={curve} />
            <ul className="flex flex-col divide-y divide-line text-sm" data-testid="brain-history">
              {o.history.slice(0, 6).map((h) => {
                const ran = h.orders.filter((x) => x.ran);
                return (
                  <li key={h.id} className="py-2" data-cycle={h.id}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-ink">{when(h.at)}</span>
                      <span className="tabular-nums text-ink">{dec(h.progress)}/100</span>
                    </div>
                    <p className="text-xs text-ink-2">
                      {ran.length ? `Ejecutó: ${ran.map((x) => x.title).join(" · ")}` : "Sin órdenes ejecutadas en ese ciclo."}
                    </p>
                  </li>
                );
              })}
              {o.history.length === 0 && <li className="py-2 text-ink-2">Aún no hay ciclos registrados: pulsa «Pensar y actuar ahora» o espera al piloto.</li>}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
