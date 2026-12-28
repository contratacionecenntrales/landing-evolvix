import Link from "next/link";
import { RefreshCw, Search } from "lucide-react";
import { CHANNEL_LABEL, SELLER_POLICY, type SellerIntelReport } from "@evolvix/ops";
import { PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { todaysSellerIntel } from "@/lib/sellers";
import { runSellerIntelAction } from "./actions";
import { CHANNELS, CHANNEL_SHORT, Level, n1, OutcomeBadge, pct, StageBadge, usd } from "./shared";

export const dynamic = "force-dynamic";

const select = "h-9 rounded-md border border-line-strong bg-surface px-2.5 text-[13px] text-ink";
const LEVEL_DOT = { ALTA: "bg-critical", MEDIA: "bg-warning", BAJA: "bg-good" } as const;
const CompLevel = ({ level }: { level: "ALTA" | "MEDIA" | "BAJA" }) => (
  <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ink" data-level={level}><span aria-hidden className={`size-1.5 rounded-full ${LEVEL_DOT[level]}`} />{level === "ALTA" ? "Alta" : level === "MEDIA" ? "Media" : "Baja"}</span>
);
const Bar = ({ value }: { value: number }) => (
  <span className="inline-flex items-center gap-2">
    <span className="relative h-1.5 w-20 overflow-hidden rounded-full bg-series-1-track" aria-hidden><span className="absolute inset-y-0 left-0 rounded-full bg-series-1" style={{ width: `${Math.max(2, value)}%` }} /></span>
    <span className="w-9 text-right font-mono text-[12px] tabular-nums text-ink">{n1(value)}</span>
  </span>
);
const COMPONENTS: Array<[keyof SellerIntelReport["niches"][number]["components"], string]> = [
  ["concentration", "Top 3"], ["moat", "Reseñas"], ["amazon", "Amazon"], ["ads", "Publicidad"], ["hijack", "Vend./ficha"], ["priceWar", "Precios"], ["closedDoor", "Puerta"],
];

export default async function SellersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const row = await todaysSellerIntel();
  const r = row?.report ?? null;
  const q = sp.q?.trim().toLowerCase() ?? "";
  const sellers = (r?.sellers ?? []).filter((s) => (!sp.stage || s.stage === sp.stage) && (!sp.outcome || s.outcome === sp.outcome) && (!sp.niche || s.niches.includes(sp.niche))
    && (!q || `${s.name} ${s.sellers.join(" ")} ${s.listings.map((l) => `${l.asin} ${l.title ?? ""}`).join(" ")}`.toLowerCase().includes(q)));
  const filtered = Boolean(sp.stage || sp.outcome || sp.niche || q);
  const newcomers = (r?.sellers ?? []).filter((s) => s.stage === "NUEVO");

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6" data-testid="sellers">
      <PageHeader
        title="Analista de vendedores"
        summary="Quién vende, quién es nuevo, en qué invierte, qué le funciona y qué no, y dónde hay más competencia."
        info={<>
          Lee todas las subidas de Xray de cada nicho (cada una es una foto fechada de la primera página), los anuncios de Meta y las tiendas de TikTok Shop que leyó el
          enjambre y el último barrido del escáner. Vendedor = la marca de la ficha (o el vendedor de la Buy Box si la marca falta o es genérica); Amazon va aparte.
          <strong className="font-medium text-ink"> Nuevo</strong> = vendedor de ≤ {SELLER_POLICY.newMonths} meses. «Le funciona» se mide con la facturación entre exports, la tendencia de 90 días,
          la valoración y la cuota de un vendedor nuevo; «no le funciona», con caídas, una bajada de precio que no vende más o salir de la primera página. Las lecciones
          comparan a los vendedores con y sin cada rasgo: son correlación, no causa, y llevan el tamaño de la muestra. Un canal que los datos no cubren sale «sin dato», nunca «no invierte».
          Solo lee: no crea evaluaciones ni mueve productos ({SELLER_POLICY.version}).
        </>}
        actions={<>
          <Badge>{row ? `${row.mode} · ${row.reportDate}` : SELLER_POLICY.version}</Badge>
          <form action={runSellerIntelAction}><Button type="submit" variant="outline" data-testid="sellers-run"><RefreshCw aria-hidden />Analizar ahora</Button></form>
        </>}
      />

      {!r || !r.sellers.length ? (
        <p className="panel rounded-[10px] p-6 text-[13px] text-ink-2" data-testid="sellers-empty">
          Aún no hay vendedores que analizar: sube el export de Xray de un nicho (casilla Xray del nicho) y el analista lo lee al momento.
        </p>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" aria-label="Resumen" data-testid="sellers-kpis">
            <StatTile label="Vendedores" value={String(r.summary.sellers)} hint={`${usd(r.summary.revenue)}/mes en ${r.summary.niches} nicho(s)`} />
            <StatTile label="Nuevos (≤ 12 meses)" value={String(r.summary.newSellers)} hint={`${r.newcomers.working.length} ya venden`} />
            <StatTile label="Les funciona" value={String(r.summary.works)} hint="facturación o tendencia al alza" />
            <StatTile label="No les funciona" value={String(r.summary.fails)} hint="caen, bajan precio sin vender o salen" />
            <StatTile label="Nichos muy disputados" value={String(r.summary.highCompetition)} hint={`de ${r.summary.niches} con Xray`} />
            <StatTile label="Invierten fuera de Amazon" value={String(r.summary.outsiders)} hint="Meta o TikTok sin ficha en el top" />
          </section>

          {r.dataNotes.length ? (
            <section className="rounded-[10px] border border-line border-l-[3px] border-l-warning bg-surface p-4" aria-label="Qué falta para afinar" data-testid="sellers-notes">
              <h2 className="mb-1.5 text-[13px] font-semibold text-ink">Qué falta para afinar</h2>
              <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-ink-2">{r.dataNotes.map((n) => <li key={n}>{n}</li>)}</ul>
            </section>
          ) : null}

          <div className="grid gap-6 xl:grid-cols-2">
            <section className="panel rounded-[10px]" aria-label="Qué funciona y qué no" data-testid="sellers-lessons">
              <div className="px-5 pt-4">
                <h2 className="text-[14px] font-semibold text-ink">Qué funciona y qué no</h2>
                <p className="text-[12.5px] text-ink-2">Vendedores con señal (sin Amazon): cuántos con cada rasgo les funciona frente a los que no lo tienen.</p>
              </div>
              {r.lessons.length ? (
                <table className="mt-3 w-full text-[13px]">
                  <thead className="border-y border-line text-left text-[12px] text-ink-2">
                    <tr><th className="px-5 py-2 font-medium">Rasgo</th><th className="px-3 py-2 text-right font-medium">Con él</th><th className="px-3 py-2 text-right font-medium">Sin él</th>
                      <th className="px-3 py-2 text-right font-medium">Diferencia</th><th className="px-5 py-2 font-medium">Confianza</th></tr>
                  </thead>
                  <tbody>
                    {r.lessons.map((l) => (
                      <tr key={l.trait} className="border-b border-line last:border-0" data-testid="sellers-lesson" title={`${l.statement} Vendedores: ${l.sellers.join(", ")}`}>
                        <td className="min-w-[14rem] px-5 py-2.5"><span className="font-medium text-ink">{l.trait}</span>
                          <span className={`ml-2 text-[11.5px] font-medium ${l.effect === "AYUDA" ? "text-good-text" : "text-critical"}`}>{l.effect === "AYUDA" ? "ayuda" : "perjudica"}</span></td>
                        <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{l.withWorks}/{l.withN} · {pct(l.withWorks / l.withN)}</td>
                        <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums text-ink-2">{l.withoutWorks}/{l.withoutN} · {pct(l.withoutWorks / l.withoutN)}</td>
                        <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{l.lift > 0 ? "+" : "−"}{n1(Math.abs(l.lift) * 100)} pp</td>
                        <td className="px-5 py-2.5 text-[12.5px] text-ink">{l.confidence === "ALTA" ? "Alta" : l.confidence === "MEDIA" ? "Media" : "Baja"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="px-5 py-5 text-[13px] text-ink-2">Ningún rasgo separa todavía a los que les funciona de los que no (hacen falta al menos {SELLER_POLICY.lessons.minGroup} vendedores con y sin él y {SELLER_POLICY.lessons.minLift * 100} pp de diferencia).</p>}
              <p className="px-5 py-3 text-[12px] text-ink-2">Correlación, no causa. La confianza depende del grupo más pequeño (media desde {SELLER_POLICY.lessons.confidence.medium}, alta desde {SELLER_POLICY.lessons.confidence.high}).</p>
            </section>

            <section className="panel rounded-[10px]" aria-label="Vendedores nuevos" data-testid="sellers-newcomers">
              <div className="px-5 pt-4">
                <h2 className="text-[14px] font-semibold text-ink">Vendedores nuevos</h2>
                <p className="text-[12.5px] text-ink-2">Entraron hace ≤ {SELLER_POLICY.newMonths} meses: cómo entran y si lo consiguen.</p>
              </div>
              {newcomers.length ? (
                <ul className="mt-3 divide-y divide-line border-t border-line">
                  {newcomers.map((s) => (
                    <li key={s.key} className="px-5 py-3" data-testid="sellers-newcomer">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link href={`/vendedores/${encodeURIComponent(s.key)}`} className="font-medium text-ink hover:underline">{s.name}</Link>
                        <OutcomeBadge outcome={s.outcome} />
                      </div>
                      <p className="mt-0.5 text-[12.5px] text-ink-2">{s.summary}</p>
                      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">{CHANNELS.map((c) => <span key={c} className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-2">{CHANNEL_SHORT[c]} <Level inv={s.investments.find((i) => i.channel === c)} compact /></span>)}</div>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-5 py-5 text-[13px] text-ink-2">Ningún vendedor de ≤ {SELLER_POLICY.newMonths} meses en las primeras páginas analizadas.</p>}
              {r.newcomers.working.length ? (
                <p className="border-t border-line px-5 py-3 text-[12.5px] text-ink">
                  <span className="font-medium">Los nuevos que venden usan: </span>
                  {r.newcomers.playbook.filter((p) => p.used).map((p) => `${CHANNEL_LABEL[p.channel].toLowerCase()} (${p.used} de ${p.of})`).join(" · ") || "ningún canal medible en los datos"}.
                </p>
              ) : null}
            </section>
          </div>

          <section className="panel rounded-[10px]" aria-label="Competencia por nicho" data-testid="sellers-niches">
            <div className="px-5 pt-4">
              <h2 className="text-[14px] font-semibold text-ink">Competencia por nicho</h2>
              <p className="text-[12.5px] text-ink-2">0-100 (100 = más difícil): concentración, foso de reseñas, Amazon, publicidad, vendedores por ficha, guerra de precios y puerta de entrada.</p>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="border-y border-line text-left text-[12px] text-ink-2">
                  <tr><th className="px-5 py-2 font-medium">Nicho</th><th className="px-3 py-2 font-medium">Competencia</th><th className="px-3 py-2 font-medium">Nivel</th>
                    {COMPONENTS.map(([, l]) => <th key={l} className="px-2 py-2 text-right font-medium">{l}</th>)}
                    <th className="px-5 py-2 font-medium">Puerta de entrada</th></tr>
                </thead>
                <tbody>
                  {r.niches.map((n) => (
                    <tr key={n.projectId} className="border-b border-line align-top last:border-0" data-testid="sellers-niche">
                      <td className="px-5 py-2.5"><Link href={`/nichos/${n.projectId}`} className="font-medium text-ink hover:underline">{n.name}</Link>
                        <div className="text-[11.5px] text-ink-2">{n.sellers} vendedores · {usd(n.topRevenue)}/mes en el top · {n.snapshots} Xray</div></td>
                      <td className="px-3 py-2.5"><Bar value={n.score} /></td>
                      <td className="px-3 py-2.5"><CompLevel level={n.level} /></td>
                      {COMPONENTS.map(([k, l]) => <td key={l} className="px-2 py-2.5 text-right font-mono text-[12px] tabular-nums text-ink">{n.components[k] === null ? <span className="text-ink-2">—</span> : Math.round(n.components[k]! * 100)}</td>)}
                      <td className="max-w-sm px-5 py-2.5 text-[12.5px] text-ink-2">{n.openDoor}{n.reasons.length ? <div className="mt-1 text-[11.5px]">{n.reasons.join(" · ")}</div> : null}
                        {n.missing.length ? <div className="mt-1 text-[11.5px]">Sin dato: {n.missing.join(", ")}.</div> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel rounded-[10px]" aria-label="Vendedores" data-testid="sellers-table">
            <div className="flex flex-wrap items-end justify-between gap-3 px-5 pt-4">
              <div>
                <h2 className="text-[14px] font-semibold text-ink">Todos los vendedores</h2>
                <p className="text-[12.5px] text-ink-2">{filtered ? `${sellers.length} de ${r.sellers.length}` : r.sellers.length} vendedores por facturación al mes. Pasa el ratón por un canal para ver la evidencia.</p>
              </div>
              <form className="flex flex-wrap items-center gap-2" method="get">
                <label className="sr-only" htmlFor="q">Buscar</label>
                <input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="Marca, vendedor o ASIN" className={`${select} w-48`} />
                <label className="sr-only" htmlFor="stage">Etapa</label>
                <select id="stage" name="stage" defaultValue={sp.stage ?? ""} className={select}>
                  <option value="">Todas las etapas</option><option value="NUEVO">Nuevos</option><option value="ESTABLECIDO">Establecidos</option><option value="AMAZON">Amazon</option>
                </select>
                <label className="sr-only" htmlFor="outcome">Resultado</label>
                <select id="outcome" name="outcome" defaultValue={sp.outcome ?? ""} className={select}>
                  <option value="">Todos los resultados</option><option value="FUNCIONA">Les funciona</option><option value="NO_FUNCIONA">No les funciona</option><option value="ESTABLE">Estables</option><option value="SIN_SEÑAL">Sin señal</option>
                </select>
                <label className="sr-only" htmlFor="niche">Nicho</label>
                <select id="niche" name="niche" defaultValue={sp.niche ?? ""} className={select}>
                  <option value="">Todos los nichos</option>{r.niches.map((n) => <option key={n.projectId} value={n.name}>{n.name}</option>)}
                </select>
                <Button type="submit" variant="outline"><Search aria-hidden />Filtrar</Button>
              </form>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="border-y border-line text-left text-[12px] text-ink-2">
                  <tr><th className="px-5 py-2 font-medium">Vendedor</th><th className="px-3 py-2 font-medium">Etapa</th><th className="px-3 py-2 text-right font-medium">Factura/mes</th>
                    <th className="px-3 py-2 text-right font-medium">Cuota</th><th className="px-3 py-2 text-right font-medium">90 días</th><th className="px-3 py-2 text-right font-medium">Entre Xray</th>
                    <th className="px-3 py-2 text-right font-medium">★</th>
                    {CHANNELS.map((c) => <th key={c} className="px-2 py-2 font-medium">{CHANNEL_SHORT[c]}</th>)}
                    <th className="px-5 py-2 font-medium">Resultado</th></tr>
                </thead>
                <tbody>
                  {sellers.map((s) => (
                    <tr key={s.key} className="border-b border-line last:border-0 hover:bg-surface-2" data-testid="sellers-row">
                      <td className="px-5 py-2.5"><Link href={`/vendedores/${encodeURIComponent(s.key)}`} className="font-medium text-ink hover:underline">{s.name}</Link>
                        <div className="text-[11.5px] text-ink-2">{[s.country, s.fulfillment.join("/"), `${s.listings.filter((l) => !l.dropped).length} ficha(s)`].filter(Boolean).join(" · ")}</div></td>
                      <td className="px-3 py-2.5"><StageBadge stage={s.stage} />{s.sellerAgeMonths !== null ? <span className="ml-1.5 font-mono text-[11.5px] text-ink-2">{s.sellerAgeMonths} m</span> : null}</td>
                      <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{s.listings.every((l) => l.dropped) ? <span className="font-sans text-[12px] text-ink-2">salió del top</span> : usd(s.totals.revenue)}</td>
                      <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{pct(s.totals.share)}</td>
                      <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{pct(s.totals.trend90d, true)}</td>
                      <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{pct(s.totals.revenueDelta, true)}</td>
                      <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums">{n1(s.totals.rating)}</td>
                      {CHANNELS.map((c) => <td key={c} className="px-2 py-2.5"><Level inv={s.investments.find((i) => i.channel === c)} compact /></td>)}
                      <td className="px-5 py-2.5"><OutcomeBadge outcome={s.outcome} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!sellers.length ? <p className="px-5 py-6 text-[13px] text-ink-2">Ningún vendedor con esos filtros.</p> : null}
            </div>
          </section>

          <div className="grid gap-6 xl:grid-cols-2">
            <section className="panel rounded-[10px]" aria-label="Productos con más competencia" data-testid="sellers-contested">
              <div className="px-5 pt-4">
                <h2 className="text-[14px] font-semibold text-ink">Productos con más competencia</h2>
                <p className="text-[12.5px] text-ink-2">Los del pipeline por la competencia de su nicho; los del escáner por ofertas, fichas y Amazon.</p>
              </div>
              <table className="mt-3 w-full text-[13px]">
                <thead className="border-y border-line text-left text-[12px] text-ink-2">
                  <tr><th className="px-5 py-2 font-medium">Producto</th><th className="px-3 py-2 font-medium">Origen</th><th className="px-3 py-2 font-medium">Competencia</th><th className="px-5 py-2 font-medium">Nivel</th></tr>
                </thead>
                <tbody>
                  {r.contested.map((c) => (
                    <tr key={`${c.source}-${c.id}`} className="border-b border-line align-top last:border-0" data-testid="sellers-contested-row">
                      <td className="px-5 py-2.5"><Link href={c.href} className="line-clamp-1 max-w-[22rem] font-medium text-ink hover:underline">{c.name}</Link>
                        <div className="line-clamp-2 max-w-[22rem] text-[11.5px] text-ink-2">{c.niche ? `${c.niche} · ` : ""}{c.detail}</div></td>
                      <td className="px-3 py-2.5 text-[12.5px] text-ink-2">{c.source === "PIPELINE" ? "Pipeline" : "Escáner"}</td>
                      <td className="px-3 py-2.5"><Bar value={c.competition} /></td>
                      <td className="px-5 py-2.5"><CompLevel level={c.level} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!r.contested.length ? <p className="px-5 py-5 text-[13px] text-ink-2">Sin productos que comparar: haz un barrido en el escáner o sube un Xray.</p> : null}
            </section>

            <section className="panel rounded-[10px]" aria-label="Invierten fuera de Amazon" data-testid="sellers-outsiders">
              <div className="px-5 pt-4">
                <h2 className="text-[14px] font-semibold text-ink">Invierten fuera de la primera página de Amazon</h2>
                <p className="text-[12.5px] text-ink-2">Marcas con anuncios en Meta o productos en TikTok Shop que no están en el top de los nichos: competencia que llega por otro lado.</p>
              </div>
              {r.outsiders.length ? (
                <ul className="mt-3 divide-y divide-line border-t border-line">
                  {r.outsiders.map((o) => (
                    <li key={o.name} className="px-5 py-2.5" data-testid="sellers-outsider">
                      <div className="flex flex-wrap items-center gap-2"><span className="font-medium text-ink">{o.name}</span>
                        {o.channels.map((c) => <span key={c} className="rounded-md bg-surface-2 px-1.5 text-[11px] text-ink-2">{c === "META" ? "Meta" : "TikTok Shop"}</span>)}
                        {o.aliases.length ? <span className="text-[11.5px] text-ink-2">también «{o.aliases.join("», «")}»</span> : null}</div>
                      <p className="text-[12.5px] text-ink-2">{o.detail}</p>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-5 py-5 text-[13px] text-ink-2">Ninguna marca invierte en Meta o TikTok Shop fuera de las primeras páginas analizadas (o el enjambre aún no los ha leído).</p>}
            </section>
          </div>

          <p className="font-mono text-[11.5px] text-ink-2">{r.policyVersion} · hash {r.inputHash.slice(0, 16)} · calculado {new Date(r.generatedAt).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" })}{row ? ` · ${row.trigger}` : ""}</p>
        </>
      )}
    </div>
  );
}
