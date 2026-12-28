import Link from "next/link";
import type { MatrixRow } from "@evolvix/ops";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { compact, dateTime, MARKETPLACE_LABEL, money, pct } from "@/lib/format";
import { labView } from "@/lib/laboratorio";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const STATUS: Record<MatrixRow["status"], { text: string; tone: string }> = {
  VIABLE: { text: "Viable", tone: "border-good text-good-text" },
  MARGEN_INSUFICIENTE: { text: "Margen insuficiente", tone: "border-critical text-critical" },
  AMAZON_RETAIL: { text: "Amazon Retail", tone: "border-critical text-critical" },
  SIN_PRESENCIA: { text: "Sin presencia", tone: "text-ink-2" },
  SIN_ECONOMIA: { text: "Faltan costes", tone: "border-warning" },
  SIN_DATOS: { text: "Sin datos", tone: "border-warning" },
  NO_EVALUADO: { text: "Sin medir", tone: "text-ink-2" },
};
const PRESENCE: Record<MatrixRow["presence"], string> = { LISTED: "se vende", NOT_LISTED: "no se vende", OWN_LISTING: "nuestro listing", UNKNOWN: "—" };
const PRICE_SOURCE: Record<string, string> = { BUY_BOX: "Buy Box", OBSERVED: "observado", OUR_PRICE: "nuestro precio" };
const MISSING: Record<string, string> = {
  bsr90dAvg: "BSR medio de 90 días", bsr365dAvg: "BSR medio de 365 días", bsrTrend90: "tendencia BSR 90 d", bsrTrend365: "tendencia BSR 365 d", monthlySales12m: "ventas de 12 meses", ppcConversionRate: "conversión PPC",
  expectedAcos: "ACOS esperado", tiktokTrend30d: "tendencia TikTok 30 d",
};

export default async function LaboratorioPage({ searchParams }: { searchParams: Promise<{ n?: string; p?: string }> }) {
  const sp = await searchParams;
  const { niches, selectedNiche, lab, products, selectedProduct, matrix, demand, watch } = await labView(sp.n, sp.p);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wide text-ink-2">War Room · Pantalla 5</span>
        <h1 className="text-xl font-semibold">Laboratorio Helium 10 &amp; Market Matrix</h1>
        <p className="max-w-3xl text-sm text-ink-2">
          Lo que dicen los exports de Helium 10 de cada nicho (competencia del top 10, Black Box, keywords de Cerebro y Magnet) y cómo se comporta
          un producto en Amazon US y Europa, Walmart y TikTok Shop, con la procedencia de cada cifra.
        </p>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Laboratorio Helium 10</h2>
        <nav className="flex flex-wrap gap-2" aria-label="Nicho">
          {niches.map((n) => (
            <Link key={n.id} href={`/laboratorio?n=${n.id}${selectedProduct ? `&p=${selectedProduct.productId}` : ""}`} data-testid="lab-niche"
              className={cn("rounded-full border border-line px-3 py-1 text-xs hover:bg-surface-2", selectedNiche?.id === n.id && "border-ink bg-surface-2 font-medium")}>
              {n.name} <span className="text-ink-2">· {n.imports}/4 informes</span>
            </Link>
          ))}
        </nav>
        {lab ? <Lab lab={lab} /> : <Card><CardContent className="p-6 text-sm text-ink-2">Crea un nicho y sube sus exports de Helium 10 en «Nichos e importaciones».</CardContent></Card>}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Market Matrix</h2>
        <nav className="flex flex-wrap gap-2" aria-label="Producto">
          {products.map((p) => (
            <Link key={p.productId} href={`/laboratorio?p=${p.productId}${selectedNiche ? `&n=${selectedNiche.id}` : ""}`} data-testid="matrix-product"
              className={cn("rounded-full border border-line px-3 py-1 text-xs hover:bg-surface-2", selectedProduct?.productId === p.productId && "border-ink bg-surface-2 font-medium")}>
              {p.name}{p.study ? <span className="text-ink-2"> · estudio</span> : null}
            </Link>
          ))}
        </nav>
        {matrix && selectedProduct ? <Matrix matrix={matrix} name={selectedProduct.name} productId={selectedProduct.productId} /> : null}
        {demand ? <Demand demand={demand} /> : null}
        {watch && watch.snapshots.length ? <CompetitorWatch watch={watch} /> : null}
      </section>
    </div>
  );
}

type LabData = NonNullable<Awaited<ReturnType<typeof labView>>["lab"]>;

