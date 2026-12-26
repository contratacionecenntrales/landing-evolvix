import Link from "next/link";
import { notFound } from "next/navigation";
import { MARKETPLACE_PROFILES, SANDBOX_FX, SILICONE_CONTAINERS, type MarketplaceId } from "@evolvix/gatekeeper";
import { RankedBars } from "@/components/charts/ranked-bars";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Table, Td, Th } from "@/components/ui/table";
import { VerdictBadge } from "@/components/verdict-badge";
import { ATTRIBUTE_FIELDS, extraMarketplaces, marketFormValues, needsFulfillmentFee } from "@/lib/candidate-form";
import { compact, int, MARKETPLACE_LABEL, money, pct } from "@/lib/format";
import { getNicheView } from "@/lib/niche";
import { radarPrefill } from "@/lib/swarm";
import { updateBrandsAction } from "../actions";
import { EvaluateForm, type FormDefaults } from "./evaluate-form";
import { UploadSlot } from "./upload-slot";
import { currentMarket, inMarket } from "@/lib/market";

export const dynamic = "force-dynamic";

const SIGNAL_LABELS: Record<string, string> = {
  monthlyUnits: "Unidades/mes (top 10)", competitors: "Competidores página 1", keywords: "Keywords y CPC",
  bsr90dAvg: "BSR medio 90 d", bsr365dAvg: "BSR medio 365 d", monthlySales12m: "Ventas 12 meses",
  ppcConversionRate: "Conversión PPC",
};

