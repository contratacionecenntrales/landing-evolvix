"use client";

import Link from "next/link";
import { useState } from "react";
import type { MoneyBoard, MoneyLaunch, MoneyTotals } from "@evolvix/ops";
import { CountUp } from "@/components/live-motion";

const TZ = "Europe/Madrid";
const money = (v: number, currency: string, digits = 0) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);
const int = (x: number) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 }).format(x);
const pct = (x: number) => `${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(x * 100)} %`;
const when = (iso: string) => new Intl.DateTimeFormat("es-ES", { timeZone: TZ, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const dayOf = (iso: string) => new Intl.DateTimeFormat("es-ES", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric" }).format(new Date(iso));
const MP: Record<string, string> = {
  AMAZON_US: "Amazon US", AMAZON_UK: "Amazon UK", AMAZON_DE: "Amazon DE", AMAZON_FR: "Amazon FR", AMAZON_IT: "Amazon IT", AMAZON_ES: "Amazon ES", AMAZON_PT: "Amazon PT",
  TIKTOK_US: "TikTok US", TIKTOK_UK: "TikTok UK", TIKTOK_DE: "TikTok DE", TIKTOK_FR: "TikTok FR", TIKTOK_IT: "TikTok IT", TIKTOK_ES: "TikTok ES", WALMART_US: "Walmart US",
};
const STATE: Record<MoneyLaunch["state"], { label: string; lamp: string }> = {
  EN_VENTA: { label: "Vendiendo", lamp: "bg-good" },
  SIN_VENTAS: { label: "Sin ventas", lamp: "bg-warning" },
  INCOMPLETA: { label: "Lectura incompleta", lamp: "bg-warning" },
  FALLO: { label: "Falló la lectura", lamp: "bg-critical" },
  SIN_LECTURA: { label: "Sin leer aún", lamp: "bg-ink-2" },
};

/** Cumulative revenue reading by reading (line) with what each interval added (bars). */
function Spark({ series, steps, currency, label }: { series: number[]; steps: number[]; currency: string; label: string }) {
  const W = 120, H = 34;
  if (series.length < 2) return <div className="h-[34px] font-mono text-[10px] leading-[34px] text-ink-2">una lectura</div>;
  const max = Math.max(...series, 1e-9), min = Math.min(...series);
  const span = Math.max(1e-9, max - min);
  const x = (i: number) => (i * W) / (series.length - 1);
  const y = (v: number) => H - 3 - ((v - min) / span) * (H - 8);
  const d = series.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const maxStep = Math.max(...steps, 1e-9);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[34px] w-[120px]" preserveAspectRatio="none" role="img"
      aria-label={`${label}: ventas acumuladas ${series.map((v) => money(v, currency)).join(", ")}`}>
      {steps.map((s, i) => (s > 0 ? <rect key={i} x={x(i) - 1.5} width="3" y={H - (s / maxStep) * 12} height={(s / maxStep) * 12} fill="var(--series-2)" opacity="0.7" /> : null))}
      <path d={d} fill="none" stroke="var(--series-1)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(series.length - 1)} cy={y(series[series.length - 1]!)} r="2.5" fill="var(--series-1)" stroke="var(--surface)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Figure({ label, value, sub, tone = "ink", testId }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "ink" | "good" | "bad"; testId?: string }) {
  return (
    <div className="min-w-0 rounded-[8px] border border-line bg-surface-2 px-3 py-2.5" data-testid={testId}>
      <div className="truncate text-[11.5px] text-ink-2" title={label}>{label}</div>
      <div className={`mt-0.5 font-mono text-[20px] leading-tight font-semibold ${tone === "good" ? "text-good-text" : tone === "bad" ? "text-critical" : "text-ink"}`}>{value}</div>
      {sub ? <div className="mt-0.5 truncate text-[10.5px] text-ink-2">{sub}</div> : null}
    </div>
  );
}

function Totals({ t }: { t: MoneyTotals }) {
  const c = t.currency;
  return (
    <div data-testid="mc-money-totals" data-currency={c}>
      <div className="mb-1.5 font-mono text-[10.5px] tracking-[0.12em] text-ink-2 uppercase">{c} · {t.launches} lanzamiento(s), {t.selling} vendiendo</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Figure label="Ventas acumuladas" testId="mc-money-revenue" value={<CountUp value={t.revenue} format={(v) => money(v, c)} />} sub={`${int(t.units)} uds · ${int(t.orders)} pedidos`} />
        <Figure label="Desde la lectura anterior" value={<CountUp value={t.sinceRevenue} format={(v) => `+${money(v, c)}`} />} sub={`+${int(t.sinceUnits)} uds vendidas`} tone={t.sinceRevenue > 0 ? "good" : "ink"} />
        <Figure label="Beneficio antes de publicidad" value={<CountUp value={t.profitBeforeAds} format={(v) => money(v, c)} />} sub="tarifas reales al precio real" tone={t.profitBeforeAds < 0 ? "bad" : "ink"} />
        <Figure label="Beneficio tras publicidad"
          value={t.profitAfterAds === null ? "—" : <CountUp value={t.profitAfterAds} format={(v) => money(v, c)} />}
          sub={`publicidad ${money(t.adSpend, c)}${t.profitAfterAds === null ? " · ventana parcial" : ""}`}
          tone={t.profitAfterAds === null ? "ink" : t.profitAfterAds < 0 ? "bad" : "good"} />
        <Figure label="Stock en Amazon (FBA)" value={<CountUp value={t.stockUnits} format={int} />} sub={`${money(t.stockValue, c)} a coste aterrizado`} />
        <Figure label="Caja para reponer" value={t.reorderCash > 0 ? money(t.reorderCash, c) : "—"} sub={t.reorderCash > 0 ? "pedido sugerido (lo paga una persona)" : "nada que reponer ahora"} tone={t.reorderCash > 0 ? "bad" : "ink"} />
      </div>
    </div>
  );
}

export function MoneyPanel({ money: m, now }: { money: MoneyBoard; now: number }) {
  const next = m.nextReadAt ? new Date(m.nextReadAt).getTime() - now : null;
  const plan = m.plan;
  const curve = plan?.curve ?? [];
  return (
    <section className="mc-panel mt-3 rounded-[10px] border border-line bg-surface" data-testid="mc-money">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-3.5 py-2">
        <h2 className="font-mono text-[11px] font-medium tracking-[0.14em] text-ink-2 uppercase">Ventas y dinero · en directo</h2>
        <div className="font-mono text-[11px] text-ink-2" data-testid="mc-money-clock">
          {m.lastReadAt ? `última lectura ${when(m.lastReadAt)}` : "aún sin lecturas"}
          {next !== null ? ` · próxima ${next > 0 ? `en ${Math.ceil(next / 60_000)} min` : "en el próximo turno del worker"}` : ""}
          {` · cada ${m.everyMinutes / 60} h`}
        </div>
      </div>
      <div className="grid gap-3 p-3.5 xl:grid-cols-[minmax(0,1fr)_minmax(0,300px)]">
        <div className="flex min-w-0 flex-col gap-3">
          {m.totals.length ? m.totals.map((t) => <Totals key={t.currency} t={t} />) : (
            <p className="text-[12.5px] text-ink-2">Todavía no hay ventas: aparecen aquí en cuanto se sigue un lanzamiento en <Link className="underline" href="/aprendizaje">Aprendizaje</Link> y se leen sus ventas.</p>
          )}
          {m.launches.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-[12px]" data-testid="mc-money-launches">
                <thead>
                  <tr className="border-b border-line text-left whitespace-nowrap font-mono text-[10.5px] tracking-[0.08em] text-ink-2 uppercase">
                    <th className="py-1.5 pr-2 font-medium">Lanzamiento</th>
                    <th className="px-2 font-medium text-right">Ventas</th>
                    <th className="px-2 font-medium text-right">Uds · al día</th>
                    <th className="px-2 font-medium text-right">Desde la anterior</th>
                    <th className="px-2 font-medium text-right">Margen · beneficio</th>
                    <th className="px-2 font-medium text-right">Publicidad · TACoS</th>
                    <th className="pl-2 font-medium">Evolución</th>
                  </tr>
                </thead>
                <tbody>
                  {m.launches.map((l) => {
                    const s = STATE[l.state];
                    const c = l.currency;
                    return (
                      <tr key={l.trackingId} className="border-b border-line/70 align-middle whitespace-nowrap" data-testid="mc-money-launch" data-state={l.state}>
                        <td className="max-w-[220px] py-2 pr-2 whitespace-normal">
                          <div className="flex items-center gap-2">
                            <span className={`size-2 shrink-0 rounded-full ${s.lamp}`} aria-hidden />
                            <Link href={`/productos/${l.productId}`} className="truncate font-medium text-ink hover:underline" title={l.name}>{l.name}</Link>
                          </div>
                          <div className="pl-4 text-[10.5px] text-ink-2">{MP[l.marketplace] ?? l.marketplace} · {s.label}{l.days ? ` · ${l.days} días` : ""}</div>
                          {l.stock ? (
                            <div className="pl-4 text-[10.5px] text-ink-2" data-testid="mc-money-stock"
                              title={`${l.stock.stockoutOn ? `Se agota el ${dayOf(l.stock.stockoutOn)}` : ""}${l.stock.valueAtCost !== null ? ` · vale ${money(l.stock.valueAtCost, l.currency)} a coste` : ""}`}>
                              Stock {int(l.stock.available)} uds{l.stock.coverageDays === null ? "" : ` · ${int(l.stock.coverageDays)} días`}{l.stock.inbound ? ` · +${int(l.stock.inbound)} en camino` : ""}
                            </div>
                          ) : null}
                          {l.problem ? <div className="pl-4 text-[10.5px] text-critical" title={l.problem}>{l.problem.length > 70 ? `${l.problem.slice(0, 69)}…` : l.problem}</div> : null}
                        </td>
                        <td className="px-2 text-right font-mono text-ink">{l.revenue === null ? "—" : <CountUp value={l.revenue} format={(v) => money(v, c)} />}
                          <div className="text-[10.5px] text-ink-2">{l.avgPrice === null ? "" : `${money(l.avgPrice, c, 2)} / ud`}</div></td>
                        <td className="px-2 text-right font-mono text-ink">{l.units === null ? "—" : int(l.units)}
                          <div className="text-[10.5px] text-ink-2">{l.perDay === null ? "" : `${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(l.perDay)} / día`}</div></td>
                        <td className={`px-2 text-right font-mono ${l.since && l.since.revenue > 0 ? "text-good-text" : "text-ink-2"}`}>
                          {l.since ? `+${money(l.since.revenue, c)}` : "—"}
                          <div className="text-[10.5px] text-ink-2">{l.since ? `+${int(l.since.units)} uds en ${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(l.since.hours)} h` : "primera lectura"}</div></td>
                        <td className="px-2 text-right font-mono text-ink">{l.netMargin === null ? "—" : pct(l.netMargin)}
                          <div className={`text-[10.5px] ${l.profitBeforeAds !== null && l.profitBeforeAds < 0 ? "text-critical" : "text-ink-2"}`}>{l.profitBeforeAds === null ? "" : `${money(l.profitBeforeAds, c)} benef.`}</div></td>
                        <td className="px-2 text-right font-mono text-ink">{l.ads?.spend == null ? "—" : money(l.ads.spend, c)}
                          <div className="text-[10.5px] text-ink-2">{l.ads ? `${l.ads.tacos === null ? "TACoS —" : `TACoS ${pct(l.ads.tacos)}`}${l.ads.coversLaunch ? "" : ` · ${l.ads.days} d`}` : "sin conector"}</div></td>
                        <td className="pl-2"><Spark series={l.series} steps={l.steps} currency={c} label={l.name} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>

        <div className="min-w-0 rounded-[8px] border border-line bg-surface-2 p-3" data-testid="mc-money-plan">
          <div className="font-mono text-[10.5px] tracking-[0.12em] text-ink-2 uppercase">Plan de la primera inversión</div>
          {plan ? (
            <>
              <div className="mt-1 truncate text-[12.5px] font-semibold text-ink" title={plan.name}>{plan.name}</div>
              <div className="text-[10.5px] text-ink-2">{plan.status} · calculado {when(plan.at)}</div>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[12px]">
                <dt className="text-ink-2">Producto</dt><dd className="text-right text-ink">{money(plan.productEur, "EUR")}</dd>
                <dt className="text-ink-2">PPC</dt><dd className="text-right text-ink">{money(plan.ppcEur, "EUR")}</dd>
                <dt className="text-ink-2">Lanzamiento</dt><dd className="text-right text-ink">{money(plan.extrasEur, "EUR")}</dd>
                <dt className="border-t border-line pt-1 text-ink">Inversión total</dt><dd className="border-t border-line pt-1 text-right font-semibold text-ink"><CountUp value={plan.totalEur} format={(v) => money(v, "EUR")} /></dd>
                <dt className="text-ink-2">Beneficio base</dt><dd className="text-right text-good-text">{plan.profitBaseEur === null ? "—" : money(plan.profitBaseEur, "EUR")}</dd>
                <dt className="text-ink-2">Conservador</dt><dd className={`text-right ${plan.profitConservativeEur !== null && plan.profitConservativeEur < 0 ? "text-critical" : "text-ink"}`}>{plan.profitConservativeEur === null ? "—" : money(plan.profitConservativeEur, "EUR")}</dd>
                <dt className="text-ink-2">Caja máxima</dt><dd className="text-right text-ink">{plan.peakCashEur === null ? "—" : money(plan.peakCashEur, "EUR")}</dd>
                <dt className="text-ink-2">Se recupera</dt><dd className="text-right text-ink">{plan.paybackDate ? dayOf(plan.paybackDate) : "—"}</dd>
              </dl>
              {curve.length > 1 ? <PlanCurve curve={curve} /> : null}
              <Link href="/director" className="mt-2 inline-block text-[11.5px] text-ink-2 underline-offset-2 hover:text-ink hover:underline">Abrir el plan del Director →</Link>
            </>
          ) : <p className="mt-1 text-[12px] text-ink-2">El Director aún no ha calculado el plan.</p>}
        </div>
      </div>
      {m.notes.length ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-3.5 py-2 text-[11px] text-ink-2" data-testid="mc-money-notes">
          {m.notes.map((n) => <span key={n}>▸ {n}</span>)}
        </div>
      ) : null}
    </section>
  );
}

/** The base scenario's cash, day by day (EUR): down while buying, up while selling; zero line = money back. */
function PlanCurve({ curve }: { curve: Array<{ day: number; cumulativeEur: number }> }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 300, H = 70;
  const ys = curve.map((p) => p.cumulativeEur);
  const max = Math.max(...ys, 0), min = Math.min(...ys, 0);
  const span = Math.max(1, max - min);
  const lastDay = curve[curve.length - 1]!.day || 1;
  const x = (d: number) => (d / lastDay) * W;
  const y = (v: number) => 4 + ((max - v) / span) * (H - 8);
  const d = curve.map((p, i) => `${i ? "L" : "M"}${x(p.day).toFixed(1)},${y(p.cumulativeEur).toFixed(1)}`).join(" ");
  const h = hover === null ? null : curve[hover]!;
  return (
    <div className="relative mt-3">
      <div className="flex justify-between text-[10.5px] text-ink-2"><span>Caja del plan (base)</span><span className="font-mono">{h ? `día ${h.day} · ${money(h.cumulativeEur, "EUR")}` : `día ${lastDay}`}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-[70px] w-full" preserveAspectRatio="none" role="img" aria-label="Caja acumulada del escenario base por día"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const day = ((e.clientX - r.left) / r.width) * lastDay;
          let best = 0;
          curve.forEach((p, i) => { if (Math.abs(p.day - day) < Math.abs(curve[best]!.day - day)) best = i; });
          setHover(best);
        }}>
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="var(--axis)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path d={d} fill="none" stroke="var(--series-1)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {h ? <circle cx={x(h.day)} cy={y(h.cumulativeEur)} r="3" fill="var(--series-1)" stroke="var(--surface)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /> : null}
      </svg>
    </div>
  );
}
