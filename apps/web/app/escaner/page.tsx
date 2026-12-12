import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { CATALOG_LABEL, CATALOG_POLICY, type CatalogMarketplace } from "@evolvix/intelligence";
import { AutoRefresh } from "@/components/auto-refresh";
import { PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCatalog } from "@/lib/catalog";
import { ScanForm } from "./scan-form";
import { Meter, money, pct, SHORT, VerdictBadge, when } from "./shared";

export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; dot: string }> = {
  RUNNING: { label: "Barriendo", dot: "bg-accent" },
  SUCCEEDED: { label: "Completo", dot: "bg-good" },
  PARTIAL: { label: "Parcial", dot: "bg-warning" },
  FAILED: { label: "Falló", dot: "bg-critical" },
  OK: { label: "Respondió", dot: "bg-good" },
  NOT_CONFIGURED: { label: "Sin configurar", dot: "bg-line-strong" },
};
const Status = ({ s }: { s: string }) => (
  <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ink"><span aria-hidden className={`size-1.5 rounded-full ${STATUS[s]?.dot ?? "bg-line-strong"}`} />{STATUS[s]?.label ?? s}</span>
);
const select = "h-9 rounded-md border border-line-strong bg-surface px-2.5 text-[13px] text-ink";

export default async function ScannerPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const cat = getCatalog();
  const history = await cat.history(8);
  const scan = sp.scan ? await cat.scan(sp.scan) : history[0] ?? null;
  const running = scan?.status === "RUNNING";
  const products = scan && !running ? await cat.products(scan.id, { verdict: sp.verdict, marketplace: sp.mp, q: sp.q?.trim() || undefined }) : [];
  const s = scan?.summary?.summary;
  const filtered = Boolean(sp.verdict || sp.mp || sp.q);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6" data-testid="scanner" data-scan={scan?.id ?? ""} data-scan-status={scan?.status ?? "NONE"}>
      <AutoRefresh active={running} everyMs={1500} />
      <PageHeader
        title="Escáner de catálogo"
        summary="Barre Amazon, Walmart, eBay, Etsy, TikTok Shop, Temu y AliExpress por palabra clave y analiza cada producto uno a uno."
        info={<>
          Ningún marketplace entrega su catálogo entero (Amazon tiene cientos de millones de fichas): el escáner barre por palabra clave con las APIs oficiales
          (SP-API, Walmart, eBay Browse, Etsy Open API) y los scrapers de TikTok Shop, Temu y AliExpress, une la misma ficha en todos los marketplaces y analiza cada
          producto: demanda, precio en cada mercado, precio de origen en China, margen de cribado, competencia, arbitraje, huecos en Europa y diferenciación.
          El margen es una <strong className="font-medium text-ink">estimación para ordenar</strong> ({CATALOG_POLICY.version}); la decisión exige la validación de 12 puntos
          con el Xray y una cotización real. No crea evaluaciones ni mueve productos.
        </>}
        actions={<Badge>{cat.mode} · {CATALOG_POLICY.version}</Badge>}
      />

      <section className="panel rounded-[10px] p-5" aria-label="Nuevo barrido">
        <h2 className="mb-4 text-[14px] font-semibold text-ink">Nuevo barrido</h2>
        <ScanForm defaultKeywords={scan?.keywords.join(", ") ?? "pet accessories, kitchen gadgets"} sandbox={cat.mode === "SANDBOX"} disabled={running} />
      </section>

      {!scan ? (
        <p className="panel rounded-[10px] p-6 text-[13px] text-ink-2" data-testid="scanner-empty">Aún no hay barridos. Lanza el primero: tarda unos segundos por marketplace.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-2">
            <Status s={scan.status} />
            <span>{scan.keywords.map((k) => `«${k}»`).join(" · ")}</span>
            <span>{scan.marketplaces.length} marketplaces · {when(scan.createdAt)}{scan.createdBy ? ` · ${scan.createdBy}` : ""}</span>
            {scan.inputHash ? <span className="font-mono">hash {scan.inputHash.slice(0, 12)}</span> : null}
          </div>

          {running ? (
            <section className="panel rounded-[10px] p-5" data-testid="scan-progress" aria-live="polite">
              <div className="mb-2 flex items-center justify-between text-[13px] text-ink">
                <span>Barriendo marketplaces…</span><span className="font-mono tabular-nums">{scan.done} / {scan.total}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-series-1-track"><div className="h-full rounded-full bg-series-1 transition-[width] duration-500" style={{ width: `${scan.total ? (scan.done / scan.total) * 100 : 0}%` }} /></div>
            </section>
          ) : null}
          {scan.error ? <p className="rounded-md border border-line border-l-[3px] border-l-critical bg-surface p-3 text-[13px] text-ink" role="alert">{scan.error}</p> : null}

          {s ? (
            <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" aria-label="Resumen del barrido" data-testid="scan-kpis">
              <StatTile label="Fichas leídas" value={s.listings.toLocaleString("es-ES")} hint={`en ${scan.summary!.coverage.filter((c) => c.status === "OK").length} marketplaces`} />
              <StatTile label="Productos distintos" value={String(s.products)} hint={`${s.multiMarketplace} en varios marketplaces`} />
              <StatTile label="Candidatos" value={String(s.candidates)} hint="a la validación de 12 puntos" />
              <StatTile label="A vigilar" value={String(s.watch)} hint={`${s.discarded} descartados`} />
              <StatTile label="Con margen calculado" value={String(s.withMargin)} hint={`${s.arbitrage} se venden ×3 sobre China`} />
              <StatTile label="Huecos en Europa" value={String(s.euGaps)} hint="venden en EE. UU., no en Amazon UE" />
            </section>
          ) : null}

          {scan.summary ? (
            <section className="panel overflow-x-auto rounded-[10px]" aria-label="Cobertura por marketplace" data-testid="scan-coverage">
              <h2 className="px-5 pt-4 text-[14px] font-semibold text-ink">Cobertura por marketplace</h2>
              <table className="mt-3 w-full text-[13px]">
                <thead className="border-y border-line text-left text-[12px] text-ink-2">
                  <tr><th className="px-5 py-2 font-medium">Marketplace</th><th className="px-3 py-2 font-medium">Estado</th><th className="px-3 py-2 text-right font-medium">Fichas leídas</th>
                    <th className="px-3 py-2 text-right font-medium">Resultados que declara</th><th className="px-3 py-2 text-right font-medium">Productos</th><th className="px-5 py-2 text-right font-medium">Precio mediano</th></tr>
                </thead>
                <tbody>
                  {scan.summary.coverage.map((c) => (
                    <tr key={c.marketplace} className="border-b border-line last:border-0">
                      <td className="px-5 py-2 text-ink">{CATALOG_LABEL[c.marketplace]}</td>
                      <td className="px-3 py-2"><Status s={c.status} />{c.errors[0] ? <div className="mt-0.5 max-w-md text-[11.5px] text-ink-2">{c.errors[0]}</div> : null}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{c.listings}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-ink-2">{c.reported === null ? "—" : c.reported.toLocaleString("es-ES")}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{c.products}</td>
                      <td className="px-5 py-2 text-right font-mono tabular-nums">{money(c.medianPriceUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="px-5 py-3 text-[12px] text-ink-2">Precios en dólares al cambio de la política (UE y Reino Unido con IVA, como paga el comprador). «Resultados que declara» es lo que el marketplace dice tener para la palabra; el escáner lee la primera página.</p>
            </section>
          ) : null}

          {s ? (
            <section className="panel rounded-[10px]" aria-label="Productos analizados" data-testid="scan-products">
              <div className="flex flex-wrap items-end justify-between gap-3 px-5 pt-4">
                <div>
                  <h2 className="text-[14px] font-semibold text-ink">Productos, uno a uno</h2>
                  <p className="text-[12.5px] text-ink-2">{filtered ? `${products.length} de ${s.products}` : s.products} productos ordenados por puntuación de oportunidad.</p>
                </div>
                <form className="flex flex-wrap items-center gap-2" method="get" data-testid="scan-filter">
                  <input type="hidden" name="scan" value={scan.id} />
                  <label className="sr-only" htmlFor="q">Buscar</label>
                  <input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="Buscar producto" className={`${select} w-48`} />
                  <label className="sr-only" htmlFor="verdict">Veredicto</label>
                  <select id="verdict" name="verdict" defaultValue={sp.verdict ?? ""} className={select}>
                    <option value="">Todos los veredictos</option><option value="CANDIDATO">Candidatos</option><option value="VIGILAR">Vigilar</option><option value="DESCARTAR">Descartar</option>
                  </select>
                  <label className="sr-only" htmlFor="mp">Marketplace</label>
                  <select id="mp" name="mp" defaultValue={sp.mp ?? ""} className={select}>
                    <option value="">Todos los marketplaces</option>
                    {scan.marketplaces.map((m) => <option key={m} value={m}>{CATALOG_LABEL[m]}</option>)}
                  </select>
                  <Button type="submit" variant="outline"><Search aria-hidden />Filtrar</Button>
                </form>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead className="border-y border-line text-left text-[12px] text-ink-2">
                    <tr><th className="px-5 py-2 font-medium">#</th><th className="px-3 py-2 font-medium">Producto</th><th className="px-3 py-2 font-medium">Marketplaces</th>
                      <th className="px-3 py-2 font-medium">Demanda</th><th className="px-3 py-2 font-medium">Competencia</th><th className="px-3 py-2 text-right font-medium">Margen</th>
                      <th className="px-3 py-2 text-right font-medium">EE. UU. / China</th><th className="px-3 py-2 text-right font-medium">Puntos</th><th className="px-5 py-2 font-medium">Veredicto</th></tr>
                  </thead>
                  <tbody>
                    {products.map(({ id, rank, product: p }) => (
                      <tr key={id} className="border-b border-line last:border-0 hover:bg-surface-2" data-testid="scan-product">
                        <td className="px-5 py-2.5 font-mono text-[12px] tabular-nums text-ink-2">{rank}</td>
                        <td className="px-3 py-2.5">
                          <Link href={`/escaner/${id}`} className="flex items-center gap-3 text-ink hover:underline">
                            {p.imageUrl ? <img src={p.imageUrl} alt="" className="size-9 shrink-0 rounded-md border border-line bg-surface-2 object-contain" /> : <span className="size-9 shrink-0 rounded-md border border-line bg-surface-2" aria-hidden />}
                            <span className="min-w-0"><span className="line-clamp-1 max-w-[26rem] font-medium">{p.title}</span>
                              <span className="block text-[11.5px] text-ink-2">{p.flags.length ? `${p.flags.length} aviso${p.flags.length > 1 ? "s" : ""} · ` : ""}{p.keywords.join(", ")}</span></span>
                          </Link>
                        </td>
                        <td className="px-3 py-2.5"><span className="font-mono tabular-nums text-ink">{p.marketplaces.length}</span>
                          <span className="ml-2 text-[11.5px] text-ink-2">{p.marketplaces.slice(0, 4).map((m) => SHORT[m as CatalogMarketplace]).join(" · ")}{p.marketplaces.length > 4 ? " …" : ""}</span></td>
                        <td className="px-3 py-2.5"><Meter value={p.components.demand.score} label={p.components.demand.detail} /></td>
                        <td className="px-3 py-2.5"><Meter value={p.components.competition.score} label={p.components.competition.detail} /></td>
                        <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{pct(p.economics.margin)}</td>
                        <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{p.economics.arbitrageRatio === null ? "—" : `×${p.economics.arbitrageRatio.toFixed(1).replace(".", ",")}`}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">{p.score.toFixed(1).replace(".", ",")}</td>
                        <td className="px-5 py-2.5"><VerdictBadge verdict={p.verdict} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!products.length ? <p className="px-5 py-6 text-[13px] text-ink-2">Ningún producto con esos filtros.</p> : null}
              </div>
            </section>
          ) : null}
        </>
      )}

      {history.length > 1 ? (
        <section className="panel rounded-[10px] p-5" aria-label="Barridos anteriores">
          <h2 className="mb-3 text-[14px] font-semibold text-ink">Barridos anteriores</h2>
          <ul className="divide-y divide-line text-[13px]">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-3"><Status s={h.status} /><span className="text-ink">{h.keywords.join(", ")}</span>
                  <span className="text-ink-2">{h.summary ? `${h.summary.summary.products} productos · ${h.summary.summary.candidates} candidatos` : `${h.done}/${h.total}`}</span></span>
                <Link href={`/escaner?scan=${h.id}`} className="inline-flex items-center gap-1 text-ink-2 hover:text-ink">{when(h.createdAt)}<ArrowRight aria-hidden className="size-3.5" /></Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