function Lab({ lab }: { lab: LabData }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="h10-slots">
        {lab.slots.map((s) => (
          <Card key={s.report} data-testid="h10-slot" data-active={s.active ? "1" : "0"}>
            <CardContent className="flex flex-col gap-1 p-4 text-xs">
              <div className="flex items-center justify-between"><span className="text-sm font-medium">{s.label}</span>
                {s.active ? <Badge className="border-good text-good-text">activo</Badge> : <Badge className="text-ink-2">sin subir</Badge>}</div>
              <span className="text-ink-2">Responsable: {s.owner.name}</span>
              {s.active ? <span>{s.active.fileName} · {s.active.rowsOk} filas{s.active.rowsRejected ? ` (${s.active.rowsRejected} descartadas)` : ""}{s.active.finishedAt ? ` · ${dateTime(s.active.finishedAt)}` : ""}</span>
                : <span className="text-ink-2">{s.lastError ?? "Súbelo en su casilla del nicho."}</span>}
            </CardContent>
          </Card>
        ))}
      </div>
      <p className="text-xs text-ink-2">
        <Link className="underline" href={`/nichos/${lab.project.id}`}>Abrir el nicho «{lab.project.name}»</Link> para subir o sustituir informes.
        {lab.missing.length ? <> El Gatekeeper pedirá a mano lo que Helium 10 no exporta: {lab.missing.map((m) => MISSING[m] ?? m).join(", ")}.</> : null}
      </p>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card data-testid="h10-competitors">
          <CardHeader>
            <CardTitle>Xray · top 10 por ingresos</CardTitle>
            <CardDescription>{lab.xrayCount} productos en la página 1{lab.top3Share !== null ? ` · el top 3 concentra el ${pct(lab.top3Share)} de los ingresos` : ""}.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table className="text-xs">
              <thead><tr><Th>Producto</Th><Th>Precio</Th><Th>Ventas/mes</Th><Th>Ingresos/mes</Th><Th>Reviews</Th><Th>Vendedor</Th></tr></thead>
              <tbody>
                {lab.competitors.map((c, i) => (
                  <tr key={c.asin ?? i}>
                    <Td className="max-w-64"><div className="truncate font-medium">{c.title ?? c.asin}</div><div className="text-ink-2">{c.brand ?? "—"} · {c.asin}</div></Td>
                    <Td>{c.price !== null ? money(c.price) : "—"}</Td>
                    <Td>{c.monthlySales !== null ? compact(c.monthlySales) : "—"}</Td>
                    <Td>{c.monthlyRevenue !== null ? money(c.monthlyRevenue) : "—"}</Td>
                    <Td>{c.reviews !== null ? compact(c.reviews) : "—"}{c.rating !== null ? ` · ★ ${c.rating}` : ""}</Td>
                    <Td className={c.seller && /^amazon/i.test(c.seller) ? "text-critical" : ""}>{c.seller ?? "—"}{c.fulfillment ? ` · ${c.fulfillment}` : ""}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </CardContent>
        </Card>

        <Card data-testid="h10-keywords">
          <CardHeader>
            <CardTitle>Keywords · Cerebro + Magnet</CardTitle>
            <CardDescription>Las 20 con más volumen de búsqueda; CPC sugerido de Helium 10. El Agente Listing las reparte entre título, bullets y backend.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {lab.keywords.length ? (
              <Table className="text-xs">
                <thead><tr><Th>Keyword</Th><Th>Volumen</Th><Th>CPC</Th><Th>Competidores</Th><Th>Fuente</Th></tr></thead>
                <tbody>
                  {lab.keywords.map((k) => (
                    <tr key={k.keyword} data-testid="h10-keyword">
                      <Td className="font-medium">{k.keyword}</Td><Td>{compact(k.searchVolume)}</Td><Td>{money(k.cpc)}</Td>
                      <Td>{k.competingProducts !== undefined ? compact(k.competingProducts) : "—"}</Td><Td className="text-ink-2">{k.sources.join(" + ")}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : <p className="text-sm text-ink-2">Sin keywords: sube Cerebro o Magnet en el nicho.</p>}
          </CardContent>
        </Card>
      </div>

      {lab.blackBox.length ? (
        <Card data-testid="h10-blackbox">
          <CardHeader><CardTitle>Black Box · oportunidades del nicho</CardTitle><CardDescription>Productos filtrados por ingresos, reviews y precio, de más a menos ingresos.</CardDescription></CardHeader>
          <CardContent className="overflow-x-auto">
            <Table className="text-xs">
              <thead><tr><Th>Producto</Th><Th>Precio</Th><Th>Ventas/mes</Th><Th>Ingresos/mes</Th><Th>Reviews</Th><Th>Tendencia 90 d</Th></tr></thead>
              <tbody>
                {lab.blackBox.map((b, i) => (
                  <tr key={b.asin ?? i}>
                    <Td className="max-w-80"><div className="truncate font-medium">{b.title ?? b.asin}</div><div className="text-ink-2">{b.brand ?? "—"} · {b.asin}</div></Td>
                    <Td>{b.price !== null ? money(b.price) : "—"}</Td><Td>{b.monthlySales !== null ? compact(b.monthlySales) : "—"}</Td>
                    <Td>{b.monthlyRevenue !== null ? money(b.monthlyRevenue) : "—"}</Td><Td>{b.reviews !== null ? compact(b.reviews) : "—"}</Td>
                    <Td className={b.salesTrend90d !== null && b.salesTrend90d < 0 ? "text-critical" : ""}>{b.salesTrend90d !== null ? pct(b.salesTrend90d) : "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

/** Mejora 5 · Top competitors across the niche's Xray uploads: first and last value of price, BSR and reviews. */
function CompetitorWatch({ watch }: { watch: NonNullable<Awaited<ReturnType<typeof labView>>["watch"]> }) {
  const delta = (a: number | null | undefined, b: number | null | undefined) => (a && b ? `${b >= a ? "+" : ""}${Math.round(((b - a) / a) * 100)} %` : "");
  const top = watch.series.filter((x) => x.inTop);
  return (
    <Card data-testid="competitor-watch" data-snapshots={watch.snapshots.length}>
      <CardHeader>
        <CardTitle>Vigilancia de competidores</CardTitle>
        <CardDescription>
          Top {top.length} por ingresos en {watch.snapshots.length} export(s) de Xray
          {watch.snapshots.length > 1 ? ` (del ${dateTime(watch.snapshots[0]!.at)} al ${dateTime(watch.snapshots.at(-1)!.at)})` : " · la comparación empieza con el siguiente export"}.
          Cada export nuevo avisa de nuevos competidores, bajadas de precio, avalanchas de reseñas y saltos de BSR · {watch.policyVersion}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <thead><tr><Th>#</Th><Th>Competidor</Th><Th>Precio</Th><Th>BSR</Th><Th>Reseñas</Th><Th>Uds/mes</Th></tr></thead>
          <tbody>
            {top.map((c) => {
              const first = c.points[0]; const last = c.points.at(-1);
              return (
                <tr key={c.asin} data-testid="competitor-row" data-new={c.points.length === 1 && watch.snapshots.length > 1 ? "1" : "0"}>
                  <Td>{last?.rank ?? "—"}</Td>
                  <Td><div className="font-medium">{c.brand ?? "—"}</div><div className="text-xs text-ink-2">{c.asin}{c.points.length === 1 && watch.snapshots.length > 1 ? " · nuevo" : ""}</div></Td>
                  <Td>{last?.price != null ? last.price.toFixed(2) : "—"} <span className="text-xs text-ink-2">{delta(first?.price, last?.price)}</span></Td>
                  <Td>{last?.bsr ?? "—"} <span className="text-xs text-ink-2">{delta(first?.bsr, last?.bsr)}</span></Td>
                  <Td>{last?.reviews ?? "—"} <span className="text-xs text-ink-2">{delta(first?.reviews, last?.reviews)}</span></Td>
                  <Td>{last?.monthlySales ?? "—"}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </CardContent>
    </Card>
  );
}

const DEMAND: Record<string, { text: string; tone: string }> = {
  CONSISTENT: { text: "Coincide con Helium 10", tone: "border-good text-good-text" },
  DIVERGENT: { text: "Difiere de Helium 10", tone: "border-warning" },
  NO_BSR: { text: "Sin BSR reciente", tone: "text-ink-2" },
  NO_CURVE: { text: "Xray insuficiente", tone: "text-ink-2" },
  NO_HELIUM10: { text: "Sin Helium 10", tone: "text-ink-2" },
};

/** Mejora 4 · Second demand source: SP-API BSR through the niche's own Xray curve (estimated) vs Helium 10. */
function Demand({ demand: d }: { demand: NonNullable<Awaited<ReturnType<typeof labView>>["demand"]> }) {
  const s = DEMAND[d.status] ?? { text: d.status, tone: "" };
  return (
    <Card data-testid="demand-check" data-status={d.status}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">Segunda fuente de demanda <Badge className={s.tone}>{s.text}</Badge></CardTitle>
        <CardDescription>
          BSR de SP-API (sincronización cada 6 h) convertido en unidades con la curva del propio Xray del nicho. Es una estimación: informa, no
          cambia la evaluación · {d.policyVersion}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        <div className="grid gap-3 sm:grid-cols-4">
          <div><div className="text-xs text-ink-2">Helium 10 (top 10)</div><div className="text-lg font-semibold">{d.helium10Units ?? "—"} uds/mes</div></div>
          <div><div className="text-xs text-ink-2">BSR {d.marketplace ? MARKETPLACE_LABEL[d.marketplace as keyof typeof MARKETPLACE_LABEL] ?? d.marketplace : ""}</div><div className="text-lg font-semibold">{d.bsr ?? "—"}</div></div>
          <div><div className="text-xs text-ink-2">Estimado por BSR</div><div className="text-lg font-semibold" data-testid="demand-estimate">{d.estimatedUnits !== null ? `~${d.estimatedUnits} uds/mes` : "—"}</div></div>
          <div><div className="text-xs text-ink-2">Curva del Xray</div><div className="text-lg font-semibold">{d.curve ? `R² ${d.curve.r2.toFixed(2)} · ${d.curve.points} filas` : "—"}</div></div>
        </div>
        <p className="text-ink-2" data-testid="demand-detail">{d.detail}</p>
      </CardContent>
    </Card>
  );
}

function Matrix({ matrix, name, productId }: { matrix: NonNullable<Awaited<ReturnType<typeof labView>>["matrix"]>; name: string; productId: string }) {
  const s = matrix.summary;
  return (
    <Card data-testid="market-matrix">
      <CardHeader>
        <CardTitle>{name}</CardTitle>
        <CardDescription>
          {s.viable} de {s.measured} marketplaces medidos son viables{s.best ? ` · mejor: ${MARKETPLACE_LABEL[s.best.marketplace]} (margen ${pct(s.best.netMargin)})` : ""}.
          {" "}{s.byChannel.map((c) => `${c.channel} ${c.viable}/${c.total}`).join(" · ")}.
          {matrix.studyAt ? ` Estudio Amazon del ${dateTime(matrix.studyAt)}.` : " Sin estudio de Amazon todavía."}
          {" "}<Link className="underline" href={`/productos/${productId}`}>Ver el estudio completo</Link>.
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table className="text-xs">
          <thead><tr><Th>Marketplace</Th><Th>Presencia</Th><Th>Precio</Th><Th>Competencia</Th><Th>Tarifas</Th><Th>Margen · ROI</Th><Th>ACOS equilibrio</Th><Th>Estado</Th></tr></thead>
          <tbody>
            {matrix.rows.map((r) => (
              <tr key={r.marketplace} data-testid="matrix-row" data-marketplace={r.marketplace} data-status={r.status}>
                <Td><div className="font-medium">{MARKETPLACE_LABEL[r.marketplace] ?? r.marketplace}</div><div className="text-ink-2">{r.channel} · {r.region}</div></Td>
                <Td>{PRESENCE[r.presence]}{r.amazonRetail ? <Badge className="ml-1 border-critical text-critical">Amazon Retail</Badge> : null}</Td>
                <Td>{r.price !== null ? <>{money(r.price, r.currency)}<div className="text-ink-2">{PRICE_SOURCE[r.priceSource ?? ""] ?? ""}</div></> : "—"}</Td>
                <Td>{[r.offers !== null ? `${r.offers} ofertas` : null, r.bsr !== null ? `BSR ${compact(r.bsr)}` : null, r.reviews !== null ? `${compact(r.reviews)} reviews` : null].filter(Boolean).join(" · ") || "—"}</Td>
                <Td>{r.fees ? <>{r.fees.total !== null ? money(r.fees.total, r.currency) : ""}<div className="text-ink-2">{r.fees.source}{r.fees.estimated ? " · estimada" : ""}</div></> : "—"}</Td>
                <Td>{r.economics ? <>{pct(r.economics.netMargin)} · {pct(r.economics.roi, 0)}<div className="text-ink-2">{r.economics.basis === "STUDY" ? "a precio de mercado" : "evaluación, a nuestro precio"}</div></> : "—"}</Td>
                <Td>{r.economics ? pct(r.economics.breakEvenAcos) : "—"}</Td>
                <Td><Badge className={STATUS[r.status].tone}>{STATUS[r.status].text}</Badge>{r.notes.length ? <div className="mt-1 max-w-56 text-ink-2">{r.notes[0]}</div> : null}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </CardContent>
    </Card>
  );
}
