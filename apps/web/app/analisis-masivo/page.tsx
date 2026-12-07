import { AutoRefresh } from "@/components/auto-refresh";
import Link from "next/link";
import { ArrowDown, ArrowUp, Repeat, ShieldAlert, Star, Upload } from "lucide-react";
import { OPS_POLICY } from "@evolvix/ops";
import { PORTFOLIO_POLICY, type MetricId, type PortfolioEntry, type PortfolioResult } from "@evolvix/gatekeeper";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { VerdictBadge } from "@/components/verdict-badge";
import { dateTime, int, money, pct } from "@/lib/format";
import { portfolioPage, watchPanel } from "@/lib/portfolio";
import { ALERT_KIND_LABEL, cronLabel, RUN_STATUS_LABEL } from "@/lib/ops-labels";
import { SeverityIcon } from "@/components/severity";
import { WatchNowForm } from "../operaciones/forms";
import { cn } from "@/lib/utils";
import { newRoundAction, promoteAction } from "./actions";
import { Launcher } from "./launcher";

export const dynamic = "force-dynamic";

const METRIC_SHORT: Record<MetricId, string> = {
  M01_DEMAND: "Demanda", M02_COMPETITION: "Competencia", M03_UNIT_ECONOMICS: "Economía", M04_SEASONALITY: "Estacional.",
  M05_VIRALITY: "Viral", M06_LOGISTICS: "Logística", M07_LEGAL_COMPLIANCE: "Legal", M08_DIFFERENTIATION: "Diferenc.",
  M09_ACQUISITION_COST: "Adquisición", M10_PRICE_ELASTICITY: "Elasticidad", M11_CROSS_MARKET: "Cross-market", M12_LEAD_TIME: "Lead time",
};
const SOURCE: Record<string, string> = { CSV: "Archivo", PIPELINE: "Pipeline", ROUND: "Nueva ronda" };
const STATUS: Record<string, string> = { QUEUED: "en cola", RUNNING: "analizando", SUCCEEDED: "terminado", FAILED: "fallido" };

