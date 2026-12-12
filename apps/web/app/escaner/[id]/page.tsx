import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight, ExternalLink, Lightbulb } from "lucide-react";
import { CATALOG_LABEL, FLAG_LABEL, type CatalogMarketplace } from "@evolvix/intelligence";
import { PageHeader, linkButton } from "@/components/page-header";
import { getCatalog } from "@/lib/catalog";
import { Meter, money, pct, VerdictBadge } from "../shared";

export const dynamic = "force-dynamic";

const COMPONENTS: Array<[key: "demand" | "margin" | "competition" | "arbitrage" | "breadth", label: string, weight: number]> = [
  ["demand", "Demanda", 30], ["margin", "Margen de cribado", 25], ["competition", "Competencia (1 = fácil)", 20], ["arbitrage", "Arbitraje China → EE. UU.", 15], ["breadth", "Presencia en marketplaces", 10],
];

export default async function CatalogProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await getCatalog().product(id);
  if (!r) notFound();
  const p = r.product;
  const e = p.economics;
  const ladder = p.presence.filter((x) => x.medianPriceUsd !== null).sort((a, b) => b.medianPriceUsd! - a.medianPriceUsd!);
  const maxPrice = Math.max(1, ...ladder.map((x) => x.medianPriceUsd!));

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6" data-testid="catalog-product">
      <PageHeader
        eyebrow={`Escáner de catálogo · puesto ${r.rank}`}
        title={p.title}
        summary={`${p.marketplaces.length} marketplaces · ${p.listings.length} fichas · ${p.keywords.map((k) => `«${k}»`).join(", ")}`}
        actions={<Link href={`/escaner?scan=${r.scan.id}`} className={linkButton}><ArrowLeft aria-hidden />Volver al barrido</Link>}
      />

      <section className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div className="panel grid aspect-square place-items-center overflow-hidden rounded-[10px]">
          {p.imageUrl ? <img src={p.imageUrl} alt={p.title} className="size-full object-contain p-3" /> : <span className="text-[12px] text-ink-2">Sin foto</span>}
        </div>
        <div className="panel rounded-[10px] p-5" data-testid="catalog-verdict">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[34px] leading-none font-semibold tracking-[-0.03em] tabular-nums">{p.score.toFixed(1).replace(".", ",")}</span>
            <span className="text-[12.5px] text-ink-2">de 100</span>
            <VerdictBadge verdict={p.verdict} />
          </div>
          <p className="mt-3 text-[13px] text-ink">{p.reasons.join(" · ")}.</p>
          <p className="mt-3 flex items-start gap-2 rounded-md border border-line bg-surface-2 p-3 text-[13px] text-ink" data-testid="catalog-next">
            <ArrowRight aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-2" /><span><span className="font-medium">Siguiente paso:</span> {p.nextStep}</span>
          </p>
          {p.flags.length ? (
            <ul className="mt-3 flex flex-wrap gap-2" aria-label="Avisos">
              {p.flags.map((f) => <li key={f} className="inline-flex items-center gap-1.5 rounded-md border border-line-strong px-2 py-0.5 text-[12px] text-ink"><AlertTriangle aria-hidden className="size-3.5 text-warning" />{FLAG_LABEL[f]}</li>)}
            </ul>
          ) : null}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="panel rounded-[10px] p-5" data-testid="catalog-components">
          <h2 className="text-[14px] font-semibold text-ink">Puntuación por componente</h2>
          <p className="mb-3 text-[12.5px] text-ink-2">Cada componente de 0 a 100 con su peso; un dato que falta puntúa 0.</p>
          <ul className="flex flex-col gap-3">
            {COMPONENTS.map(([k, label, w]) => (
              <li key={k}>
                <div className="flex items-center justify-between gap-3 text-[13px]"><span className="text-ink">{label} <span className="text-ink-2">· peso {w}</span></span><Meter value={p.components[k].score} /></div>
                <p className="mt-1 text-[12px] text-ink-2">{p.components[k].detail}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="panel rounded-[10px] p-5" data-testid="catalog-ladder">
          <h2 className="text-[14px] font-semibold text-ink">Precio en cada marketplace</h2>
          <p className="mb-3 text-[12.5px] text-ink-2">Mediana en dólares (UE y Reino Unido con IVA, al cambio de la política), envío incluido.</p>
          <ul className="flex flex-col gap-2">
            {ladder.map((x) => (
              <li key={x.marketplace} className="grid grid-cols-[104px_minmax(0,1fr)_76px] items-center gap-3 text-[12.5px]"
                title={`${CATALOG_LABEL[x.marketplace as CatalogMarketplace]}: ${money(x.medianPrice, x.currency)} (${x.listings} ficha${x.listings > 1 ? "s" : ""})`}>
                <span className="truncate text-ink">{CATALOG_LABEL[x.marketplace as CatalogMarketplace]}</span>
                <span className="relative h-2.5 rounded-r-[4px] bg-transparent">
                  <span className="absolute inset-y-0 left-0 rounded-r-[4px] bg-series-1" style={{ width: `${(x.medianPriceUsd! / maxPrice) * 100}%` }} />
                </span>
                <span className="text-right font-mono tabular-nums text-ink">{money(x.medianPriceUsd)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-3 text-[12.5px]">
            <div><dt className="text-ink-2">Precio de venta en EE. UU.</dt><dd className="font-mono tabular-nums text-ink">{money(e.ceilingUsd)}{e.ceilingFrom ? ` · ${CATALOG_LABEL[e.ceilingFrom]}` : ""}</dd></div>
            <div><dt className="text-ink-2">Precio de origen (China)</dt><dd className="font-mono tabular-nums text-ink">{money(e.floorUsd)}{e.floorFrom ? ` · ${CATALOG_LABEL[e.floorFrom]}` : ""}</dd></div>
          </dl>
        </div>
      </section>

      <section className="panel rounded-[10px] p-5" data-testid="catalog-economics">
        <h2 className="text-[14px] font-semibold text-ink">Margen de cribado <span className="font-normal text-ink-2">· estimado, solo para ordenar</span></h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-[13px] md:grid-cols-6">
          {[["Precio", money(e.ceilingUsd)], ["Comisión", money(e.referralFee)], ["Envío (fulfilment)", e.fulfillmentFee === null ? "sin dato" : money(e.fulfillmentFee)],
            ["Coste aterrizado", money(e.landedCost)], ["Margen", pct(e.margin)], ["EE. UU. / China", e.arbitrageRatio === null ? "—" : `×${e.arbitrageRatio.toFixed(2).replace(".", ",")}`]].map(([k, v]) => (
            <div key={k}><dt className="text-[12px] text-ink-2">{k}</dt><dd className="font-mono text-[15px] tabular-nums text-ink">{v}</dd></div>
          ))}
        </dl>
        {e.assumptions.length ? <ul className="mt-3 list-disc pl-5 text-[12px] text-ink-2">{e.assumptions.map((a) => <li key={a}>{a}</li>)}</ul> : null}
      </section>

      {p.opportunities.length ? (
        <section className="panel rounded-[10px] p-5" data-testid="catalog-opportunities">
          <h2 className="mb-2 text-[14px] font-semibold text-ink">Oportunidades</h2>
          <ul className="flex flex-col gap-2 text-[13px] text-ink">{p.opportunities.map((o) => <li key={o} className="flex gap-2"><Lightbulb aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-2" />{o}</li>)}</ul>
        </section>
      ) : null}

      <section className="panel overflow-x-auto rounded-[10px]" data-testid="catalog-listings">
        <h2 className="px-5 pt-4 text-[14px] font-semibold text-ink">Fichas encontradas ({p.listings.length})</h2>
        <table className="mt-3 w-full text-[13px]">
          <thead className="border-y border-line text-left text-[12px] text-ink-2">
            <tr><th className="px-5 py-2 font-medium">Marketplace</th><th className="px-3 py-2 font-medium">Ficha</th><th className="px-3 py-2 text-right font-medium">Precio</th>
              <th className="px-3 py-2 text-right font-medium">BSR</th><th className="px-3 py-2 text-right font-medium">Ofertas</th><th className="px-3 py-2 text-right font-medium">Ventas/día</th>
              <th className="px-3 py-2 text-right font-medium">Reseñas / favoritos</th><th className="px-3 py-2 font-medium">Envía desde</th><th className="px-5 py-2"><span className="sr-only">Enlace</span></th></tr>
          </thead>
          <tbody>
            {p.listings.map((l) => (
              <tr key={l.id} className="border-b border-line last:border-0">
                <td className="px-5 py-2 whitespace-nowrap text-ink">{CATALOG_LABEL[l.marketplace as CatalogMarketplace]}</td>
                <td className="px-3 py-2"><span className="line-clamp-1 max-w-[28rem] text-ink">{l.title}</span>{l.amazonRetail ? <span className="text-[11.5px] text-ink-2">Amazon vende</span> : null}{l.customizable ? <span className="text-[11.5px] text-ink-2">Personalizable</span> : null}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{money(l.price ?? null, l.currency)}{l.shipping ? <span className="block text-[11px] text-ink-2">+{money(l.shipping, l.currency)} envío</span> : null}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{l.bsr?.toLocaleString("es-ES") ?? "—"}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{l.offers ?? "—"}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{l.dailySales !== undefined ? Math.round(l.dailySales) : "—"}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{l.favorites !== undefined ? `${l.favorites} fav.` : l.marketplace === "EBAY_US" ? "—" : (l.reviews ?? "—")}</td>
                <td className="px-3 py-2 text-ink-2">{l.shipsFrom ?? "—"}</td>
                <td className="px-5 py-2">{l.url ? <a href={l.url} target="_blank" rel="noreferrer noopener" className="inline-flex text-ink-2 hover:text-ink" aria-label={`Abrir en ${CATALOG_LABEL[l.marketplace as CatalogMarketplace]}`}><ExternalLink aria-hidden className="size-4" /></a> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
