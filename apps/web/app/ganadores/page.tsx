import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { RefreshCw, ShieldCheck, Tags, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatTile } from "@/components/stat-tile";
import { AUTOPILOT_POLICY } from "@evolvix/ops";
import { getWinners } from "@/lib/winners";
import { recomputeWinnersAction } from "./actions";
import { currentMarket, inMarket } from "@/lib/market";
import { MarketScope } from "@/components/market-scope";

export const dynamic = "force-dynamic";

const pct = (x: number) => `${(x * 100).toFixed(0)} %`;
const money = (x: number, c: string) => x.toLocaleString("es-ES", { style: "currency", currency: c, maximumFractionDigits: 2 });
const CONFIDENCE = { ALTA: "border-good text-good-text", MEDIA: "border-warning" } as const;

export default async function GanadoresPage() {
  const w = getWinners();
  const [today, history, market] = await Promise.all([w.today(), w.history(7), currentMarket()]);
  const shown = today ?? history[0] ?? null;
  const mine = <T extends { marketplace: string }>(xs: T[]) => xs.filter((p) => inMarket(market.space, p.marketplace));
  const r = shown ? { ...shown.report, picks: mine(shown.report.picks) } : null;
  const brands = (shown?.brands ?? []).filter((b) => market.global || b.marketplaces.some((m) => inMarket(market.space, m)));
  const proposed = brands.filter((b) => b.status === "PROPUESTA");
  const g = w.policy.gates;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Top 5 diario y marcas"
        summary={<>Como mucho {w.policy.picksPerDay} productos al día que superan todos los filtros con colchón, agrupados en marcas por sector.</>}
        info={<>El departamento <span className="font-medium text-ink">Plataforma y Resultados</span> trabaja dentro del piloto automático, día y noche. Cada día el
          Analista Top 5 pasa todo el pipeline por el estrés y elige como mucho {w.policy.picksPerDay} productos
          que superan todos los filtros con colchón; el Arquitecto de marcas agrupa los ganadores en marcas por sector y sub-nicho.
          Nadie puede garantizar el éxito: lo que sí se garantiza es que ningún producto entra sin superar cada filtro, y que si no hay
          {` ${w.policy.picksPerDay}`} buenos la lista sale más corta en lugar de rellenarse.</>}
        meta={<MarketScope market={market} hidden={shown ? shown.report.picks.length - (r?.picks.length ?? 0) : 0} />}
        actions={<form action={recomputeWinnersAction}>
          <Button type="submit" variant="outline" data-testid="winners-recompute"><RefreshCw aria-hidden className="size-4" />Recalcular ahora</Button>
        </form>}
      />

      <div className="grid gap-3 sm:grid-cols-4">
        <StatTile label="Top de hoy" value={r ? `${r.picks.length}/${w.policy.picksPerDay}` : "—"} hint={shown ? `${shown.reportDate}${today ? "" : " (último calculado)"}` : "Aún no se ha calculado"} />
        <StatTile label="Superan todos los filtros" value={r ? String(r.qualified) : "—"} hint={r ? `de ${r.evaluated} productos del pipeline` : ""} />
        <StatTile label="Marcas propuestas" value={String(proposed.length)} hint={`${brands.length - proposed.length} en observación`} />
        <StatTile label="Política" value={w.policy.version} hint={shown ? `Gatekeeper ${shown.gatekeeperPolicyVersion} · ${shown.trigger}` : ""} />
      </div>

      <Card data-testid="winners-picks">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Trophy aria-hidden className="size-4" />Top {w.policy.picksPerDay} del día</CardTitle>
          <CardDescription>
            Filtros: PASS del Gatekeeper sin knockouts ni datos que falten · puntuación ≥ {g.minScore} · aguanta ≥ {pct(g.minRobustness)} de los escenarios de estrés ·
            colchón de precio ≥ {pct(g.minPriceCushion)} y de coste ≥ {pct(g.minCostCushion)} · competencia (M02) ≥ {g.minCompetition} · sin alerta de Amazon Retail
            ni de precio por debajo · como mucho {w.policy.maxPerCategory} por categoría.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!r ? (
            <p className="text-sm text-ink-2">Aún no hay Top 5: el piloto automático lo calcula en el primer ciclo del día desde las {String(AUTOPILOT_POLICY.winnersHour).padStart(2, "0")}:00, o pulsa «Recalcular ahora».</p>
          ) : (
            <>
              {r.picks.length ? (
                <ol className="flex flex-col divide-y divide-line">
                  {r.picks.map((p) => (
                    <li key={p.productId} data-testid="winner-pick" className="flex flex-col gap-1.5 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="w-6 text-right font-mono text-sm tabular-nums">{p.rank}.</span>
                        <Link href={`/productos/${p.productId}`} className="text-sm font-medium underline-offset-2 hover:underline">{p.name}</Link>
                        <Badge className={CONFIDENCE[p.confidence]}>Confianza {p.confidence.toLowerCase()}</Badge>
                        <Badge>{p.category}</Badge>
                        <span className="ml-auto font-mono text-sm tabular-nums">{p.totalScore.toFixed(1)}/100</span>
                      </div>
                      <p className="pl-8 text-xs text-ink-2">
                        {p.marketplace} · {money(p.sellingPrice, p.currency)} · margen {pct(p.netMargin)} · ROI {pct(p.roi)} · aguanta {pct(p.robustness)} del estrés ·
                        colchón de precio {pct(p.priceCushion)} y de coste {pct(p.costCushion)} · competencia {p.competition.toFixed(2)} · {p.markets} mercado(s)
                      </p>
                      <div className="grid gap-2 pl-8 text-xs md:grid-cols-2">
                        <div><p className="font-medium text-good-text">Por qué entra</p><ul className="list-disc pl-4">{p.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul></div>
                        <div><p className="font-medium text-critical">Riesgos</p>{p.risks.length ? <ul className="list-disc pl-4">{p.risks.map((e, i) => <li key={i}>{e}</li>)}</ul> : <p className="text-ink-2">Ninguno por encima de los umbrales.</p>}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : null}
              {r.learning ? <p data-testid="winners-learning" className={r.learning.applied ? "rounded-md border border-accent px-3 py-2 text-sm" : "text-xs text-ink-2"}>{r.learning.note}</p> : null}
              {r.shortfall ? <p data-testid="winners-shortfall" className="rounded-md border border-warning px-3 py-2 text-sm">{r.shortfall}</p> : null}
              {r.excluded.length ? (
                <div className="text-xs text-ink-2">
                  <p className="font-medium text-ink">Por qué no entran los demás (primer filtro que falla)</p>
                  <ul className="mt-1 grid gap-x-6 sm:grid-cols-2">{r.excluded.map((x) => <li key={x.gate} className="flex justify-between gap-2"><span>{x.gate}</span><span className="font-mono tabular-nums">{x.count}</span></li>)}</ul>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <Card data-testid="winners-brands">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Tags aria-hidden className="size-4" />Arquitecto de marcas</CardTitle>
          <CardDescription>
            Ganadores de hoy y productos aprobados con PASS, agrupados por sector y sub-nicho. Una marca se propone con ≥ {w.policy.brands.minProducts} productos y
            una media ≥ {w.policy.brands.minAvgScore}; si no, queda en observación. Los huecos se convierten en misiones del enjambre (en LIVE entran en la rotación del piloto).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!brands.length ? <p className="text-sm text-ink-2">Aún no hay ganadores ni productos aprobados con PASS con los que formar una marca.</p> : (
            <ul className="grid gap-4 lg:grid-cols-2">
              {brands.map((b) => (
                <li key={b.codename} data-testid="brand" data-status={b.status} className="flex flex-col gap-2 rounded-md border border-line p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm">{b.codename}</span>
                    <span className="text-sm font-medium">{b.sector}</span>
                    <Badge className={b.status === "PROPUESTA" ? "border-good text-good-text" : ""}>{b.status === "PROPUESTA" ? "Propuesta" : "En observación"}</Badge>
                    <span className="ml-auto text-xs text-ink-2">media {b.avgScore.toFixed(1)} · fuerza {pct(b.strength)}</span>
                  </div>
                  <p className="text-xs text-ink-2">
                    {b.hero ? <>Producto estrella: <span className="text-ink">{b.hero.name}</span> · </> : null}
                    {b.priceBand ? `${money(b.priceBand.min, b.priceBand.currency)}–${money(b.priceBand.max, b.priceBand.currency)} · ` : ""}
                    {b.marketplaces.join(", ")}
                  </p>
                  {b.positioning.length ? <p className="text-xs"><span className="font-medium">Posicionamiento:</span> {b.positioning.join(" · ")}</p> : null}
                  <div className="text-xs">
                    <p className="font-medium">Sub-nichos</p>
                    <ul className="list-disc pl-4">{b.subNiches.map((s) => <li key={s.key}>{s.label}: {s.products.join(", ")}</li>)}</ul>
                  </div>
                  {b.missing.length ? <div className="text-xs"><p className="font-medium">Falta para proponerla</p><ul className="list-disc pl-4">{b.missing.map((m, i) => <li key={i}>{m}</li>)}</ul></div> : null}
                  {b.gaps.length ? <div className="text-xs"><p className="font-medium">Dónde crecer</p><ul className="list-disc pl-4">{b.gaps.map((m, i) => <li key={i}>{m}</li>)}</ul></div> : null}
                  {b.humanSteps.length ? <div className="text-xs text-ink-2"><p className="flex items-center gap-1 font-medium text-ink"><ShieldCheck aria-hidden className="size-3" />Solo lo puede hacer una persona</p><ul className="list-disc pl-4">{b.humanSteps.map((m, i) => <li key={i}>{m}</li>)}</ul></div> : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card data-testid="winners-history">
        <CardHeader><CardTitle>Últimos 7 días</CardTitle><CardDescription>Un informe por día (Europe/Madrid); recalcular el mismo día lo sustituye.</CardDescription></CardHeader>
        <CardContent>
          {!history.length ? <p className="text-sm text-ink-2">Sin historial todavía.</p> : (
            <ul className="flex flex-col divide-y divide-line text-sm">
              {history.map((h) => (
                <li key={h.reportDate} className="flex flex-wrap gap-2 py-2">
                  <span className="w-24 font-mono">{h.reportDate}</span>
                  <span>{mine(h.report.picks).length ? mine(h.report.picks).map((p) => p.name).join(" · ") : "Ninguno supera todos los filtros"}</span>
                  <span className="ml-auto text-xs text-ink-2">{h.report.qualified}/{h.report.evaluated} · {h.brands.filter((b) => b.status === "PROPUESTA").length} marca(s)</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