export default async function BulkAnalysisPage({ searchParams }: { searchParams: Promise<{ run?: string; c?: string }> }) {
  const sp = await searchParams;
  const [{ runs, view }, watch] = await Promise.all([portfolioPage(sp.run), watchPanel()]);
  const r = view?.result ?? null;
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wide text-ink-2">War Room · Análisis masivo</span>
        <h1 className="text-xl font-semibold">Análisis masivo por rondas</h1>
        <p className="max-w-3xl text-sm text-ink-2">
          Cientos de candidatos pasan por el 12-Point Gatekeeper real, 7 escenarios adversos y sus puntos de ruptura (cuánto puede bajar el
          precio o subir la fábrica antes de un knockout). Un embudo de 4 rondas deja a los finalistas y un ranking único. Solo informa:
          no crea evaluaciones ni mueve el pipeline hasta que pases un finalista a validación. Política {PORTFOLIO_POLICY.version}.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Upload aria-hidden className="size-4" /> Lanzar un análisis</CardTitle>
          <CardDescription>
            Escenarios: {PORTFOLIO_POLICY.scenarios.map((s) => s.label).join(" · ")}. Rondas: sin knockouts → puntuación ≥ {PORTFOLIO_POLICY.rounds.minBaseScore} →
            aguanta ≥ {pct(PORTFOLIO_POLICY.rounds.minRobustness, 0)} de los escenarios → colchón de precio ≥ {pct(PORTFOLIO_POLICY.rounds.minPriceDropCushion, 0)} y
            de fábrica ≥ {pct(PORTFOLIO_POLICY.rounds.minCostIncreaseCushion, 0)}.
          </CardDescription>
        </CardHeader>
        <CardContent><Launcher sandbox={process.env.EVOLVIX_MODE !== "LIVE"} /></CardContent>
      </Card>

      <WatchCard w={watch} />

      {runs.length > 0 && (
        <nav className="flex flex-wrap gap-2" aria-label="Análisis">
          {runs.map((x) => (
            <Link key={x.id} href={`/analisis-masivo?run=${x.id}`} data-testid="batch-run"
              className={cn("rounded-full border border-line px-3 py-1 text-xs hover:bg-surface-2", view?.id === x.id && "border-ink bg-surface-2 font-medium")}>
              {x.name} <span className="text-ink-2">· {SOURCE[x.source] ?? x.source} · {x.status === "SUCCEEDED" ? `${x.finalists}/${x.valid} finalistas` : STATUS[x.status] ?? x.status}</span>
            </Link>
          ))}
        </nav>
      )}

      {view && (
        <section className="flex flex-col gap-6" data-testid="batch-result" data-status={view.status}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-ink-2">
              <span className="font-medium text-ink">{view.name}</span> · {SOURCE[view.source] ?? view.source}{view.fileName ? ` (${view.fileName})` : ""} · {view.mode} ·
              {" "}{dateTime(view.createdAt)} · {STATUS[view.status] ?? view.status}
              {view.previous && <> · ronda siguiente de <Link className="underline" href={`/analisis-masivo?run=${view.previous.id}`}>{view.previous.name}</Link></>}
            </div>
            {view.status === "SUCCEEDED" && (
              <form action={newRoundAction.bind(null, view.id)}>
                <Button variant="outline" size="sm" type="submit" data-testid="batch-new-round"><Repeat aria-hidden className="size-4" /> Nueva ronda</Button>
              </form>
            )}
          </div>
          {view.error && <p role="alert" className="text-sm text-critical">{view.error}</p>}
          {(view.status === "QUEUED" || view.status === "RUNNING") && (
            <Card><CardContent className="p-6 text-sm text-ink-2"><AutoRefresh active />El worker está analizando los {int(view.submitted)} candidatos. La página se actualiza sola al terminar.</CardContent></Card>
          )}
          {r && <Result r={r} runId={view.id} focus={sp.c} />}
          {view.delta && <RoundDelta delta={view.delta} />}
          {view.parseErrors.length > 0 && <ParseErrors errors={view.parseErrors} />}
        </section>
      )}
      {!view && <Card><CardContent className="p-6 text-sm text-ink-2">Aún no hay análisis: sube un CSV, lanza el lote SANDBOX o analiza todo el pipeline.</CardContent></Card>}
    </div>
  );
}

