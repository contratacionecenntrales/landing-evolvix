import Link from "next/link";
import { AlertTriangle, BrainCircuit, GraduationCap } from "lucide-react";
import { MARKETPLACES, OUTCOME_LABEL, type MetricId, type MetricSignal, type OutcomeClass, type Verdict } from "@evolvix/gatekeeper";
import { StatTile } from "@/components/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { VerdictBadge } from "@/components/verdict-badge";
import { dateTime, int, MARKETPLACE_LABEL, pct } from "@/lib/format";
import { getLearning } from "@/lib/learning";
import { CalibrateButton, ConfirmReadingForm, DecisionForm, ImportLaunchesForm, ReadSalesButton, RecordLaunchForm, RevertButton, SandboxLaunchesButton, TrackLaunchForm, UntrackButton } from "./forms";
import { MARKETPLACE_PROFILES } from "@evolvix/gatekeeper";
import { OPS_POLICY, type InventoryPlan, type ReadingAdvertising } from "@evolvix/ops";

export const dynamic = "force-dynamic";

const METRIC: Record<MetricId, string> = {
  M01_DEMAND: "1 · Demanda", M02_COMPETITION: "2 · Competencia", M03_UNIT_ECONOMICS: "3 · Economía unitaria", M04_SEASONALITY: "4 · Estacionalidad",
  M05_VIRALITY: "5 · Potencial viral", M06_LOGISTICS: "6 · Logística", M07_LEGAL_COMPLIANCE: "7 · Legal y compliance", M08_DIFFERENTIATION: "8 · Diferenciación",
  M09_ACQUISITION_COST: "9 · Coste de adquisición", M10_PRICE_ELASTICITY: "10 · Elasticidad de precio", M11_CROSS_MARKET: "11 · Cross-market", M12_LEAD_TIME: "12 · Lead time",
};
const SIGNAL: Record<MetricSignal, { label: string; cls: string }> = {
  INFORMATIVE: { label: "Predice", cls: "border-good text-good-text" },
  NEUTRAL: { label: "Como el azar", cls: "text-ink-2" },
  INVERSE: { label: "Al revés", cls: "border-critical text-critical" },
  INSUFFICIENT: { label: "Sin datos", cls: "text-ink-2" },
};
const OUTCOME_CLS: Record<OutcomeClass, string> = { WINNER: "border-good text-good-text", MARGINAL: "border-warning", LOSER: "border-critical text-critical" };
const RUN_STATUS: Record<string, string> = { PROPOSED: "Pendiente de tu decisión", NO_PROPOSAL: "Sin propuesta", ACCEPTED: "Aceptada", REJECTED: "Rechazada", SUPERSEDED: "Sustituida por otra" };

const ADS_STATUS: Record<ReadingAdvertising["status"], string> = {
  READ: "Leída", PENDING: "Informe en preparación", NO_PROFILE: "Sin perfil de anunciante", UNCONFIGURED: "Publicidad sin conectar",
  NOT_AVAILABLE: "Aún sin un día completo", FAILED: "Lectura fallida",
};

/** F11·E2 · Sponsored Products of the launch: ACOS, TACoS and the days they cover. */
function AdsCell({ ads, currency }: { ads: ReadingAdvertising | null; currency: string }) {
  if (!ads) return <span className="text-ink-2">Manual (sin API de publicidad)</span>;
  if (ads.status !== "READ") return <span className={ads.status === "FAILED" ? "text-critical" : "text-ink-2"} title={ads.detail ?? undefined}>{ADS_STATUS[ads.status]}</span>;
  return (
    <div className="flex flex-col gap-0.5">
      <div className="tabular-nums">ACOS <strong>{ads.acos === null ? "—" : pct(ads.acos)}</strong> · TACoS <strong>{ads.tacos === null ? "—" : pct(ads.tacos)}</strong></div>
      <div className="text-ink-2 tabular-nums">Gasto {ads.spend === null ? "—" : `${ads.spend.toFixed(2).replace(".", ",")} ${currency}`}</div>
      <div className="text-ink-2">{ads.coversLaunch ? "todo el lanzamiento" : `últimos ${ads.days} días`} · Sponsored Products{ads.mode === "SANDBOX" ? " · SANDBOX" : ""}</div>
    </div>
  );
}

