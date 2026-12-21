import Link from "next/link";
import { ImageOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { dateTime, MARKETPLACE_LABEL, money, pct } from "@/lib/format";
import { productsOverview } from "@/lib/ops";
import { STUDY_CLASS_LABEL } from "@/lib/ops-labels";
import { StudyNowForm } from "./forms";
import { currentMarket, productInMarket } from "@/lib/market";
import { MarketScope } from "@/components/market-scope";

export const dynamic = "force-dynamic";

const STAGE: Record<string, string> = { DISCOVERED: "Descubierto", SCREENING: "En análisis", REVIEW: "Pendiente", APPROVED: "Aprobado", SOURCING: "Sourcing", COMPLIANCE: "Compliance", LISTING: "Listing", LAUNCHED: "Lanzado", REJECTED: "Rechazado", ARCHIVED: "Archivado" };
const SHORT: Record<string, string> = { AMAZON_US: "US", AMAZON_UK: "UK", AMAZON_DE: "DE", AMAZON_FR: "FR", AMAZON_IT: "IT", AMAZON_ES: "ES", AMAZON_PT: "PT" };
const DOT: Record<string, string> = { VIABLE: "bg-good", MARGEN_INSUFICIENTE: "bg-critical", AMAZON_RETAIL: "bg-critical", SIN_PRESENCIA: "bg-line", SIN_ECONOMIA: "bg-warning", SIN_DATOS: "bg-critical" };

export default async function ProductsPage() {
  const [all, market] = await Promise.all([productsOverview(), currentMarket()]);
  const products = all.filter((p) => productInMarket(market.space, p));
  const studied = products.filter((p) => p.study);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Productos y mercados</h1>
          <div className="mt-1"><MarketScope market={market} hidden={all.length - products.length} /></div>
          <p className="max-w-3xl text-sm text-ink-2">
            Cada producto con sus imágenes del catálogo de Amazon y un estudio de mercado en los 6 marketplaces de Amazon (US, UK, DE, FR, IT, ES):
            precio de la Buy Box, competencia, Amazon Retail, tarifas reales de SP-API y rentabilidad calculada por el Gatekeeper.
          </p>
        </div>
        <StudyNowForm label="Estudiar todos los productos" />
      </header>
      <p className="text-xs text-ink-2">{studied.length} de {products.length} productos con estudio · {products.filter((p) => !p.asin).length} sin ASIN de referencia</p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-testid="product-grid">
        {products.map((p) => {
          const main = p.study?.images[0];
          const best = p.study?.summary.best;
          return (
            <Card key={p.id} data-testid="product-card" className="overflow-hidden">
              <Link href={`/productos/${p.id}`} className="block">
                <div className="aspect-[4/3] border-b border-line bg-white">
                  {main ? (
                    // eslint-disable-next-line @next/next/no-img-element -- catalog image from the marketplace CDN
                    <img src={main.url} alt={p.name} className="size-full object-contain p-2" data-testid="product-image" />
                  ) : (
                    <div className="flex size-full flex-col items-center justify-center gap-1 text-ink-2">
                      <ImageOff aria-hidden className="size-6" />
                      <span className="text-xs">{p.asin ? "Pendiente de estudio" : "Sin ASIN: vincúlalo para ver imágenes"}</span>
                    </div>
                  )}
                </div>
              </Link>
              <CardContent className="flex flex-col gap-2 pt-3">
                <div>
                  <Link href={`/productos/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
                  <div className="text-xs text-ink-2">{p.asin ?? "sin ASIN"} · {STAGE[p.stage] ?? p.stage} · {p.category}</div>
                </div>
                {p.study ? (
                  <>
                    <ul className="flex gap-1" aria-label="Clasificación por marketplace">
                      {p.study.rows.map((r) => (
                        <li key={r.marketplace} title={`${MARKETPLACE_LABEL[r.marketplace]}: ${STUDY_CLASS_LABEL[r.classification]}`}
                          className="flex flex-1 flex-col items-center gap-0.5 rounded border border-line py-1 text-[10px]">
                          <span className={`size-2 rounded-full ${DOT[r.classification]}`} aria-hidden />
                          {SHORT[r.marketplace]}
                        </li>
                      ))}
                    </ul>
                    <div className="text-xs">
                      {best
                        ? <span className="text-good-text">Mejor: {MARKETPLACE_LABEL[best.marketplace]} · margen {pct(best.netMargin)} · {money(best.netProfitUsd, "USD")}/u</span>
                        : <span className="text-ink-2">Ningún marketplace viable con los datos actuales</span>}
                    </div>
                    <div className="text-xs text-ink-2">Vendido en {p.study.listed}/6 · viable en {p.study.viable} · {dateTime(p.study.generatedAt)}</div>
                  </>
                ) : <Badge className="self-start text-ink-2">{p.asin ? "Sin estudio todavía" : "Sin ASIN"}</Badge>}
              </CardContent>
            </Card>
          );
        })}
      </div>
      {products.length === 0 ? <p className="text-sm text-ink-2">Aún no hay productos. Créalos desde un nicho o con `pnpm db:seed`.</p> : null}
      <p className="text-xs text-ink-2">
        Leyenda: <span className="text-good-text">●</span> {STUDY_CLASS_LABEL.VIABLE} · <span className="text-critical">●</span> {STUDY_CLASS_LABEL.MARGEN_INSUFICIENTE} / {STUDY_CLASS_LABEL.AMAZON_RETAIL} ·{" "}
        <span className="text-warning">●</span> {STUDY_CLASS_LABEL.SIN_ECONOMIA} · <span className="text-ink-2">●</span> {STUDY_CLASS_LABEL.SIN_PRESENCIA}
      </p>
    </div>
  );
}
