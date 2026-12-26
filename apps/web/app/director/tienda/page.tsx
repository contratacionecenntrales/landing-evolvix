import Link from "next/link";
import { ArrowLeft, Boxes, Lightbulb, PackageCheck, Ship, Store, Target } from "lucide-react";
import type { StorePlan } from "@evolvix/ops";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { getDirector } from "@/lib/director";
import { currentMarket } from "@/lib/market";
import { MarketScope } from "@/components/market-scope";
import { sessionUser } from "@/lib/guard";
import { StoreForm } from "./store-form";

export const dynamic = "force-dynamic";

const eur = (x: number) => `${Math.round(x).toLocaleString("es-ES")} €`;
const pct = (x: number | null) => (x === null ? "—" : `${(x * 100).toFixed(1).replace(".", ",")} %`);
const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];
const STATUS: Record<StorePlan["status"], { label: string; cls: string }> = {
  TIENDA_LISTA: { label: "Tienda lista", cls: "border-good text-good-text" },
  CONDICIONAL: { label: "Con condiciones", cls: "border-warning text-ink" },
  SIN_PRODUCTOS: { label: "Sin productos validados", cls: "border-line text-ink-2" },
};
const MARKET: Record<string, { label: string; cls: string }> = {
  PRINCIPAL: { label: "Principal", cls: "border-accent text-accent-strong" },
  VIABLE: { label: "Rentable", cls: "border-good text-good-text" },
  NO_VIABLE: { label: "No rentable", cls: "border-critical text-ink" },
  SIN_EVALUAR: { label: "Sin evaluar", cls: "border-line text-ink-2" },
};
const PENDING: Record<string, string> = { PRODUCTO: "Producto por validar", SIN_DINERO: "Espera al 2.º lote", IDEA: "Por investigar" };

/** Cumulative cash of the whole store, base and conservative, week by week (one axis: euros). */
function CashCurve({ curve }: { curve: Array<{ day: number; base: number; conservative: number }> }) {
  const w = 720, h = 236, l = 60, r = 36, t = 30, b = 28;
  const xs = curve.map((p) => p.day);
  const ys = curve.flatMap((p) => [p.base, p.conservative]);
  const minY = Math.min(0, ...ys), maxY = Math.max(0, ...ys);
  const x = (d: number) => l + ((d - xs[0]!) / Math.max(1, xs[xs.length - 1]! - xs[0]!)) * (w - l - r);
  const y = (v: number) => t + ((maxY - v) / Math.max(1, maxY - minY)) * (h - t - b);
  const line = (k: "base" | "conservative") => curve.map((p, i) => `${i ? "L" : "M"} ${x(p.day).toFixed(1)} ${y(p[k]).toFixed(1)}`).join(" ");
  const ticks = [minY, minY / 2, 0, maxY / 2, maxY].filter((v, i, a) => a.indexOf(v) === i);
  const last = curve[curve.length - 1]!;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label="Caja acumulada de la tienda por semana, escenarios base y conservador" data-testid="store-curve">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={l} x2={w - r} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--axis)" : "var(--grid)"} strokeWidth="1" />
          <text x={l - 6} y={y(v) + 4} textAnchor="end" fontSize="10" fill="var(--text-2)">{eur(v)}</text>
        </g>
      ))}
      {[0, 0.25, 0.5, 0.75, 1].map((f) => { const d = Math.round(xs[0]! + f * (xs[xs.length - 1]! - xs[0]!)); return <text key={f} x={x(d)} y={h - 8} textAnchor="middle" fontSize="10" fill="var(--text-2)">día {d}</text>; })}
      <path d={line("conservative")} fill="none" stroke="var(--series-2)" strokeWidth="2" strokeDasharray="5 4" />
      <path d={line("base")} fill="none" stroke="var(--series-1)" strokeWidth="2" className="draw" style={{ ["--len" as string]: 2000 }} />
      <text x={x(last.day) - 4} y={y(last.base) - 8} textAnchor="end" fontSize="11" fontWeight="600" fill="var(--text)">Base {eur(last.base)}</text>
      <text x={x(last.day) - 4} y={y(last.conservative) + 16} textAnchor="end" fontSize="11" fill="var(--text)">Conservador {eur(last.conservative)}</text>
      {curve.map((p) => (
        <rect key={p.day} x={x(p.day) - 4} y={t} width="8" height={h - t - b} fill="transparent">
          <title>{`Día ${p.day}: base ${eur(p.base)} · conservador ${eur(p.conservative)}`}</title>
        </rect>
      ))}
    </svg>
  );
}