function changeLabel(path: string): string {
  if (path.startsWith("weights.")) return `Peso · ${METRIC[path.slice(8) as MetricId] ?? path}`;
  return ({ "unitEconomics.minNetMargin": "Knockout de margen neto", "unitEconomics.minRoi": "Knockout de ROI", "verdict.passMinScore": "Puntuación mínima para PASS" } as Record<string, string>)[path] ?? path;
}
function changeValue(path: string, v: number | string): string {
  if (typeof v === "string") return v;
  if (path === "unitEconomics.minNetMargin") return pct(v, 1);
  if (path === "unitEconomics.minRoi") return pct(v, 0);
  return String(v).replace(".", ",");
}
/** Knockouts and threshold first, then weights moved by the data, then the ones only rebalanced to 100. */
const rank = (c: { path: string; reason: string }) => (!c.path.startsWith("weights.") ? 0 : /reajustar/.test(c.reason) ? 2 : 1);
const signed = (x: number | null, f: (n: number) => string) => (x === null ? "—" : `${x > 0 ? "+" : ""}${f(x)}`);
const pp = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} pp`;
const auc = (x: number | null) => (x === null ? "—" : x.toFixed(2).replace(".", ","));

export default async function LearningPage() {
  const learning = getLearning();
  const o = await learning.overview();
  const products = await learning.db.product.findMany({
    where: { stage: { not: "ARCHIVED" }, evaluations: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" },
  });
  const tracks = await learning.salesOverview();
  const salesMarkets = MARKETPLACES.filter((m) => ["AMAZON", "TIKTOK"].includes(MARKETPLACE_PROFILES[m].channel)).map((m) => ({ id: m, label: MARKETPLACE_LABEL[m] ?? m }));
  const latest = o.latest;
  const r = latest?.result ?? null;
  const p = r?.proposal ?? null;
  const pending = latest?.status === "PROPOSED";
  const winRate = r && r.sample.mature ? r.sample.classes.WINNER / r.sample.mature : null;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold"><GraduationCap aria-hidden className="size-5" />Aprendizaje</h1>
          <p className="text-sm text-ink-2">Lo que predijo el Gatekeeper frente a lo que pasó de verdad en cada lanzamiento. El sistema propone; decides tú.</p>
        </div>
        <CalibrateButton />
      </header>

      <Card data-testid="policy-in-force">
        <CardContent className="flex flex-wrap items-center gap-4 p-5 text-sm">
          <BrainCircuit aria-hidden className="size-5 text-ink-2" />
          <div>
            <div className="font-semibold">Política en vigor: <code data-testid="active-version">{o.active.policy.version}</code></div>
            <div className="text-xs text-ink-2">
              {o.active.source === "CALIBRATED"
                ? `Calibrada con lanzamientos reales y aceptada por ti el ${dateTime(o.active.activatedAt!)}. Las evaluaciones nuevas la usan; las anteriores conservan la suya.`
                : "La del código. Una calibración aceptada la sustituye para las evaluaciones nuevas (formulario, análisis masivo, sincronización, agentes y Jarvis)."}
            </div>
            {o.active.stale && <div className="mt-1 flex items-center gap-1 text-xs text-critical"><AlertTriangle aria-hidden className="size-3.5" />{o.active.stale.reason}</div>}
          </div>
          {o.active.source === "CALIBRATED" && <div className="ml-auto"><RevertButton /></div>}
        </CardContent>
      </Card>


      <Card data-testid="launch-sales">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Ventas reales de los lanzamientos</CardTitle>
            <CardDescription>
              Cada lunes ({OPS_POLICY.schedule.launchSalesCron.split(" ").slice(0, 2).reverse().join(":").replace(/^(\d):/, "0$1:")} {OPS_POLICY.schedule.timezone}) se leen las ventas de cada lanzamiento que sigues: Amazon por la Sales API de SP-API, TikTok Shop por sus liquidaciones.
              El margen sale de las tarifas reales al precio que pagaron los compradores; el coste aterrizado, las devoluciones y el almacenaje siguen siendo los de la evaluación (previsión).
              En Amazon, con la Amazon Ads API conectada, el ACOS y el TACoS de Sponsored Products llegan precargados; en TikTok Shop, con TikTok API for Business, el de las campañas que llevan el id del producto en el nombre. Sin ellas, el TACoS lo pones tú.
              En los dos casos <strong>nada se registra hasta que confirmas</strong>.
            </CardDescription>
          </div>
          {tracks.some((t) => t.active) && <ReadSalesButton />}
        </CardHeader>
        <CardContent className="flex flex-col gap-5 text-sm">
          {tracks.length > 0 && (
            <div className="overflow-x-auto">
              <Table>
                <thead><tr><Th>Lanzamiento</Th><Th>Lectura</Th><Th className="text-right">Días</Th><Th className="text-right">Unidades</Th><Th className="text-right">Precio medio</Th><Th className="text-right">Margen real</Th><Th className="text-right">ROI</Th><Th>Publicidad</Th><Th>Stock</Th><Th>Estado</Th></tr></thead>
                <tbody>{tracks.map((t) => {
                  const rd = t.latest?.reading ?? null;
                  const status = !t.active ? "Sin seguimiento" : !rd ? "Sin leer" : t.latest!.confirmedAt ? "Registrado" : rd.status === "READY" ? "Falta tu TACoS" : rd.status === "INCOMPLETE" ? "Incompleta" : "Lectura fallida";
                  return (
                    <tr key={t.id} data-testid="tracking-row" data-status={rd ? (t.latest!.confirmedAt ? "CONFIRMED" : rd.status) : "NONE"} className="align-top">
                      <Td>
                        <div className="font-medium">{t.name}</div>
                        <div className="text-xs text-ink-2">{MARKETPLACE_LABEL[t.marketplace] ?? t.marketplace} · <code>{t.externalId}</code> · lanzado el {t.launchedAt.toISOString().slice(0, 10)}</div>
                        {t.confirmed && <div className="text-xs text-good-text">Último resultado registrado: lectura del {dateTime(t.confirmed.readAt)} (TACoS {t.confirmed.tacos === null ? "—" : pct(t.confirmed.tacos)})</div>}
                      </Td>
                      <Td className="text-xs">{t.latest ? <>{dateTime(t.latest.readAt)}<div className="text-ink-2">{rd?.source === "SP_API_SALES" ? "SP-API Sales" : rd?.source === "TIKTOK_SETTLEMENTS" ? "Liquidaciones TikTok" : "—"} · {rd?.mode}</div></> : "—"}</Td>
                      <Td className="text-right tabular-nums">{rd ? <>{rd.observedDays}{!rd.mature && <div className="text-xs text-ink-2">madura el {rd.maturesOn}</div>}</> : "—"}</Td>
                      <Td className="text-right tabular-nums">{rd?.units === null || !rd ? "—" : int(rd.units)}</Td>
                      <Td className="text-right tabular-nums">{rd?.avgSellingPrice ? `${rd.avgSellingPrice.toFixed(2).replace(".", ",")} ${rd.currency}` : "—"}</Td>
                      <Td className="text-right tabular-nums">{rd?.economics ? pct(rd.economics.netMargin) : "—"}</Td>
                      <Td className="text-right tabular-nums">{rd?.economics ? pct(rd.economics.roi, 0) : "—"}</Td>
                      <Td className="min-w-40 text-xs" data-testid="ads-figures" data-status={rd?.advertising?.status ?? "NONE"}><AdsCell ads={rd?.advertising ?? null} currency={rd?.currency ?? ""} /></Td>
                      <Td className="min-w-48 text-xs" data-testid="stock-cell" data-status={rd?.inventory?.status ?? "NONE"}><StockCell plan={rd?.inventory ?? null} /></Td>
                      <Td className="min-w-72">
                        <Badge className={status === "Falta tu TACoS" ? "border-warning" : status === "Lectura fallida" ? "border-critical text-critical" : ""}>{status}</Badge>
                        {rd && rd.problems.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs text-critical">{rd.problems.map((x) => <li key={x}>{x}</li>)}</ul>}
                        {rd && rd.notes.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs text-ink-2">{rd.notes.map((x) => <li key={x}>{x}</li>)}</ul>}
                        {rd && rd.provenance.length > 0 && (
                          <details className="mt-1 text-xs text-ink-2"><summary className="cursor-pointer">Procedencia de cada cifra</summary>
                            <ul className="list-disc pl-4">{rd.provenance.map((pv) => <li key={pv.field}>{pv.field}: {pv.source}{pv.estimated ? " · estimado" : " · real"}</li>)}</ul>
                          </details>
                        )}
                        {t.active && t.awaitingTacos && <div className="mt-2"><ConfirmReadingForm readingId={t.latest!.id} defaultTacos={rd?.suggestedTacos ?? t.confirmed?.tacos ?? null} defaultAcos={rd?.advertising?.acos ?? null} fromAds={rd?.suggestedTacos != null} /></div>}
                        {t.active && <div className="mt-2"><UntrackButton trackingId={t.id} /></div>}
                      </Td>
                    </tr>
                  );
                })}</tbody>
              </Table>
            </div>
          )}
          {products.length ? (
            <div className="flex flex-col gap-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-ink-2">Seguir un lanzamiento</div>
              <TrackLaunchForm products={products} marketplaces={salesMarkets} />
            </div>
          ) : <p className="text-xs text-ink-2">No hay productos evaluados en el pipeline.</p>}
        </CardContent>
      </Card>

      {!o.launches.length ? (
        <Card>
          <CardHeader><CardTitle>Aún no hay lanzamientos registrados</CardTitle>
            <CardDescription>Cuando un producto lleve al menos {o.calibrationPolicy.minObservedDays} días a la venta, registra aquí sus cifras reales. Con {o.calibrationPolicy.sample.minLaunches} lanzamientos maduros (al menos {o.calibrationPolicy.sample.minPerClass} ganadores y {o.calibrationPolicy.sample.minPerClass} perdedores) el sistema propone ajustes.</CardDescription></CardHeader>
          {o.mode === "SANDBOX" && <CardContent><SandboxLaunchesButton /></CardContent>}
        </Card>
      ) : r && (
        <section className="grid grid-cols-2 gap-4 md:grid-cols-4" data-testid="learning-kpis">
          <StatTile label="Lanzamientos maduros" value={`${r.sample.mature}/${r.sample.submitted}`} hint={`≥ ${o.calibrationPolicy.minObservedDays} días de ventas`} />
          <StatTile label="Ganadores" value={`${r.sample.classes.WINNER}`} hint={`${winRate === null ? "—" : pct(winRate, 0)} · ${r.sample.classes.MARGINAL} marginales · ${r.sample.classes.LOSER} perdedores`} />
          <StatTile label="Acierto de la puntuación" value={auc(r.scoreAuc)} hint="AUC ganadores frente a perdedores (0,5 = azar, 1 = perfecto)" />
          <StatTile label="Sesgo del margen previsto" value={signed(r.forecast.netMargin.bias, pp)} hint="real − previsto, de media" />
        </section>
      )}

      {latest && r && (
        <Card data-testid="proposal" data-status={latest.status}>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle>{p ? <>Propuesta: <code>{p.version}</code></> : "Última calibración"}</CardTitle>
              <CardDescription>{dateTime(latest.createdAt)} · sobre {latest.basePolicyVersion} · {r.proposalReason}</CardDescription>
            </div>
            <Badge className={pending ? "border-warning" : ""} data-testid="proposal-status">{RUN_STATUS[latest.status] ?? latest.status}</Badge>
          </CardHeader>
          {p && (
            <CardContent className="flex flex-col gap-5 text-sm">
              <Table>
                <thead><tr><Th>Qué cambia</Th><Th className="text-right">Ahora</Th><Th className="text-right">Propuesta</Th><Th>Por qué</Th></tr></thead>
                <tbody>{[...p.changes].sort((a, b) => rank(a) - rank(b)).map((c) => (
                  <tr key={c.path} data-testid="change"><Td className="font-medium">{changeLabel(c.path)}</Td><Td className="text-right tabular">{changeValue(c.path, c.from)}</Td>
                    <Td className="text-right tabular font-semibold">{changeValue(c.path, c.to)}</Td><Td className="text-xs text-ink-2">{c.reason}</Td></tr>
                ))}</tbody>
              </Table>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="flex flex-col gap-2" data-testid="backtest">
                  <h3 className="text-sm font-semibold">Con los mismos lanzamientos</h3>
                  <p className="text-xs text-ink-2">Comprobación dentro de la muestra (los lanzamientos que generaron la propuesta): indica la dirección, no garantiza el futuro.</p>
                  <Table>
                    <thead><tr><Th /><Th className="text-right">Ahora</Th><Th className="text-right">Propuesta</Th></tr></thead>
                    <tbody>
                      <tr><Td>Acierto de la puntuación (AUC)</Td><Td className="text-right tabular">{auc(p.backtest.base.scoreAuc)}</Td><Td className="text-right tabular">{auc(p.backtest.proposed.scoreAuc)}</Td></tr>
                      <tr><Td>Ganadores con PASS</Td><Td className="text-right tabular">{p.backtest.base.winnersCaught === null ? "—" : pct(p.backtest.base.winnersCaught, 0)}</Td><Td className="text-right tabular">{p.backtest.proposed.winnersCaught === null ? "—" : pct(p.backtest.proposed.winnersCaught, 0)}</Td></tr>
                      <tr><Td>Perdedores que habrían pasado (PASS)</Td><Td className="text-right tabular">{p.backtest.base.losersPassed}</Td><Td className="text-right tabular">{p.backtest.proposed.losersPassed}</Td></tr>
                      <tr><Td>Perdedores que habría rechazado</Td><Td className="text-right tabular">{p.backtest.base.losersRejected}</Td><Td className="text-right tabular font-semibold">{p.backtest.proposed.losersRejected}</Td></tr>
                    </tbody>
                  </Table>
                  {p.backtest.verdictChanges.length > 0 && (
                    <ul className="text-xs">{p.backtest.verdictChanges.map((c) => (
                      <li key={c.id} className="flex flex-wrap items-center gap-1 py-0.5">{c.name} <Badge className={OUTCOME_CLS[c.outcome]}>{OUTCOME_LABEL[c.outcome]}</Badge>: <VerdictBadge verdict={c.from as Verdict} /> → <VerdictBadge verdict={c.to as Verdict} /> <span className="text-ink-2">({c.fromScore} → {c.toScore})</span></li>
                    ))}</ul>
                  )}
                  {p.backtest.outOfSample ? (() => { const o = p.backtest.outOfSample; return (
                    <div className="flex flex-col gap-1" data-testid="out-of-sample">
                      <h3 className="pt-2 text-sm font-semibold">Con lanzamientos que no ha visto</h3>
                      <p className="text-xs text-ink-2">
                        Validación cruzada en {o.folds} particiones: cada lanzamiento se puntúa con una política calibrada sin él ({o.launches} lanzamientos).
                        {o.stable ? ` ${o.foldsWithProposal} de ${o.folds} particiones reproducen el cambio.` : ` Solo ${o.foldsWithProposal} de ${o.folds} particiones proponen un cambio: inestable.`} El CEO delegado solo la acepta si aquí tampoco empeora.
                      </p>
                      <Table>
                        <thead><tr><Th /><Th className="text-right">Ahora</Th><Th className="text-right">Propuesta</Th></tr></thead>
                        <tbody>
                          <tr><Td>AUC fuera de muestra</Td><Td className="text-right tabular">{auc(o.base.scoreAuc)}</Td><Td className="text-right tabular">{auc(o.proposed.scoreAuc)}</Td></tr>
                          <tr><Td>Ganadores con PASS</Td><Td className="text-right tabular">{o.base.winnersCaught === null ? "—" : pct(o.base.winnersCaught, 0)}</Td><Td className="text-right tabular">{o.proposed.winnersCaught === null ? "—" : pct(o.proposed.winnersCaught, 0)}</Td></tr>
                          <tr><Td>Perdedores que habrían pasado</Td><Td className="text-right tabular">{o.base.losersPassed}</Td><Td className="text-right tabular">{o.proposed.losersPassed}</Td></tr>
                        </tbody>
                      </Table>
                    </div>
                  ); })() : <p className="text-xs text-ink-2">Sin prueba fuera de muestra (calibración anterior a la validación cruzada).</p>}
                </div>
                <div className="flex flex-col gap-2" data-testid="shadow">
                  <h3 className="text-sm font-semibold">Qué cambiaría en tu pipeline</h3>
                  {latest.shadow ? (
                    <>
                      <p className="text-xs text-ink-2">{latest.shadow.changed.filter((c) => c.from !== c.to).length} de {latest.shadow.total} productos cambiarían de veredicto; el resto solo de puntuación. Nada cambia hasta que aceptes, y las evaluaciones guardadas no se tocan.</p>
                      <ul className="max-h-64 overflow-auto text-xs">{latest.shadow.changed.slice(0, 40).map((c) => (
                        <li key={c.id} className="flex flex-wrap items-center gap-1 py-0.5">{c.name}: {c.from !== c.to ? <><VerdictBadge verdict={c.from} /> → <VerdictBadge verdict={c.to} /></> : null} <span className="text-ink-2">{c.fromScore} → {c.toScore}</span></li>
                      ))}</ul>
                    </>
                  ) : <p className="text-xs text-ink-2">Sin productos evaluados en el pipeline.</p>}
                </div>
              </div>
              {pending && <DecisionForm runId={latest.id} version={p.version} />}
              {latest.decidedAt && <p className="text-xs text-ink-2">{RUN_STATUS[latest.status]} el {dateTime(latest.decidedAt)}{latest.decisionNote ? ` · «${latest.decisionNote}»` : ""}</p>}
            </CardContent>
          )}
        </Card>
      )}

      {r && r.sample.mature > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card data-testid="metric-signals">
            <CardHeader><CardTitle>Qué predice el éxito y qué no</CardTitle>
              <CardDescription>AUC de cada métrica: probabilidad de que un ganador puntúe más que un perdedor (0,5 = azar).</CardDescription></CardHeader>
            <CardContent>
              <Table>
                <thead><tr><Th>Métrica</Th><Th className="text-right">Peso</Th><Th className="text-right">AUC</Th><Th>Señal</Th><Th className="text-right">Ganad. / perd.</Th></tr></thead>
                <tbody>{[...r.metrics].sort((a, b) => (b.auc ?? -1) - (a.auc ?? -1)).map((m) => (
                  <tr key={m.id}><Td>{METRIC[m.id]}</Td><Td className="text-right tabular">{m.weight}</Td><Td className="text-right tabular">{auc(m.auc)}</Td>
                    <Td><Badge className={SIGNAL[m.signal].cls}>{SIGNAL[m.signal].label}</Badge></Td>
                    <Td className="text-right tabular text-xs">{m.winnersMean === null ? "—" : m.winnersMean.toFixed(2)} / {m.losersMean === null ? "—" : m.losersMean.toFixed(2)}</Td></tr>
                ))}</tbody>
              </Table>
            </CardContent>
          </Card>

          <Card data-testid="forecast">
            <CardHeader><CardTitle>Previsión frente a realidad</CardTitle><CardDescription>Error medio (real − previsto) y error absoluto medio.</CardDescription></CardHeader>
            <CardContent className="flex flex-col gap-4 text-sm">
              <Table>
                <thead><tr><Th>Cifra</Th><Th className="text-right">n</Th><Th className="text-right">Sesgo</Th><Th className="text-right">Error medio</Th></tr></thead>
                <tbody>
                  {([
                    ["Margen neto", r.forecast.netMargin, pp], ["ROI", r.forecast.roi, pp], ["Precio de venta", r.forecast.price, (x: number) => pct(x, 1)],
                    ["ACOS", r.forecast.acos, pp], ["Devoluciones", r.forecast.returnRate, pp], ["Coste aterrizado", r.forecast.landed, (x: number) => pct(x, 1)],
                  ] as const).map(([label, f, fmtx]) => (
                    <tr key={label}><Td>{label}</Td><Td className="text-right tabular">{f.n}</Td><Td className="text-right tabular">{signed(f.bias, fmtx)}</Td><Td className="text-right tabular">{f.mae === null ? "—" : fmtx(f.mae)}</Td></tr>
                  ))}
                </tbody>
              </Table>
              {r.forecast.demandCapture !== null && <p className="text-xs text-ink-2">Ventas logradas: mediana del {pct(r.forecast.demandCapture, 0)} de las unidades/mes del vendedor típico del top 10 que se usó para decidir.</p>}
              {r.recommendations.length > 0 && (
                <div className="flex flex-col gap-1 text-xs"><span className="font-semibold">Correcciones de los datos de entrada (no de la política)</span>
                  {r.recommendations.map((x) => <p key={x}>· {x}</p>)}</div>
              )}
              <div>
                <h3 className="mb-1 text-xs font-semibold">Veredicto del Gatekeeper frente al resultado</h3>
                <Table>
                  <thead><tr><Th /><Th className="text-right">Ganador</Th><Th className="text-right">Marginal</Th><Th className="text-right">Perdedor</Th></tr></thead>
                  <tbody>{(["PASS", "REVIEW", "REJECT"] as const).map((v) => (
                    <tr key={v}><Td><VerdictBadge verdict={v} /></Td>{(["WINNER", "MARGINAL", "LOSER"] as const).map((c) => <Td key={c} className="text-right tabular">{r.verdictMatrix[v][c]}</Td>)}</tr>
                  ))}</tbody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {r && r.launches.length > 0 && (
        <Card data-testid="launches">
          <CardHeader><CardTitle>Lanzamientos</CardTitle><CardDescription>Ganador: ≥ {o.calibrationPolicy.outcome.winner.minMonthlyUnits} uds/mes, margen tras publicidad ≥ {pct(o.calibrationPolicy.outcome.winner.minMarginAfterAds, 0)} y valoración ≥ {o.calibrationPolicy.outcome.winner.minRating}. Perdedor: ≤ {o.calibrationPolicy.outcome.loser.maxMonthlyUnits} uds/mes, margen tras publicidad ≤ {pct(o.calibrationPolicy.outcome.loser.maxMarginAfterAds, 0)} o discontinuado.</CardDescription></CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <thead><tr><Th>Producto</Th><Th>Mercado</Th><Th>Resultado</Th><Th className="text-right">Uds/mes</Th><Th className="text-right">Margen previsto → real</Th><Th className="text-right">Tras publicidad</Th><Th>Gatekeeper</Th></tr></thead>
              <tbody>{r.launches.map((l) => (
                <tr key={l.id} data-testid="launch-row">
                  <Td className="max-w-72 text-xs">{l.name}</Td>
                  <Td className="text-xs">{MARKETPLACE_LABEL[l.marketplace] ?? l.marketplace}</Td>
                  <Td>{l.outcome ? <Badge className={OUTCOME_CLS[l.outcome]} title={l.outcomeReasons.join(" · ")}>{OUTCOME_LABEL[l.outcome]}</Badge> : <span className="text-xs text-ink-2">{l.outcomeReasons[0]}</span>}</Td>
                  <Td className="text-right tabular">{int(l.actual.monthlyUnits)}</Td>
                  <Td className="text-right tabular text-xs">{pct(l.predicted.netMargin)} → <span className={l.errors.netMargin < -0.03 ? "text-critical" : ""}>{pct(l.actual.netMargin)}</span></Td>
                  <Td className="text-right tabular">{pct(l.actual.marginAfterAds)}</Td>
                  <Td className="whitespace-nowrap"><VerdictBadge verdict={l.predicted.verdict} /> <span className="text-xs text-ink-2">{l.predicted.score}</span></Td>
                </tr>
              ))}</tbody>
            </Table>
            {r.sample.invalid.length > 0 && <p className="mt-2 text-xs text-critical">No cuentan: {r.sample.invalid.map((i) => `${i.id} (${i.message})`).join(" · ")}</p>}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Registrar resultados reales</CardTitle>
          <CardDescription>Se comparan con la evaluación en la que se basó la decisión (la última antes de la fecha de lanzamiento). Registrar cifras nuevas del mismo producto y marketplace sustituye a las anteriores.</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-6">
          {products.length ? <RecordLaunchForm products={products} marketplaces={MARKETPLACES.map((m) => ({ id: m, label: MARKETPLACE_LABEL[m] ?? m }))} /> : <p className="text-xs text-ink-2">No hay productos evaluados en el pipeline. <Link className="underline" href="/nichos">Evalúa uno</Link>.</p>}
          <ImportLaunchesForm />
          {o.mode === "SANDBOX" && o.launches.length > 0 && <SandboxLaunchesButton />}
        </CardContent>
      </Card>

      {(o.runs.length > 0 || o.activations.length > 0) && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card><CardHeader><CardTitle>Calibraciones</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-1 text-xs">{o.runs.map((x) => (
              <p key={x.id}>{dateTime(x.createdAt)} · {RUN_STATUS[x.status] ?? x.status}{x.proposedVersion ? ` · ${x.proposedVersion}` : ""} · {x.mature}/{x.launches} maduros · {x.trigger}</p>
            ))}</CardContent></Card>
          <Card><CardHeader><CardTitle>Historial de la política</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-1 text-xs">{o.activations.length ? o.activations.map((a) => (
              <p key={a.id}>{dateTime(a.activatedAt)} · <code>{a.version}</code> · {a.note}</p>
            )) : <p className="text-ink-2">Siempre la del código ({o.active.policy.version}).</p>}</CardContent></Card>
        </div>
      )}
    </div>
  );
}

const STOCK_LABEL: Record<string, string> = {
  OK: "Cubierto", REORDER_SOON: "Reponer pronto", REORDER_NOW: "Reponer ya", STOCKOUT_RISK: "Riesgo de rotura", OVERSTOCK: "Exceso de stock",
  NO_STOCK_DATA: "Sin lectura de stock", NO_SALES: "Sin ventas", NO_LEAD_TIME: "Sin lead time",
};

/** Mejora 6 · stock cover, reorder point and the suggested order (paying stays with the CEO). */
function StockCell({ plan }: { plan: InventoryPlan | null }) {
  if (!plan) return <span className="text-ink-2">—</span>;
  const tone = plan.status === "STOCKOUT_RISK" ? "border-critical text-critical" : plan.status === "REORDER_NOW" ? "border-warning" : "";
  const o = plan.suggestedOrder;
  return (
    <div className="flex flex-col gap-1">
      <Badge className={tone}>{STOCK_LABEL[plan.status] ?? plan.status}</Badge>
      {plan.stock && <div className="tabular-nums">{plan.stock.available} uds{plan.stock.inbound ? ` (${plan.stock.inbound} en camino)` : ""}{plan.coverageDays !== null ? ` · ${Math.floor(plan.coverageDays)} días` : ""}</div>}
      {plan.reorderPoint !== null && <div className="text-ink-2">Punto de pedido {plan.reorderPoint} uds · reposición {plan.leadTimeDays} d</div>}
      {o && <div data-testid="stock-order">Pedido sugerido: {o.units} uds{o.cashTotal !== null ? ` · ~${Math.round(o.cashTotal)} ${o.currency}` : ""} · depósito {Math.round(o.depositAtOrder)} {o.currency} <span className="text-ink-2">(estimado; el pago es tuyo)</span></div>}
      {!plan.stock && <div className="text-ink-2">{plan.detail}</div>}
    </div>
  );
}
