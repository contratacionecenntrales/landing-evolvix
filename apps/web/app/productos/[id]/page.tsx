import Link from "next/link";
import { notFound } from "next/navigation";
import type { GatekeeperPolicy } from "@evolvix/gatekeeper";
import { activePolicy } from "@/lib/learning";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { dateTime, int, MARKETPLACE_LABEL, money, pct } from "@/lib/format";
import { productDetail } from "@/lib/ops";
import { STUDY_CLASS_LABEL, STUDY_CLASS_TONE } from "@/lib/ops-labels";
import { AsinForm, Gallery, StudyNowForm } from "../forms";
import { currentMarket, productInMarket } from "@/lib/market";

export const dynamic = "force-dynamic";

type Row = NonNullable<NonNullable<Awaited<ReturnType<typeof productDetail>>>["study"]>["rows"][number];

/** The figures are already in the table: the motive column only says what they do not. */
function motive(r: Row, policy: GatekeeperPolicy): string {
  const e = r.economics;
  if (r.classification === "VIABLE" && e) return `ACOS de equilibrio ${pct(e.breakEvenAcos)}`;
  if (r.classification === "MARGEN_INSUFICIENTE") return `Por debajo del mínimo del Gatekeeper (margen ${pct(policy.unitEconomics.minNetMargin, 1)}, ROI ${pct(policy.unitEconomics.minRoi, 0)})`;
  return r.reasons.join(" · ");
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [d, policy] = await Promise.all([productDetail(id), activePolicy()]);
  if (!d) notFound();
  if (!productInMarket((await currentMarket()).space, d.product)) notFound();
  const { product, study, evaluation } = d;
  const best = study?.summary.best;
  const title = study?.rows.find((r) => r.marketplace === "AMAZON_US" && r.title)?.title ?? study?.rows.find((r) => r.title)?.title;
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs text-ink-2"><Link href="/productos" className="underline">Productos y mercados</Link></div>
          <h1 className="text-xl font-semibold">{product.name}</h1>
          <p className="text-sm text-ink-2">
            {product.asin ? <>ASIN {product.asin}{title ? <> · {title}</> : null}</> : "Sin ASIN de referencia"} · {product.category}
            {evaluation ? <> · <Link className="underline" href={`/evaluaciones/${evaluation.id}`}>evaluación {evaluation.verdict} {evaluation.totalScore.toFixed(1)}</Link></> : null}
          </p>
        </div>
        {product.asin ? <StudyNowForm productId={product.id} label="Actualizar estudio" /> : null}
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,360px)_1fr]">
        <Card>
          <CardHeader><CardTitle>Imágenes</CardTitle><CardDescription>Del catálogo de Amazon (SP-API Catalog Items), MAIN primero.</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-4">
            {study?.images.length ? <Gallery images={study.images} alt={product.name} /> : <p className="text-sm text-ink-2">{product.asin ? "El ASIN no tiene imágenes en ningún marketplace estudiado." : "Vincula un ASIN para traer las imágenes del catálogo."}</p>}
            <AsinForm productId={product.id} current={product.referenceAsin} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Estudio de mercado · 6 marketplaces de Amazon</CardTitle>
            <CardDescription>
              {study
                ? <>Generado {dateTime(study.generatedAt)} · {study.policyVersion} · modo {study.summary.modes.join("/")}{study.evaluationId ? " · costes de la última evaluación" : " · sin evaluación: solo datos de mercado"}</>
                : "Aún no hay estudio para este producto."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            {study ? (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="study-summary">
                  <div><div className="text-xs text-ink-2">Se vende en</div><div className="text-lg font-semibold tabular">{study.summary.listed}/6</div></div>
                  <div><div className="text-xs text-ink-2">Viables</div><div className="text-lg font-semibold tabular">{study.summary.viable}</div></div>
                  <div><div className="text-xs text-ink-2">Con Amazon Retail</div><div className="text-lg font-semibold tabular">{study.summary.amazonRetail}</div></div>
                  <div><div className="text-xs text-ink-2">Mejor mercado</div><div className="text-lg font-semibold">{best ? MARKETPLACE_LABEL[best.marketplace] : "—"}</div></div>
                </div>
                {best ? <p className="text-good-text">Recomendación: priorizar {MARKETPLACE_LABEL[best.marketplace]} — margen neto {pct(best.netMargin)}, ROI {pct(best.roi)}, {money(best.netProfitUsd, "USD")} de beneficio por unidad antes de publicidad.</p> : <p className="text-ink-2">Ningún marketplace es viable con los datos actuales (ver motivos por mercado).</p>}
                {study.summary.gaps.length ? (
                  <div className="text-xs text-ink-2">
                    Para completar el estudio: {study.summary.gaps.map((g) => `${MARKETPLACE_LABEL[g.marketplace]} — ${g.reason}`).join(" · ")}
                  </div>
                ) : null}
              </>
            ) : product.asin ? <p className="text-ink-2">Pulsa «Actualizar estudio» para consultar los 6 marketplaces.</p> : null}
          </CardContent>
        </Card>
      </div>

      {study ? (
        <Card>
          <CardHeader>
            <CardTitle>Por marketplace</CardTitle>
            <CardDescription>Precio = Buy Box del marketplace (IVA incluido en Europa). Tarifas de SP-API a ese precio; costes de importación de la evaluación (mismo marketplace o misma región).</CardDescription>
          </CardHeader>
          <CardContent>
            <Table data-testid="study-table">
              <thead>
                <tr><Th>Marketplace</Th><Th>Estado</Th><Th className="text-right">Buy Box</Th><Th className="text-right">En US$</Th><Th className="text-right">BSR</Th><Th className="text-right">Ofertas</Th><Th className="text-right">Comisión · FBA</Th><Th className="text-right">Beneficio/u</Th><Th className="text-right">Margen</Th><Th className="text-right">ROI</Th><Th>Motivo</Th></tr>
              </thead>
              <tbody>
                {study.rows.map((r) => {
                  const e = r.economics;
                  return (
                    <tr key={r.marketplace} data-testid="study-row" data-class={r.classification}>
                      <Td className="whitespace-nowrap"><div className="font-medium">{MARKETPLACE_LABEL[r.marketplace]}</div><div className="text-xs text-ink-2">{r.currency}{e && e.template !== r.marketplace ? ` · costes de ${MARKETPLACE_LABEL[e.template]}` : ""}</div></Td>
                      <Td><Badge className={STUDY_CLASS_TONE[r.classification]}>{STUDY_CLASS_LABEL[r.classification]}</Badge></Td>
                      <Td className="text-right tabular">{r.price !== undefined ? money(r.price, r.currency) : "—"}{r.lowestPrice !== undefined && r.lowestPrice !== r.price ? <div className="text-xs text-ink-2">mín. {money(r.lowestPrice, r.currency)}</div> : null}</Td>
                      <Td className="text-right tabular">{r.priceUsd !== undefined ? money(r.priceUsd, "USD") : "—"}</Td>
                      <Td className="text-right tabular">{r.bsr !== undefined ? int(r.bsr) : "—"}{r.bsrCategory ? <div className="max-w-32 truncate text-xs text-ink-2" title={r.bsrCategory}>{r.bsrCategory}</div> : null}</Td>
                      <Td className="text-right tabular">{r.offerCount ?? "—"}{r.amazonRetail ? <div className="text-xs text-critical">Amazon Retail</div> : null}</Td>
                      <Td className="whitespace-nowrap text-right tabular">{r.fees ? <>{money(r.fees.referralFee, r.currency)}<div className="text-xs text-ink-2">FBA {r.fees.fulfillmentFee !== null ? money(r.fees.fulfillmentFee, r.currency) : "—"}</div></> : "—"}</Td>
                      <Td className="text-right tabular">{e ? <>{money(e.netProfit, r.currency)}<div className="text-xs text-ink-2">{money(e.netProfitUsd, "USD")}</div></> : "—"}</Td>
                      <Td className={`text-right tabular ${e && e.netMargin < policy.unitEconomics.minNetMargin ? "text-critical" : ""}`}>{e ? pct(e.netMargin) : "—"}</Td>
                      <Td className="text-right tabular">{e ? pct(e.roi, 0) : "—"}</Td>
                      <Td className="max-w-64 text-xs text-ink-2">{motive(r, policy)}{r.errors.length ? <div className="text-critical">{r.errors.map((x) => `${x.step}: ${x.message}`).join(" · ")}</div> : null}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <details className="mt-3 text-xs text-ink-2">
              <summary className="cursor-pointer">Supuestos del cálculo (auditoría)</summary>
              <ul className="mt-2 flex flex-col gap-1">
                {study.rows.filter((r) => r.economics).map((r) => (
                  <li key={r.marketplace}><span className="font-medium text-ink">{MARKETPLACE_LABEL[r.marketplace]}:</span> {r.economics!.assumptions.join(" · ")}</li>
                ))}
              </ul>
            </details>
          </CardContent>
        </Card>
      ) : null}

      {d.history.length > 1 ? (
        <Card>
          <CardHeader><CardTitle>Estudios anteriores</CardTitle></CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-1 text-xs">
              {d.history.map((h) => <li key={h.id} className="tabular">{dateTime(h.generatedAt)} · vendido en {h.listed}/6 · viable en {h.viable}{h.bestMarketplace ? ` · mejor ${MARKETPLACE_LABEL[h.bestMarketplace]}` : ""}</li>)}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
