import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { CHANNEL_LABEL } from "@evolvix/ops";
import { linkButton, PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/stat-tile";
import { todaysSellerIntel } from "@/lib/sellers";
import { CHANNELS, Level, n1, OutcomeBadge, pct, StageBadge, usd } from "../shared";

export const dynamic = "force-dynamic";

export default async function SellerPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const row = await todaysSellerIntel();
  const s = row?.report.sellers.find((x) => x.key === decodeURIComponent(key));
  if (!row || !s) notFound();

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6" data-testid="seller-detail">
      <PageHeader
        title={s.name}
        summary={s.summary}
        actions={<Link href="/vendedores" className={linkButton}><ArrowLeft aria-hidden />Vendedores</Link>}
      />
      <div className="flex flex-wrap items-center gap-2">
        <StageBadge stage={s.stage} /><OutcomeBadge outcome={s.outcome} />
        <span className="text-[12.5px] text-ink-2">{[s.country && `Vende desde ${s.country}`, s.fulfillment.length ? s.fulfillment.join("/") : null, s.sellers.length ? `Buy Box: ${s.sellers.join(", ")}` : null, s.niches.join(" · ")].filter(Boolean).join(" · ")}</span>
      </div>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" aria-label="Cifras">
        <StatTile label="Factura al mes" value={usd(s.totals.revenue)} hint={`${s.totals.sales.toLocaleString("es-ES")} unidades`} />
        <StatTile label="Cuota del top" value={pct(s.totals.share)} hint="su mejor ficha" />
        <StatTile label="Ventas 90 días" value={pct(s.totals.trend90d, true)} hint="tendencia de Helium 10" />
        <StatTile label="Entre exports" value={pct(s.totals.revenueDelta, true)} hint="facturación de las mismas fichas" />
        <StatTile label="Valoración" value={n1(s.totals.rating)} hint={`${s.totals.reviews.toLocaleString("es-ES")} reseñas`} />
        <StatTile label="Antigüedad" value={s.sellerAgeMonths === null ? "—" : `${s.sellerAgeMonths} meses`} hint={s.newestProductMonths === null ? "ficha más nueva: —" : `ficha más nueva: ${n1(s.newestProductMonths)} meses`} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel rounded-[10px] p-5" aria-label="En qué invierte" data-testid="seller-investments">
          <h2 className="mb-3 text-[14px] font-semibold text-ink">En qué invierte</h2>
          <ul className="space-y-3">
            {CHANNELS.map((c) => {
              const inv = s.investments.find((i) => i.channel === c);
              return (
                <li key={c} className="grid grid-cols-[9rem_6rem_1fr] items-start gap-3 text-[13px]">
                  <span className="text-ink">{CHANNEL_LABEL[c]}</span><Level inv={inv} /><span className="text-[12.5px] text-ink-2">{inv?.evidence ?? "—"}</span>
                </li>
              );
            })}
          </ul>
          {s.ads.count ? <p className="mt-4 border-t border-line pt-3 text-[12px] text-ink-2">Meta: ángulos {s.ads.angles.join(", ").toLowerCase() || "—"} · ofertas {s.ads.offers.join(", ").toLowerCase() || "ninguna"} · {s.ads.count} anuncio(s) ({s.ads.ids.slice(0, 4).join(", ")}{s.ads.ids.length > 4 ? "…" : ""}).</p> : null}
          {s.tiktok.shops ? <p className="mt-1 text-[12px] text-ink-2">TikTok Shop: {s.tiktok.shops} producto(s), {s.tiktok.creators} creadores, {s.tiktok.videos} vídeos, {s.tiktok.sales7d.toLocaleString("es-ES")} ventas en 7 días{s.tiktok.commission !== null ? `, comisión ${pct(s.tiktok.commission)}` : ""}.</p> : null}
        </section>

        <section className="panel rounded-[10px] p-5" aria-label="Qué le funciona y qué no" data-testid="seller-outcome">
          <h2 className="mb-3 text-[14px] font-semibold text-ink">Qué le funciona y qué no</h2>
          <h3 className="text-[12px] font-medium text-ink-2">Le funciona</h3>
          <ul className="mb-3 mt-1 list-disc space-y-1 pl-5 text-[13px] text-ink">{s.works.length ? s.works.map((w) => <li key={w}>{w}</li>) : <li className="list-none pl-0 text-ink-2">Ninguna señal al alza medida.</li>}</ul>
          <h3 className="text-[12px] font-medium text-ink-2">No le funciona</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[13px] text-ink">{s.fails.length ? s.fails.map((w) => <li key={w}>{w}</li>) : <li className="list-none pl-0 text-ink-2">Ninguna señal a la baja medida.</li>}</ul>
        </section>
      </div>

      <section className="panel overflow-x-auto rounded-[10px]" aria-label="Fichas" data-testid="seller-listings">
        <h2 className="px-5 pt-4 text-[14px] font-semibold text-ink">Sus fichas en la primera página</h2>
        <table className="mt-3 w-full text-[13px]">
          <thead className="border-y border-line text-left text-[12px] text-ink-2">
            <tr><th className="px-5 py-2 font-medium">Ficha</th><th className="px-3 py-2 text-right font-medium">Puesto</th><th className="px-3 py-2 text-right font-medium">Precio</th>
              <th className="px-3 py-2 text-right font-medium">vs mediana</th><th className="px-3 py-2 text-right font-medium">Factura/mes</th><th className="px-3 py-2 text-right font-medium">Cuota</th>
              <th className="px-3 py-2 text-right font-medium">Reseñas</th><th className="px-3 py-2 text-right font-medium">Al mes</th><th className="px-3 py-2 text-right font-medium">★</th>
              <th className="px-3 py-2 text-right font-medium">90 días</th><th className="px-5 py-2 font-medium">Entre exports</th></tr>
          </thead>
          <tbody>
            {s.listings.map((l) => (
              <tr key={`${l.projectId}-${l.asin}`} className={`border-b border-line align-top last:border-0 ${l.dropped ? "text-ink-2" : ""}`}>
                <td className="px-5 py-2.5"><span className="line-clamp-1 max-w-[20rem] font-medium text-ink">{l.title ?? l.asin}</span>
                  <span className="block text-[11.5px] text-ink-2"><span className="font-mono">{l.asin}</span> · {l.niche}{l.productAgeMonths !== null ? ` · ${n1(l.productAgeMonths)} meses` : ""}{l.fulfillment ? ` · ${l.fulfillment}` : ""}{l.activeSellers && l.activeSellers > 1 ? ` · ${l.activeSellers} vendedores en la ficha` : ""}{l.entered ? " · entró" : ""}{l.dropped ? " · salió de la primera página" : ""}</span></td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">{l.rank ?? "—"}</td>
                <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{l.price === null ? "—" : `${l.price.toFixed(2).replace(".", ",")} $`}</td>
                <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{l.priceIndex === null ? "—" : pct(l.priceIndex - 1, true)}</td>
                <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{usd(l.revenue)}</td>
                <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{pct(l.share)}</td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">{l.reviews?.toLocaleString("es-ES") ?? "—"}</td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">{l.reviewVelocity ?? "—"}</td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">{n1(l.rating)}</td>
                <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{pct(l.trend90d, true)}</td>
                <td className="px-5 py-2.5 text-[12px] whitespace-nowrap text-ink-2">{l.delta ? `facturación ${pct(l.delta.revenue, true)} · precio ${pct(l.delta.price, true)} · reseñas ${pct(l.delta.reviews, true)}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="px-5 py-3 text-[12px] text-ink-2">Cifras del Xray de Helium 10 (estimaciones de ventas a partir del BSR). «Entre exports» compara la misma ficha en las dos últimas subidas del nicho.</p>
      </section>
    </div>
  );
}