function WatchCard({ w }: { w: Awaited<ReturnType<typeof watchPanel>> }) {
  const s = w.last?.stats;
  return (
    <Card data-testid="watch-card">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2"><ShieldAlert aria-hidden className="size-4" /> Vigilancia semanal bajo estrés</CardTitle>
            <CardDescription>
              {cronLabel(w.cron, w.tz)}, todo el pipeline vuelve a pasar por el análisis masivo y se compara con la ronda anterior. Avisa si un
              finalista cae, si el colchón de precio baja {Math.round(OPS_POLICY.portfolioWatch.priceCushionDropPts * 100)} puntos o más (o el de fábrica
              {" "}{Math.round(OPS_POLICY.portfolioWatch.costCushionDropPts * 100)}), si rompe un escenario que aguantaba o si queda a menos
              de un {pct(PORTFOLIO_POLICY.rounds.minPriceDropCushion, 0)} de romper margen o ROI. No mueve ningún producto.
            </CardDescription>
          </div>
          <WatchNowForm variant="default" />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <div className="text-ink-2" data-testid="watch-last">
          {w.last
            ? <>Última vigilancia: {dateTime(w.last.startedAt)} ({w.last.trigger === "schedule" ? "programada" : w.last.trigger}) · {RUN_STATUS_LABEL[w.last.status] ?? w.last.status}
              {s?.products !== undefined && <> · {s.products} productos · finalistas {s.previousFinalists ?? "—"} → {s.finalists ?? 0}</>}
              {s?.portfolioRunId && <> · <Link className="underline" href={`/analisis-masivo?run=${s.portfolioRunId}`}>ver la ronda</Link></>}
              {w.last.error && <span className="text-critical"> · {w.last.error}</span>}</>
            : "Aún no se ha ejecutado: arranca `pnpm worker` para la ejecución programada o vigila ahora."}
        </div>
        {w.alerts.length > 0 ? (
          <ul className="flex flex-col divide-y divide-line" data-testid="watch-alerts">
            {w.alerts.map((a) => {
              const runId = (a.data as { portfolioRunId?: string } | null)?.portfolioRunId;
              return (
                <li key={a.id} data-testid="watch-alert" data-kind={a.kind} className="flex items-start gap-2 py-2">
                  <SeverityIcon severity={a.severity} />
                  <div className="min-w-0">
                    <div className="font-medium">{runId ? <Link className="hover:underline" href={`/analisis-masivo?run=${runId}&c=${encodeURIComponent(a.productId)}`}>{a.title}</Link> : a.title}</div>
                    <div className="text-xs text-ink-2">{ALERT_KIND_LABEL[a.kind] ?? a.kind} · {a.stateful ? "se cierra sola si se recupera" : "evento"} · {dateTime(a.lastSeenAt)}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : w.last ? <p className="text-ink-2" data-testid="watch-clear">Sin alertas de cartera activas.</p> : null}
        {w.alerts.length > 0 && <Link className="text-xs underline" href="/alertas">Gestionar en Alertas</Link>}
      </CardContent>
    </Card>
  );
}

function Result({ r, runId, focus }: { r: PortfolioResult; runId: string; focus?: string }) {
  const best = r.entries.find((e) => e.finalist) ?? null;
  const detail = r.entries.find((e) => e.candidateId === focus) ?? best ?? r.entries[0] ?? null;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="batch-kpis">
        <Kpi label="Candidatos" value={int(r.stats.submitted)} hint={`${int(r.stats.valid)} válidos · ${r.invalid.length} con datos inválidos`} />
        <Kpi label="Finalistas" value={int(r.stats.finalists)} hint={`${r.stats.valid ? pct(r.stats.finalists / r.stats.valid, 0) : "—"} del lote`} testid="batch-finalists" />
        <Kpi label="Veredictos" value={`${r.stats.verdicts.PASS} · ${r.stats.verdicts.REVIEW} · ${r.stats.verdicts.REJECT}`} hint="PASS · REVIEW · REJECT" />
        <Kpi label="Robustez mediana" value={r.stats.medianRobustness === null ? "—" : pct(r.stats.medianRobustness, 0)} hint="escenarios que aguantan los que superan la ronda 1" />
        <Kpi label="El mejor" value={best ? `${(best.portfolioScore * 100).toFixed(1).replace(".", ",")}` : "—"} hint={best?.name ?? "ningún finalista"} />
      </div>

      <Card data-testid="batch-funnel">
        <CardHeader><CardTitle>Embudo de rondas</CardTitle><CardDescription>Quien no supera una ronda se queda ahí, con el motivo, y sigue en el ranking para que veas lo cerca que estuvo.</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-2">
          {r.funnel.map((f) => (
            <div key={f.round} className="grid grid-cols-[minmax(0,18rem)_1fr_auto] items-center gap-3 text-sm" data-testid="funnel-round" data-round={f.round} data-passed={f.passed}>
              <span>{f.label}</span>
              <div className="h-3 rounded bg-surface-2" aria-hidden>
                <div className="h-3 rounded bg-series-1" style={{ width: `${r.stats.valid ? (f.passed / r.stats.valid) * 100 : 0}%` }} />
              </div>
              <span className="tabular-nums text-ink-2">{f.entered} → <span className="font-medium text-ink">{f.passed}</span></span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card data-testid="batch-ranking">
        <CardHeader>
          <CardTitle>Ranking</CardTitle>
          <CardDescription>
            Puntuación de cartera = {pct(PORTFOLIO_POLICY.ranking.weights.score, 0)} Gatekeeper + {pct(PORTFOLIO_POLICY.ranking.weights.robustness, 0)} robustez +
            {" "}{pct(PORTFOLIO_POLICY.ranking.weights.priceCushion, 0)} colchón de precio + {pct(PORTFOLIO_POLICY.ranking.weights.crossMarket, 0)} cross-market. Finalistas primero.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <thead><tr>
              <Th>#</Th><Th>Candidato</Th><Th>Gatekeeper</Th><Th className="text-right">Margen</Th><Th className="text-right">Robustez</Th>
              <Th className="text-right">Precio puede bajar</Th><Th className="text-right">Fábrica puede subir</Th><Th className="text-right">Precio mínimo</Th>
              <Th className="text-right">Cartera</Th><Th>Ronda</Th><Th />
            </tr></thead>
            <tbody>
              {r.entries.slice(0, 100).map((e) => (
                <tr key={`${e.index}-${e.candidateId}`} data-testid="ranking-row" data-finalist={e.finalist} data-candidate={e.candidateId} className={cn(e.candidateId === detail?.candidateId && "bg-surface-2")}>
                  <Td className="tabular-nums">{e.rank}</Td>
                  <Td>
                    <Link href={`/analisis-masivo?run=${runId}&c=${encodeURIComponent(e.candidateId)}#detalle`} className="font-medium hover:underline">
                      {e.finalist && <Star aria-label="finalista" className="mr-1 inline size-3.5 fill-current text-warning" />}{e.name}
                    </Link>
                    <div className="text-xs text-ink-2">{e.category} · {e.base.markets} marketplace(s){e.duplicateOf ? ` · duplicado de ${e.duplicateOf}` : ""}</div>
                  </Td>
                  <Td><div className="flex items-center gap-2"><VerdictBadge verdict={e.base.verdict} /><span className="tabular-nums">{e.base.totalScore.toFixed(1).replace(".", ",")}</span></div></Td>
                  <Td className="text-right tabular-nums">{pct(e.base.netMargin)}</Td>
                  <Td className="text-right tabular-nums">{pct(e.robustness, 0)}</Td>
                  <Td className="text-right tabular-nums">{e.breakingPoints.maxPriceDrop > 0 ? `−${pct(e.breakingPoints.maxPriceDrop)}${e.breakingPoints.maxPriceDropCapped ? "+" : ""}` : "—"}</Td>
                  <Td className="text-right tabular-nums">{e.breakingPoints.maxCostIncrease > 0 ? `+${pct(e.breakingPoints.maxCostIncrease)}${e.breakingPoints.maxCostIncreaseCapped ? "+" : ""}` : "—"}</Td>
                  <Td className="text-right tabular-nums">{e.breakingPoints.minViablePrice !== null ? money(e.breakingPoints.minViablePrice, e.currency) : "—"}</Td>
                  <Td className="text-right tabular-nums font-medium">{(e.portfolioScore * 100).toFixed(1).replace(".", ",")}</Td>
                  <Td className="max-w-64 text-xs">{e.finalist ? <Badge>Finalista</Badge> : <span className="text-ink-2" title={e.rounds.find((x) => !x.passed)?.reason}>Fuera en R{e.survivedRounds + 1}: {e.rounds.find((x) => !x.passed)?.reason}</span>}</Td>
                  <Td>
                    {e.finalist && (
                      <form action={promoteAction.bind(null, runId, e.candidateId)}>
                        <Button size="sm" variant="outline" type="submit" data-testid="promote">A validación</Button>
                      </form>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {r.entries.length > 100 && <p className="mt-2 text-xs text-ink-2">Se muestran los 100 primeros de {r.entries.length}.</p>}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card data-testid="batch-scenarios">
          <CardHeader><CardTitle>Lo que más rompe</CardTitle><CardDescription>Candidatos que pierden el margen o el ROI mínimos en cada escenario.</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {r.stats.scenarioBreaks.map((s) => (
              <div key={s.id} className="grid grid-cols-[minmax(0,16rem)_1fr_auto] items-center gap-3 text-sm" data-testid="scenario-break" data-scenario={s.id} data-count={s.count}>
                <span>{s.label}</span>
                <div className="h-2.5 rounded bg-surface-2" aria-hidden><div className="h-2.5 rounded bg-critical" style={{ width: `${r.stats.valid ? (s.count / r.stats.valid) * 100 : 0}%` }} /></div>
                <span className="tabular-nums text-ink-2">{s.count}</span>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card data-testid="batch-knockouts">
          <CardHeader><CardTitle>Knockouts y métricas débiles</CardTitle><CardDescription>Por qué cae el lote, y qué métrica resta más puntos a cada candidato.</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            <div className="flex flex-wrap gap-2">
              {r.stats.knockouts.length ? r.stats.knockouts.map((k) => <Badge key={k.code}>{k.code} · {k.count}</Badge>) : <span className="text-ink-2">Sin knockouts.</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              {r.stats.metrics.filter((m) => m.weakestCount > 0).sort((a, b) => b.weakestCount - a.weakestCount).map((m) => (
                <Badge key={m.id}>{METRIC_SHORT[m.id]}: la más débil en {m.weakestCount}</Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Heatmap entries={r.entries.slice(0, 30)} />
      {detail && <Detail e={detail} />}
    </>
  );
}

function Kpi({ label, value, hint, testid }: { label: string; value: string; hint: string; testid?: string }) {
  return (
    <Card data-testid={testid}>
      <CardContent className="flex flex-col gap-1 p-4">
        <span className="text-xs text-ink-2">{label}</span>
        <span className="text-lg font-semibold tabular-nums">{value}</span>
        <span className="truncate text-xs text-ink-2" title={hint}>{hint}</span>
      </CardContent>
    </Card>
  );
}

/** Candidates × 12 metrics: sub-score in [0, 1] as the cell's opacity (and the value, never colour alone). */
function Heatmap({ entries }: { entries: PortfolioEntry[] }) {
  const ids = Object.keys(METRIC_SHORT) as MetricId[];
  return (
    <Card data-testid="batch-heatmap">
      <CardHeader><CardTitle>Mapa de las 12 métricas</CardTitle><CardDescription>Sub-puntuación de cada métrica (0-100) para los 30 primeros del ranking.</CardDescription></CardHeader>
      <CardContent>
        <Table>
          <thead><tr><Th>Candidato</Th>{ids.map((id) => <Th key={id} className="text-center">{METRIC_SHORT[id]}</Th>)}</tr></thead>
          <tbody>
            {entries.map((e) => (
              <tr key={`${e.index}-${e.candidateId}`}>
                <Td className="max-w-56 truncate text-xs" title={e.name}>{e.rank}. {e.name}</Td>
                {ids.map((id) => {
                  const v = e.metricScores[id];
                  return (
                    <Td key={id} className={cn("text-center text-xs tabular-nums", id === e.weakestMetric && "font-semibold underline")}
                      style={{ background: `color-mix(in srgb, var(--series-1) ${Math.round(v * 70)}%, transparent)` }}>
                      {Math.round(v * 100)}
                    </Td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="mt-2 text-xs text-ink-2">Subrayada: la métrica que más puntos resta a ese candidato.</p>
      </CardContent>
    </Card>
  );
}

function Detail({ e }: { e: PortfolioEntry }) {
  return (
    <Card id="detalle" data-testid="batch-detail">
      <CardHeader>
        <CardTitle>{e.rank}. {e.name}</CardTitle>
        <CardDescription>
          {e.primaryMarketplace} · precio {money(e.base.sellingPrice, e.currency)} · landed {money(e.base.landedCost, e.currency)} · beneficio {money(e.base.netProfit, e.currency)}/ud ·
          ACOS de equilibrio {pct(e.base.breakEvenAcos)} · {e.base.viableMarkets}/{e.base.markets} marketplaces viables · hash {e.inputHash.slice(0, 12)}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-2 text-sm">
          <h3 className="font-medium">Rondas</h3>
          {e.rounds.map((x) => (
            <div key={x.id} className="flex gap-2"><span aria-hidden>{x.passed ? "✓" : "✕"}</span><span className={cn(!x.passed && "text-critical")}>{x.reason}</span></div>
          ))}
          <h3 className="mt-2 font-medium">Puntos de ruptura (marketplace principal)</h3>
          <p className="text-ink-2">
            {e.breakingPoints.maxPriceDrop > 0
              ? `El precio puede bajar un ${pct(e.breakingPoints.maxPriceDrop)} (hasta ${e.breakingPoints.minViablePrice !== null ? money(e.breakingPoints.minViablePrice, e.currency) : "—"}) y la fábrica subir un ${pct(e.breakingPoints.maxCostIncrease)} antes de un knockout.`
              : e.breakingPoints.priceRiseNeeded !== null
                ? `Hoy no supera el margen ni el ROI mínimos: necesitaría subir el precio un ${pct(e.breakingPoints.priceRiseNeeded)} (≥ ${money(e.breakingPoints.minViablePrice!, e.currency)}).`
                : "Ni triplicando el precio supera los mínimos: el problema es de coste o de tarifas."}
          </p>
        </div>
        <Table data-testid="detail-scenarios">
          <thead><tr><Th>Escenario</Th><Th className="text-right">Puntuación</Th><Th className="text-right">Margen</Th><Th className="text-right">ROI</Th><Th>Economía</Th></tr></thead>
          <tbody>
            <tr><Td className="font-medium">Base</Td><Td className="text-right tabular-nums">{e.base.totalScore.toFixed(1).replace(".", ",")}</Td><Td className="text-right tabular-nums">{pct(e.base.netMargin)}</Td><Td className="text-right tabular-nums">{pct(e.base.roi, 0)}</Td><Td>{e.base.knockouts.some((k) => /MARGIN|ROI/.test(k)) ? "✕" : "✓"}</Td></tr>
            {e.scenarios.map((s) => (
              <tr key={s.id}>
                <Td>{s.label}</Td><Td className="text-right tabular-nums">{s.totalScore.toFixed(1).replace(".", ",")}</Td>
                <Td className="text-right tabular-nums">{pct(s.netMargin)}</Td><Td className="text-right tabular-nums">{pct(s.roi, 0)}</Td>
                <Td className={cn(!s.passesEconomics && "text-critical")}>{s.passesEconomics ? "✓ aguanta" : "✕ rompe"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </CardContent>
    </Card>
  );
}

function RoundDelta({ delta }: { delta: NonNullable<Awaited<ReturnType<typeof portfolioPage>>["view"]>["delta"] & object }) {
  const moved = delta.moved.filter((m) => m.delta !== 0 || m.prevVerdict !== m.verdict || m.prevFinalist !== m.finalist).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return (
    <Card data-testid="batch-delta">
      <CardHeader><CardTitle>Frente a la ronda anterior</CardTitle><CardDescription>{moved.length} cambios · {delta.added.length} nuevos · {delta.removed.length} fuera del lote.</CardDescription></CardHeader>
      <CardContent>
        {moved.length === 0 ? <p className="text-sm text-ink-2">Mismo ranking que la ronda anterior: los datos no han cambiado.</p> : (
          <Table>
            <thead><tr><Th>Candidato</Th><Th className="text-right">Puesto</Th><Th>Veredicto</Th><Th className="text-right">Puntuación</Th></tr></thead>
            <tbody>
              {moved.slice(0, 20).map((m) => (
                <tr key={m.candidateId}>
                  <Td>{m.name}</Td>
                  <Td className="text-right tabular-nums">{m.prevRank} → {m.rank} {m.delta > 0 ? <ArrowUp aria-label="sube" className="inline size-3.5 text-good-text" /> : m.delta < 0 ? <ArrowDown aria-label="baja" className="inline size-3.5 text-critical" /> : null}</Td>
                  <Td>{m.prevVerdict === m.verdict ? m.verdict : `${m.prevVerdict} → ${m.verdict}`}</Td>
                  <Td className="text-right tabular-nums">{m.scoreDelta > 0 ? "+" : ""}{m.scoreDelta.toFixed(2).replace(".", ",")}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function ParseErrors({ errors }: { errors: Array<{ row: number; candidateId: string | null; message: string }> }) {
  return (
    <Card data-testid="batch-parse-errors">
      <CardHeader><CardTitle>Filas excluidas del archivo</CardTitle><CardDescription>{errors.length} fila(s) con datos inválidos: se excluyen con su motivo, nunca se inventa el dato.</CardDescription></CardHeader>
      <CardContent>
        <Table>
          <thead><tr><Th>Fila</Th><Th>Candidato</Th><Th>Motivo</Th></tr></thead>
          <tbody>{errors.slice(0, 50).map((e, i) => <tr key={i} data-testid="parse-error"><Td className="tabular-nums">{e.row}</Td><Td>{e.candidateId ?? "—"}</Td><Td className="text-xs">{e.message}</Td></tr>)}</tbody>
        </Table>
      </CardContent>
    </Card>
  );
}
