import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { getDirector } from "@/lib/director";
import { currentMarket } from "@/lib/market";
import { MarketScope } from "@/components/market-scope";
import { RigorCard } from "../rigor-card";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";

const n = (x: number) => String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const eur = (x: number) => `${x < 0 ? "−" : ""}${n(Math.abs(x))} €`;
const money = (x: number, c: string) => `${x.toFixed(2).replace(".", ",")} ${c}`;
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const STANCE = {
  A_FAVOR: { label: "A favor", cls: "border-good text-good-text" },
  VIGILAR: { label: "Vigilar", cls: "border-warning" },
  EN_CONTRA: { label: "En contra", cls: "border-critical text-critical" },
} as const;

export default async function DossierPage() {
  const market = await currentMarket();
  const r = await getDirector().dossier(market.space.key);
  if (!r) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="flex items-center gap-2 text-xl font-semibold"><FileText aria-hidden className="size-5" />Informe del nicho</h1>
        <MarketScope market={market} />
        <p className="text-sm text-ink-2">El Director aún no ha elegido producto: no hay nicho que explicar. Vuelve a <Link className="underline" href="/director">Director</Link>.</p>
      </div>
    );
  }
  const d = r.dossier;
  const p = d.product;
  const mk = d.market;
  return (
    <div className="flex flex-col gap-6" data-testid="dossier">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/director" className="inline-flex items-center gap-1 text-xs text-ink-2 hover:underline print:hidden"><ArrowLeft aria-hidden className="size-3" />Director de Proyecto</Link>
          <h1 className="flex items-center gap-2 text-xl font-semibold" data-testid="dossier-title"><FileText aria-hidden className="size-5" />{d.title}</h1>
          <div className="my-1 print:hidden"><MarketScope market={market} /></div>
          <p className="text-xs text-ink-2">
            {p.niche ? <>Nicho <Link className="underline" href={`/nichos/${p.niche.projectId}`}>{p.niche.name}</Link> · </> : null}
            {p.category} · {p.marketplace}{p.asin ? ` · ASIN ${p.asin}` : ""} · plan del {d.date} · {d.policyVersion}{d.mode === "SANDBOX" ? " · SANDBOX (datos de demostración)" : ""}
          </p>
        </div>
        <PrintButton />
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 pt-5 sm:flex-row">
          <div className="flex shrink-0 gap-2" data-testid="dossier-photos">
            {p.images.length ? p.images.slice(0, 3).map((i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i.url} src={i.url} alt={`${p.name} · ${i.variant}`} className="size-32 rounded-md border border-line bg-white object-contain" />
            )) : <div className="flex size-32 items-center justify-center rounded-md border border-dashed border-line p-2 text-center text-xs text-ink-2">Sin fotos del producto</div>}
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{d.headline}</p>
            <div className="flex flex-wrap gap-2 text-xs">
              {p.verdict ? <Badge>Gatekeeper {p.verdict} · {p.totalScore?.toFixed(1).replace(".", ",")}/100</Badge> : null}
              {p.price !== null ? <Badge>Precio del plan {money(p.price, p.currency)}</Badge> : null}
              {d.numbers ? <Badge>Lote {n(d.numbers.lotUnits)} uds · inversión {eur(d.numbers.investmentEur)}</Badge> : null}
            </div>
            <p className="text-xs text-ink-2">Fotos: {p.imagesSource}</p>
          </div>
        </CardContent>
      </Card>

      <Card data-testid="dossier-why">
        <CardHeader>
          <CardTitle>Por qué este nicho</CardTitle>
          <CardDescription>{d.why.counts.A_FAVOR} métricas a favor, {d.why.counts.VIGILAR} a vigilar y {d.why.counts.EN_CONTRA} en contra en la evaluación de 12 puntos (de más a menos peso).</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <ul className="list-disc space-y-1 pl-5 text-sm">{d.why.summary.map((x) => <li key={x}>{x}</li>)}</ul>
          {d.why.metrics.length ? (
            <Table>
              <thead><tr><Th>Métrica</Th><Th>Peso</Th><Th>Nota</Th><Th>Lectura</Th><Th>Por qué</Th></tr></thead>
              <tbody>{d.why.metrics.map((m) => (
                <tr key={m.id}>
                  <Td>{m.label}</Td><Td>{m.weight}</Td><Td className="tabular-nums">{m.score.toFixed(2).replace(".", ",")}</Td>
                  <Td className="whitespace-nowrap"><Badge className={STANCE[m.stance].cls}>{STANCE[m.stance].label}</Badge>{m.dataComplete ? null : <span className="ml-1 text-xs text-ink-2">faltan datos</span>}</Td>
                  <Td className="text-xs text-ink-2">{m.explanation}</Td>
                </tr>
              ))}</tbody>
            </Table>
          ) : null}
        </CardContent>
      </Card>

      <Card data-testid="dossier-market">
        <CardHeader>
          <CardTitle>El mercado en números</CardTitle>
          <CardDescription>{mk ? mk.source : d.marketMissing}</CardDescription>
        </CardHeader>
        {mk ? (
          <CardContent className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-md border border-line p-3"><p className="text-xs text-ink-2">Facturación de la primera página</p><p className="text-lg font-semibold">{n(mk.revenueTop)} {mk.currency}/mes</p><p className="text-xs text-ink-2">{n(mk.unitsTop)} uds · {mk.sellers} vendedores</p></div>
              <div className="rounded-md border border-line p-3"><p className="text-xs text-ink-2">Banda de precio</p><p className="text-lg font-semibold">{money(mk.price.median, mk.currency)}</p><p className="text-xs text-ink-2">de {money(mk.price.min, mk.currency)} a {money(mk.price.max, mk.currency)}</p></div>
              <div className="rounded-md border border-line p-3"><p className="text-xs text-ink-2">Cuota del top 3</p><p className="text-lg font-semibold">{pct(mk.top3Share)}</p><p className="text-xs text-ink-2">{mk.newcomers} con &lt; 100 reseñas · mediana {n(mk.medianReviews)}</p></div>
              <div className="rounded-md border border-line p-3"><p className="text-xs text-ink-2">Búsquedas (top {mk.keywords.count} keywords)</p><p className="text-lg font-semibold">{n(mk.keywords.searchVolume)}/mes</p><p className="text-xs text-ink-2">CPC mediano {mk.keywords.medianCpc !== null ? money(mk.keywords.medianCpc, mk.currency) : "—"}</p></div>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-sm">{mk.readings.map((x) => <li key={x}>{x}</li>)}</ul>
          </CardContent>
        ) : null}
      </Card>

      <Card data-testid="dossier-competitors">
        <CardHeader>
          <CardTitle>La competencia de la primera página</CardTitle>
          <CardDescription>Orgánicos por facturación (sin patrocinados). Fotos: {d.competitorImagesNote}.</CardDescription>
        </CardHeader>
        <CardContent>
          {d.competitors.length ? (
            <Table>
              <thead><tr><Th>#</Th><Th>Foto</Th><Th>Producto</Th><Th>Precio</Th><Th>Uds/mes</Th><Th>Cuota</Th><Th>Reseñas</Th><Th>BSR</Th></tr></thead>
              <tbody>{d.competitors.map((c) => (
                <tr key={c.asin} data-testid="dossier-competitor">
                  <Td>{c.rank}</Td>
                  <Td>{c.image
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={c.image} alt={c.title ?? c.asin} className="size-12 rounded border border-line bg-white object-contain" />
                    : <div className="flex size-12 items-center justify-center rounded border border-dashed border-line text-[10px] text-ink-2">sin foto</div>}</Td>
                  <Td><p className="text-sm">{c.title ?? c.asin}</p><p className="text-xs text-ink-2">{c.brand ? `${c.brand} · ` : ""}{c.asin}{c.newcomer ? " · recién llegado" : ""}</p></Td>
                  <Td className="tabular-nums">{money(c.price, p.currency)}</Td><Td className="tabular-nums">{n(c.monthlySales)}</Td><Td className="tabular-nums">{pct(c.revenueShare)}</Td>
                  <Td className="tabular-nums">{n(c.reviews)} · {c.rating.toFixed(1).replace(".", ",")}★</Td><Td className="tabular-nums">{c.bsr !== null ? n(c.bsr) : "—"}</Td>
                </tr>
              ))}</tbody>
            </Table>
          ) : <p className="text-sm text-ink-2">{d.marketMissing}</p>}
        </CardContent>
      </Card>

      <Card data-testid="dossier-opportunity">
        <CardHeader><CardTitle>El hueco que dejan las reseñas</CardTitle><CardDescription>{d.opportunity.note}</CardDescription></CardHeader>
        {d.opportunity.defects.length ? (
          <CardContent>
            <Table>
              <thead><tr><Th>Defecto en las reseñas 1-3★</Th><Th>Peso</Th><Th>Qué hacemos</Th></tr></thead>
              <tbody>{d.opportunity.defects.map((x) => <tr key={x.theme}><Td>{x.theme}</Td><Td>{pct(x.share)}</Td><Td className="text-sm">{x.action}</Td></tr>)}</tbody>
            </Table>
          </CardContent>
        ) : null}
      </Card>

      {d.numbers ? (
        <Card data-testid="dossier-numbers">
          <CardHeader><CardTitle>Los números del plan</CardTitle><CardDescription>Beneficio tras PPC por escenario, antes de impuestos.</CardDescription></CardHeader>
          <CardContent>
            <Table>
              <thead><tr><Th>Escenario</Th><Th>Beneficio</Th><Th>ROI</Th><Th>Caja de vuelta</Th></tr></thead>
              <tbody>{d.numbers.scenarios.map((s) => <tr key={s.key}><Td>{s.label}</Td><Td className="tabular-nums">{eur(s.profitEur)}</Td><Td className="tabular-nums">{pct(s.roi)}</Td><Td>{s.paybackDate ?? "fuera del horizonte"}</Td></tr>)}</tbody>
            </Table>
          </CardContent>
        </Card>
      ) : null}
      {d.numbers?.rigor ? <RigorCard rigor={d.numbers.rigor} /> : null}

      <Card data-testid="dossier-brands">
        <CardHeader><CardTitle>Marcas y sub-nichos creados</CardTitle><CardDescription>{d.brands.note}{d.brands.date ? ` Arquitecto de marcas del ${d.brands.date}.` : ""}</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-3">
          {[...d.brands.own, ...d.brands.sectorOthers].map((b) => (
            <div key={b.codename} className="rounded-md border border-line p-3" data-testid="dossier-brand">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{b.codename}</span>
                <Badge className={b.status === "PROPUESTA" ? "border-good text-good-text" : "border-warning"}>{b.status === "PROPUESTA" ? "Propuesta" : "En observación"}</Badge>
                <span className="text-xs text-ink-2">{b.sector} · media {b.avgScore.toFixed(1).replace(".", ",")}{b.priceBand ? ` · ${money(b.priceBand.min, b.priceBand.currency)}–${money(b.priceBand.max, b.priceBand.currency)}` : ""}</span>
              </div>
              <p className="mt-1 text-sm">Sub-nichos: {b.subNiches.map((s) => `${s.label} (${s.products.join(", ")})`).join(" · ") || "—"}</p>
              {b.positioning.length ? <p className="text-xs text-ink-2">Posicionamiento: {b.positioning.join(" · ")}</p> : null}
              {b.missing.length ? <p className="text-xs text-ink-2">Le falta: {b.missing.join(" · ")}</p> : null}
              {b.gaps.length ? <p className="text-xs text-ink-2">Dónde crecer: {b.gaps.join(" · ")}</p> : null}
              {b.humanSteps.length ? <p className="text-xs text-ink-2">Lo hace una persona: {b.humanSteps.join(" · ")}</p> : null}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card data-testid="dossier-others">
        <CardHeader><CardTitle>Por qué no los otros</CardTitle></CardHeader>
        <CardContent>
          {d.others.alternatives.length || d.others.skipped.length ? (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {d.others.alternatives.map((a) => <li key={a.productId}><span className="font-medium">{a.name}</span>: {a.reason}</li>)}
              {d.others.skipped.map((a) => <li key={a.productId}><span className="font-medium">{a.name}</span>: {a.reason}</li>)}
            </ul>
          ) : <p className="text-sm text-ink-2">No había otro candidato que planificar.</p>}
        </CardContent>
      </Card>

      <Card data-testid="dossier-risks">
        <CardHeader><CardTitle>Riesgos y condiciones</CardTitle><CardDescription>{d.honesty}</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-3">
          <ul className="list-disc space-y-1 pl-5 text-sm">{d.risks.map((x) => <li key={x}>{x}</li>)}</ul>
          <div>
            <p className="text-xs font-medium">Fuentes</p>
            <ul className="list-disc pl-5 text-xs text-ink-2">{d.sources.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