export default async function StorePage() {
  const d = getDirector();
  const market = await currentMarket();
  const mk = market.space.key;
  let latest = await d.latest(mk);
  if (!latest?.plan.store) { await d.run("web:tienda-primera-visita", undefined, undefined, mk); latest = await d.latest(mk); }
  const s = latest!.plan.store!;
  const budget = await d.currentBudget(mk);
  const user = await sessionUser();
  const st = STATUS[s.status];
  const tt = s.totals;
  const base = tt?.scenarios.find((x) => x.key === "BASE") ?? null;
  const cons = tt?.scenarios.find((x) => x.key === "CONSERVADOR") ?? null;
  const split = [...s.subNiches.map((x, i) => ({ label: x.label, eur: x.allocationEur, color: SERIES[i] ?? "var(--text-2)" })), ...(s.reserveForNextEur >= 1 ? [{ label: "Para el siguiente sub-nicho", eur: s.reserveForNextEur, color: "var(--surface-3)" }] : [])];

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6" data-testid="store">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/director" className="inline-flex items-center gap-1 text-xs text-ink-2 hover:underline"><ArrowLeft className="size-3" /> Director de Proyecto</Link>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold text-ink"><Store className="size-6 text-accent-strong" /> La tienda: un nicho, varios sub-nichos, una marca</h1>
          <div className="mt-2"><MarketScope market={market} /></div>
          <p className="mt-1 max-w-3xl text-sm text-ink-2">
            El presupuesto de stock se reparte entre varios sub-nichos del mismo nicho, bajo una sola marca y en los marketplaces que elijas. Solo
            compra productos con PASS del Gatekeeper, uno por sub-nicho, nunca uno que pierda dinero en el caso malo, y consolida la importación
            en un solo envío. Lo calcula el Director cada día ({s.policyVersion}); pagar y publicar siguen siendo de una persona.
          </p>
        </div>
        <Badge className={st.cls} data-testid="store-status">{st.label}</Badge>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Tu decisión: dinero, marketplaces y nicho</CardTitle>
          <CardDescription>Marca los marketplaces donde quieres vender; el principal recibe la importación.</CardDescription>
        </CardHeader>
        <CardContent>
          <StoreForm productEur={budget.productEur} marketplaces={s.settings.marketplaces} niche={s.settings.niche} niches={s.niches.map((n) => n.niche)} canEdit={user?.role === "OWNER"} only={market.global ? null : market.space.marketplaces} />
        </CardContent>
      </Card>

      <section className="panel panel-glow relative overflow-hidden rounded-2xl border border-line bg-surface p-5" data-testid="store-headline">
        <div className="aurora -right-20 -top-24 size-72" style={{ background: "var(--accent)" }} />
        <div className="relative flex flex-col gap-4">
          <p className="text-sm text-ink">{s.headline}</p>
          {s.brand && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="rounded-lg bg-accent/10 px-3 py-1.5 font-mono font-bold text-accent-strong" data-testid="store-brand">{s.brand.codename}</span>
              <span className="text-ink">Nicho: <strong>{s.brand.niche}</strong></span>
              <span className="text-ink-2">· {s.brand.note}</span>
            </div>
          )}
          {tt && base && cons && (
            <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                ["En stock", eur(tt.stockEur)], ["Esperando al siguiente", eur(s.reserveForNextEur)], ["Inversión total (base)", eur(tt.investmentEur)],
                ["Beneficio base", `${eur(base.profitEur)} · ${pct(base.roi)}`], ["Conservador", eur(cons.profitEur)], ["Caja de vuelta (base)", base.paybackDate ?? "—"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl border border-line bg-surface-2 p-3">
                  <dt className="text-xs text-ink-2">{k}</dt>
                  <dd className="mt-1 text-lg font-bold tabular-nums text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {split.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-ink-2">Reparto de {eur(s.budgetEur)}</p>
              <div className="flex h-5 w-full gap-[2px] overflow-hidden rounded-md" data-testid="store-split">
                {split.map((x) => (
                  <div key={x.label} className="bar-grow h-full first:rounded-l-md last:rounded-r-md" style={{ width: `${(x.eur / s.budgetEur) * 100}%`, background: x.color }} title={`${x.label}: ${eur(x.eur)}`} />
                ))}
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink">
                {split.map((x) => (
                  <li key={x.label} className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-sm border border-line" style={{ background: x.color }} />{x.label} · <span className="tabular-nums">{eur(x.eur)}</span></li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {s.subNiches.length > 0 && (
        <Card data-testid="store-subniches">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><PackageCheck className="size-4 text-accent-strong" /> Sub-nichos con stock ({s.subNiches.length})</CardTitle>
            <CardDescription>Uno por sub-nicho; cada uno es un plan completo del Director (lote, PPC, calendario y caja).</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {s.subNiches.map((x, i) => {
              const b = x.scenarios.find((y) => y.key === "BASE")!;
              const c = x.scenarios.find((y) => y.key === "CONSERVADOR")!;
              return (
                <div key={x.key} className="rise rounded-xl border border-line bg-surface-2 p-4" style={{ animationDelay: `${i * 90}ms` }} data-testid="store-subniche">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-2"><span className="inline-block size-3 rounded-sm" style={{ background: SERIES[i] }} />{x.label}</p>
                      <p className="mt-0.5 text-base font-semibold text-ink">{x.name}</p>
                      <p className="text-xs text-ink-2">Gatekeeper {x.totalScore.toFixed(1).replace(".", ",")}/100{x.qualifiedTop5 ? " · supera el Top 5" : ""} · lanzamiento {x.launchDate ?? "—"}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                      <span className="text-ink-2">Stock</span><span className="tabular-nums text-ink">{eur(x.allocationEur)}</span>
                      <span className="text-ink-2">Unidades</span><span className="tabular-nums text-ink">{x.units} <span className="text-xs text-ink-2">(MOQ {x.moq}{x.moqOk ? "" : " · negociar"})</span></span>
                      <span className="text-ink-2">Base</span><span className="tabular-nums text-ink">{eur(b.profitEur)} · {pct(b.roi)}</span>
                      <span className="text-ink-2">Conservador</span><span className="tabular-nums text-ink">{eur(c.profitEur)}</span>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {x.markets.map((m) => (
                      <span key={m.marketplace} title={m.note} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink" data-testid="store-market">
                        <strong>{m.marketplace}</strong><Badge className={MARKET[m.status]!.cls}>{MARKET[m.status]!.label}</Badge>
                        {m.netMargin !== null ? <span className="tabular-nums text-ink-2">margen {pct(m.netMargin)}</span> : null}
                        {!m.lead && m.status === "VIABLE" ? <span className="text-ink-2">{m.sharesStock ? "· mismo stock" : "· otro lote"}</span> : null}
                      </span>
                    ))}
                  </div>
                  {x.conditions.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs text-ink-2">{x.conditions.map((k) => <li key={k}>{k}</li>)}</ul>}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        {tt && tt.curve.length > 1 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Boxes className="size-4 text-accent-strong" /> Caja de toda la tienda</CardTitle>
              <CardDescription>Euros acumulados por semana: todo lo que sale (stock, PPC, lanzamiento) y lo que vuelve de las ventas.</CardDescription>
            </CardHeader>
            <CardContent>
              <CashCurve curve={tt.curve} />
              <ul className="mt-2 flex gap-5 text-xs text-ink">
                <li className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-5" style={{ background: "var(--series-1)" }} />Base</li>
                <li className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-5 border-t-2 border-dashed" style={{ borderColor: "var(--series-2)" }} />Conservador</li>
              </ul>
              <Table className="mt-3">
                <thead><tr><Th>Escenario</Th><Th className="text-right">Beneficio</Th><Th className="text-right">ROI</Th><Th className="text-right">Caja máxima</Th><Th>Caja de vuelta</Th></tr></thead>
                <tbody>
                  {tt.scenarios.map((x) => <tr key={x.key}><Td>{x.label}</Td><Td className="text-right tabular-nums">{eur(x.profitEur)}</Td><Td className="text-right tabular-nums">{pct(x.roi)}</Td><Td className="text-right tabular-nums">{eur(x.peakCashEur)}</Td><Td>{x.paybackDate ?? "no vuelve"}</Td></tr>)}
                </tbody>
              </Table>
              {tt.trademarkSavedEur > 0 && <p className="mt-2 text-xs text-ink-2">Una sola marca para toda la tienda: {eur(tt.trademarkSavedEur)} de registros que no se pagan dos veces.</p>}
            </CardContent>
          </Card>
        )}

        <Card data-testid="store-bycount">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Target className="size-4 text-accent-strong" /> ¿Cuántos sub-nichos?</CardTitle>
            <CardDescription>El mismo nicho con 1, 2, 3… sub-nichos. Abre los máximos con los que ninguno pierde en el caso malo.</CardDescription>
          </CardHeader>
          <CardContent>
            {s.byCount.length === 0 ? <p className="text-sm text-ink-2">Sin combinaciones que calcular.</p> : (
              <Table>
                <thead><tr><Th>Sub-nichos</Th><Th className="text-right">Base</Th><Th className="text-right">Conservador</Th><Th>Todos aguantan</Th></tr></thead>
                <tbody>
                  {s.byCount.map((x) => (
                    <tr key={x.subNiches} className={x.chosen ? "bg-accent/10" : ""}>
                      <Td className="font-medium">{x.subNiches}{x.chosen ? " · elegido" : ""}</Td>
                      <Td className="text-right tabular-nums">{eur(x.baseProfitEur)}</Td>
                      <Td className="text-right tabular-nums">{eur(x.conservativeProfitEur)}</Td>
                      <Td>{x.everyOneSurvives ? "Sí" : "No"}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
            {s.notes.map((n) => <p key={n} className="mt-3 flex gap-2 text-xs text-ink-2"><Ship className="mt-0.5 size-3.5 shrink-0" />{n}</p>)}
          </CardContent>
        </Card>
      </div>

      {s.conditions.length > 0 && (
        <Card data-testid="store-conditions">
          <CardHeader><CardTitle>Condiciones antes de pagar</CardTitle></CardHeader>
          <CardContent><ul className="list-disc space-y-1 pl-5 text-sm text-ink">{s.conditions.map((c) => <li key={c}>{c}</li>)}</ul></CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card data-testid="store-pending">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Lightbulb className="size-4 text-accent-strong" /> Los siguientes sub-nichos</CardTitle>
            <CardDescription>Lo que falta para que la tienda crezca: productos por validar, los que esperan al segundo lote e ideas para los scouts.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {s.pending.length === 0 && <p className="text-sm text-ink-2">Nada pendiente.</p>}
            {s.pending.map((p) => (
              <div key={`${p.kind}-${p.subNiche}-${p.productId ?? ""}`} className="rounded-lg border border-line bg-surface-2 p-3">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">{p.subNiche}<Badge className="border-line text-ink-2">{PENDING[p.kind]}</Badge></p>
                {p.name && <p className="text-xs text-ink">{p.name}</p>}
                <p className="mt-1 text-xs text-ink-2">{p.reason}</p>
                <p className="mt-1 text-xs text-ink">→ {p.next}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Nichos que ha comparado</CardTitle>
            <CardDescription>Por sector del marketplace: sub-nichos con producto PASS y cuántos caben en el presupuesto.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <thead><tr><Th>Nicho</Th><Th className="text-right">Sub-nichos PASS</Th><Th className="text-right">Con stock</Th><Th className="text-right">Beneficio base</Th></tr></thead>
              <tbody>
                {s.niches.map((n) => <tr key={n.niche} className={n.chosen ? "bg-accent/10" : ""}><Td className="font-medium">{n.niche}{n.chosen ? " · elegido" : ""}</Td><Td className="text-right tabular-nums">{n.subNiches}</Td><Td className="text-right tabular-nums">{n.funded}</Td><Td className="text-right tabular-nums">{eur(n.baseProfitEur)}</Td></tr>)}
              </tbody>
            </Table>
            {s.missions.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-2">Misiones para los scouts (LIVE)</p>
                <ul className="mt-1 list-disc pl-5 text-sm text-ink">{s.missions.map((m) => <li key={m}>{m}</li>)}</ul>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