export default async function NichePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ prefill?: string }> }) {
  const { id } = await params;
  const { prefill } = await searchParams;
  const view = await getNicheView(id);
  if (!view) notFound();
  if (!inMarket((await currentMarket()).space, view.project.marketplace)) notFound();
  const { project, slots, rows, build, suggestions } = view;
  const marketplace = project.marketplace as MarketplaceId;
  const currency = MARKETPLACE_PROFILES[marketplace].currency;

  const competitors = build.signals.competitors ?? [];
  const keywords = build.signals.keywords ?? [];
  const blackBox = [...(rows.BLACK_BOX ?? [])].sort((a, b) => Number(b.data.monthlyRevenue) - Number(a.data.monthlyRevenue));
  const xrayByAsin = new Map((rows.XRAY ?? []).map((r) => [String(r.data.asin), r.data]));

  // Radar → «Enviar a validación de 12 puntos»: what the swarm knows on top of the niche defaults
  const radar = await radarPrefill(prefill).catch(() => null);
  const defaults = { ...formDefaults(project.name, suggestions.category), ...(radar?.values ?? {}) };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <Link href="/nichos" className="text-xs text-ink-2 hover:underline">← Nichos</Link>
          <h1 className="text-xl font-semibold">{project.name}</h1>
          <p className="text-sm text-ink-2">{MARKETPLACE_LABEL[marketplace]} · {project.products.length} producto(s) evaluado(s)</p>
        </div>
      </header>

      {radar ? (
        <Card className="border-accent">
          <CardHeader>
            <CardTitle>Prerrellenado desde el Radar Viral &amp; Ad Spy</CardTitle>
            <CardDescription>
              «{radar.opportunity.name}» (puntuación del enjambre {Math.round(radar.opportunity.score * 100)}).{" "}
              <Link href={`/radar?mission=${radar.missionId}`} className="underline">Volver al Radar</Link>
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-1 text-sm">
            <p>
              El formulario trae lo que el enjambre sabe: {Object.keys(radar.values).length} campos
              {radar.offer ? <> (medidas, peso, coste y MOQ de la oferta de {radar.offer.supplierName})</> : null}.
              Flete, aranceles, devoluciones e historial de BSR quedan vacíos: complétalos a mano.
            </p>
            {!build.signals.competitors ? (
              <p className="text-ink-2">Para evaluar, sube el export de Xray de la búsqueda principal en Amazon US: el Gatekeeper necesita la demanda y la competencia de la página 1.</p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <section aria-labelledby="uploads" className="flex flex-col gap-3">
        <h2 id="uploads" className="text-sm font-semibold">Exportaciones de Helium 10 — cada archivo a su responsable</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {slots.map((s) => (
            <UploadSlot key={s.report} projectId={project.id} report={s.report} label={s.label} description={s.description}
              owner={{ name: s.owner.name, role: s.owner.role }} active={s.active} lastError={s.lastError} />
          ))}
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Cobertura de datos para el Gatekeeper</CardTitle>
          <CardDescription>Lo que aportan las exportaciones y lo que falta por introducir a mano en el formulario de evaluación.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <thead><tr><Th>Señal</Th><Th>Estado</Th><Th>Fuente / valor</Th></tr></thead>
            <tbody>
              {Object.entries(SIGNAL_LABELS).map(([k, label]) => {
                const source = build.provenance[k as keyof typeof build.provenance];
                return (
                  <tr key={k}>
                    <Td>{label}</Td>
                    <Td>{source ? "● Cubierto" : "○ Manual"}</Td>
                    <Td className="text-ink-2">
                      {source ?? "Introducir en el formulario"}
                      {k === "monthlyUnits" && build.signals.monthlyUnits !== undefined ? ` · ${int(build.signals.monthlyUnits)} uds/mes` : ""}
                      {k === "keywords" && keywords.length ? ` · ${keywords.length} keywords` : ""}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          {build.notes.length ? <ul className="mt-3 list-disc pl-5 text-xs text-ink-2">{build.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
          <form action={updateBrandsAction.bind(null, project.id)} className="mt-4 flex flex-col gap-2 md:flex-row md:items-end">
            <label className="flex flex-1 flex-col gap-1 text-xs font-medium text-ink-2">Marcas establecidas (afectan a la métrica 2)
              <Textarea name="brands" defaultValue={project.establishedBrands.join(", ")} className="min-h-10" />
            </label>
            <Button type="submit" variant="outline" size="sm">Guardar marcas</Button>
          </form>
        </CardContent>
      </Card>

      {competitors.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Competencia página 1 (Xray) — ingresos mensuales</CardTitle>
            <CardDescription>Top {competitors.length} por ingresos; resultados patrocinados excluidos. Agente Hunter.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <RankedBars ariaLabel="Ingresos mensuales por competidor" format="money"
              data={competitors.map((c) => {
                const x = xrayByAsin.get(c.asin ?? "");
                return { label: `${x?.brand ?? c.asin}`, value: c.monthlyRevenue, detail: `${c.asin} · ${int(c.reviews)} reviews` };
              })} />
            <Table>
              <thead><tr><Th>ASIN</Th><Th>Marca</Th><Th className="text-right">Precio</Th><Th className="text-right">Ventas/mes</Th>
                <Th className="text-right">Ingresos/mes</Th><Th className="text-right">Reviews</Th><Th className="text-right">Rating</Th><Th>Señales</Th></tr></thead>
              <tbody>
                {competitors.map((c) => {
                  const x = xrayByAsin.get(c.asin ?? "");
                  return (
                    <tr key={c.asin}>
                      <Td className="font-mono text-xs">{c.asin}</Td><Td>{String(x?.brand ?? "—")}</Td>
                      <Td className="tabular text-right">{money(c.price, currency)}</Td>
                      <Td className="tabular text-right">{int(Number(x?.monthlySales ?? 0))}</Td>
                      <Td className="tabular text-right">{money(c.monthlyRevenue, currency)}</Td>
                      <Td className="tabular text-right">{int(c.reviews)}</Td>
                      <Td className="tabular text-right">{c.rating.toFixed(1)}</Td>
                      <Td className="text-xs text-ink-2">{[c.isAmazonRetail && "Amazon Retail", c.isEstablishedBrand && "Marca establecida"].filter(Boolean).join(" · ") || "—"}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      {keywords.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Keywords (Cerebro + Magnet) — volumen de búsqueda mensual</CardTitle>
            <CardDescription>Volumen máximo entre fuentes; puja sugerida de Cerebro con prioridad. Agente Listing.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <RankedBars ariaLabel="Volumen de búsqueda por keyword" format="int"
              data={keywords.slice(0, 12).map((k) => ({ label: k.keyword, value: k.searchVolume, detail: k.cpc ? `CPC sugerido ${money(k.cpc, currency)}` : "Sin puja sugerida" }))} />
            <Table>
              <thead><tr><Th>Keyword</Th><Th className="text-right">Volumen</Th><Th className="text-right">CPC sugerido</Th></tr></thead>
              <tbody>
                {keywords.map((k) => (
                  <tr key={k.keyword}><Td>{k.keyword}</Td><Td className="tabular text-right">{int(k.searchVolume)}</Td>
                    <Td className="tabular text-right">{k.cpc ? money(k.cpc, currency) : "—"}</Td></tr>
                ))}
              </tbody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      {blackBox.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Oportunidades (Black Box)</CardTitle>
            <CardDescription>Candidatos detectados por el Agente Hunter, ordenados por ingresos. Evalúa los que te interesen con el formulario.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <thead><tr><Th>Producto</Th><Th className="text-right">Precio</Th><Th className="text-right">Ingresos/mes</Th>
                <Th className="text-right">Reviews</Th><Th>Size tier</Th><Th className="text-right">Tendencia ventas 90 d</Th></tr></thead>
              <tbody>
                {blackBox.map((r) => (
                  <tr key={String(r.data.asin)}>
                    <Td><div className="font-medium">{String(r.data.title ?? r.data.asin)}</div><div className="font-mono text-xs text-ink-2">{String(r.data.asin)} · {String(r.data.brand ?? "")}</div></Td>
                    <Td className="tabular text-right">{money(Number(r.data.price), currency)}</Td>
                    <Td className="tabular text-right">{compact(Number(r.data.monthlyRevenue))}</Td>
                    <Td className="tabular text-right">{int(Number(r.data.reviews))}</Td>
                    <Td>{String(r.data.sizeTier ?? "—")}</Td>
                    <Td className="tabular text-right">{r.data.salesTrend90d === null ? "—" : pct(Number(r.data.salesTrend90d), 0)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      {project.products.length > 0 ? (
        <Card>
          <CardHeader><CardTitle>Productos evaluados en este nicho</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {project.products.map((p) => {
              const e = p.evaluations[0];
              return e ? (
                <Link key={p.id} href={`/evaluaciones/${e.id}`} className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-surface-2">
                  <span>{p.name}</span>
                  <span className="flex items-center gap-3"><span className="tabular text-sm">{Number(e.totalScore).toFixed(2)}</span><VerdictBadge verdict={e.verdict} /></span>
                </Link>
              ) : null;
            })}
          </CardContent>
        </Card>
      ) : null}

      <Card id="evaluar">
        <CardHeader>
          <CardTitle>Evaluar un producto con el 12-Point Gatekeeper</CardTitle>
          <CardDescription>Combina las señales importadas con tu escandallo. Ningún valor se inventa: lo que no indiques se marca como dato faltante o supuesto.</CardDescription>
        </CardHeader>
        <CardContent>
          <EvaluateForm
            projectId={project.id}
            marketplaceLabel={MARKETPLACE_LABEL[marketplace] ?? marketplace}
            currency={currency}
            needsFulfillmentFee={needsFulfillmentFee(marketplace)}
            extraMarkets={extraMarketplaces(marketplace).map((g) => ({
              region: g.region,
              markets: g.marketplaces.map((m) => {
                const p = MARKETPLACE_PROFILES[m];
                return { id: m, label: MARKETPLACE_LABEL[m] ?? m, currency: p.currency, region: p.region, needsFulfillment: needsFulfillmentFee(m), tiktok: p.channel === "TIKTOK", vatIncluded: p.vatRate > 0 };
              }),
            }))}
            attributes={ATTRIBUTE_FIELDS.map(([k, l]) => [k, l])}
            defaults={defaults}
            hints={{ medianPrice: suggestions.medianPrice ? money(suggestions.medianPrice, currency) : null }}
            blocked={build.signals.competitors ? null : "Sube primero el export de Xray: el Agente Hunter lo necesita para la demanda y la competencia."}
          />
        </CardContent>
      </Card>
    </div>
  );
}

/** Structural defaults (FX, insurance…); the SANDBOX niche is pre-filled with its fixture candidate. */
function formDefaults(projectName: string, category: string): FormDefaults {
  const base: FormDefaults = {
    category, originCountry: "CN", incoterm: "FOB", freightMode: "SEA_LCL", insuranceRate: "0.4",
    fxEUR: String(SANDBOX_FX.EUR), fxGBP: String(SANDBOX_FX.GBP), fxCNY: String(SANDBOX_FX.CNY), patentRisk: "NONE",
  };
  if (!projectName.includes("SANDBOX")) return base;
  const c = SILICONE_CONTAINERS;
  const m = c.markets[0]!;
  const f = c.sourcing.freight!;
  const p100 = (x: number) => String(Math.round(x * 10000) / 100);
  return {
    ...base,
    name: c.product.name, category: c.product.category,
    lengthCm: String(c.product.dimensions.lengthCm), widthCm: String(c.product.dimensions.widthCm),
    heightCm: String(c.product.dimensions.heightCm), weightKg: String(c.product.dimensions.weightKg),
    ...Object.fromEntries(Object.entries(c.product.attributes).filter(([, v]) => v).map(([k]) => [`attr_${k}`, "on"])),
    unitCost: String(c.sourcing.unitCost), moq: String(c.sourcing.moq), unitsPerShipment: String(c.sourcing.unitsPerShipment),
    manufacturingDays: String(c.sourcing.manufacturingDays), prepCostPerUnit: String(c.sourcing.prepCostPerUnit),
    freightMode: f.mode, freightRate: String(f.ratePerCbm), transitDays: String(f.transitDays),
    fixedCostPerShipment: String(f.fixedCostPerShipment), insuranceRate: p100(f.insuranceRate),
    sellingPrice: String(m.sellingPrice), dutyRate: p100(m.dutyRate), additionalTariffRate: p100(m.additionalTariffRate),
    returnRate: p100(m.returnRate), unsellableReturnShare: p100(m.unsellableReturnShare),
    avgMonthsInStorage: String(m.avgMonthsInStorage), inboundFeePerUnit: String(m.inboundFeePerUnit ?? ""),
    bsr90dAvg: String(c.signals.bsr90dAvg), bsr365dAvg: String(c.signals.bsr365dAvg),
    monthlySales12m: c.signals.monthlySales12m.join(", "), ppcConversionRate: p100(c.signals.ppcConversionRate),
    tiktokTrendGrowth30d: p100(c.signals.tiktokTrendGrowth30d ?? 0),
    avgEngagementRate: p100(c.social!.avgEngagementRate), demoability3s: String(c.social!.demoability3s),
    patentRisk: c.legal.patentRisk,
    // F13: the SANDBOX niche also comes with the candidate's other 4 markets
    ...(Object.fromEntries(Object.entries(marketFormValues(c.markets, "AMAZON_US")).filter(([, v]) => v !== undefined)) as FormDefaults),
    defects: c.reviews!.defectClusters.map((d) => `${d.theme}; ${p100(d.shareOfNegativeReviews)}; ${d.solvable ? "si" : "no"}; ${d.fixCostPerUnit}`).join("\n"),
  };
}
