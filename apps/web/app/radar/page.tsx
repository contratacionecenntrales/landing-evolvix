import Link from "next/link";
import type { AdInsight, JarvisProposal, MetaAd, Opportunity, TikTokProduct } from "@evolvix/intelligence";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { compact, int, money, pct } from "@/lib/format";
import { getSwarm } from "@/lib/swarm";
import { cn } from "@/lib/utils";
import { sendToValidationAction } from "./actions";
import { LiveRefresh } from "./live-refresh";

export const dynamic = "force-dynamic";

const HOOK_LABEL: Record<string, string> = {
  PROBLEM: "Problema", DEMO: "Demostración", BEFORE_AFTER: "Antes/después", POV: "POV", QUESTION: "Pregunta",
  SHOCK: "Choque", OFFER: "Oferta", SOCIAL_PROOF: "Prueba social",
};
const ANGLE_LABEL: Record<string, string> = {
  PROBLEM_SOLUTION: "Problema → solución", SOCIAL_PROOF: "Prueba social", DISCOUNT: "Descuento", BUNDLE: "Bundle",
  GUARANTEE: "Garantía", URGENCY: "Urgencia", GIFT: "Regalo", DEMO: "Demostración",
};
const FUNNEL_LABEL: Record<string, string> = {
  AMAZON: "→ Amazon", TIKTOK_SHOP: "→ TikTok Shop", SHOPIFY_STORE: "→ tienda propia", MARKETPLACE_OTHER: "→ otro marketplace", UNKNOWN: "embudo desconocido",
};
const ACTION = {
  VALIDATE: { label: "JARVIS: validar", tone: "border-good text-good-text" },
  MORE_DATA: { label: "JARVIS: más datos", tone: "border-warning" },
  DISCARD: { label: "JARVIS: descartar", tone: "border-critical text-critical" },
} as const;
const FINISHED = ["SUCCEEDED", "PARTIAL", "FAILED"];

export default async function RadarPage({ searchParams }: { searchParams: Promise<{ mission?: string }> }) {
  const sp = await searchParams;
  const { repo } = getSwarm();
  const missionId = sp.mission ?? (await repo.latestMissionId());
  if (!missionId) {
    return (
      <Card className="mx-auto max-w-3xl">
        <CardHeader><CardTitle>Radar Viral &amp; Ad Spy</CardTitle><CardDescription>Aún no hay misiones del enjambre.</CardDescription></CardHeader>
        <CardContent><Link href="/sala-de-juntas" className="underline">Lanza una misión en la Sala de Juntas →</Link></CardContent>
      </Card>
    );
  }
  const [loaded, tiktok, meta, brief, missions, lastEventId] = await Promise.all([
    repo.loadMission(missionId), repo.latestReport("TIKTOK", missionId), repo.latestReport("META_ADS", missionId),
    repo.briefOf(missionId), repo.listMissions(10), repo.lastEventId(),
  ]);
  if (!loaded) return <p className="text-sm text-ink-2">Misión no encontrada.</p>;
  const { mission } = loaded;
  const running = !FINISHED.includes(mission.status);

  const products = (tiktok?.report.items ?? []) as unknown as TikTokProduct[];
  const tkScores = tiktok?.report.scores ?? {};
  const hooksByProduct = (tiktok?.report.extra.hooksByProduct ?? {}) as Record<string, Record<string, number>>;
  const hookTotals = (tiktok?.report.extra.hooks ?? {}) as Record<string, number>;
  const ads = (meta?.report.items ?? []) as unknown as MetaAd[];
  const insights = (meta?.report.extra.ads ?? {}) as Record<string, AdInsight>;
  // One card per advertiser: its best-scoring ad (items are ranked), with the variant count
  const byPage = new Map<string, MetaAd>();
  for (const a of ads) if (!byPage.has(a.pageId || a.pageName)) byPage.set(a.pageId || a.pageName, a);
  const lead = [...byPage.values()];
  const winners = lead.filter((a) => insights[a.id]?.winner);
  const otherAds = lead.filter((a) => !insights[a.id]?.winner);
  const proposals = new Map((mission.review?.proposals ?? []).map((p) => [p.opportunityKey, p]));

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-ink-2">War Room · Pantalla 2</p>
          <h1 className="text-xl font-semibold">Radar Viral &amp; Ad Spy</h1>
          <p className="text-sm text-ink-2">
            «{mission.plan.query}» · {mission.plan.markets.join(", ")} · {mission.mode}{" "}
            · <Link href={`/sala-de-juntas?mission=${mission.id}`} className="underline">ver en la Sala de Juntas</Link>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {running ? <LiveRefresh missionId={mission.id} after={lastEventId} /> : null}
          <form className="flex items-center gap-2" action="/radar">
            <select name="mission" defaultValue={mission.id} className="h-8 max-w-72 rounded-md border border-line bg-surface px-2 text-xs" aria-label="Misión">
              {missions.map((m) => <option key={m.id} value={m.id}>{m.query.slice(0, 60)} · {m.createdAt.toLocaleDateString("es-ES")}</option>)}
            </select>
            <Button size="sm" variant="outline" type="submit">Ver</Button>
          </form>
        </div>
      </header>

      {brief ? <Opportunities opps={brief.opportunities} proposals={proposals} missionId={mission.id} headline={brief.headline} /> : (
        <Card><CardContent className="py-6 text-sm text-ink-2">{running ? "El Head of Market Intelligence aún está consolidando…" : "Esta misión no produjo Executive Brief."}</CardContent></Card>
      )}

      <section aria-labelledby="viral" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="viral" className="text-sm font-semibold">Productos virales en TikTok Shop {tiktok ? `· ${products.length}` : ""}</h2>
          {tiktok ? <span className="text-xs text-ink-2">{tiktok.report.stats.fetched - tiktok.report.stats.kept} descartados como ruido · hash #{tiktok.report.inputHash.slice(0, 8)}</span> : null}
        </div>
        {Object.keys(hookTotals).length ? <HookBars totals={hookTotals} /> : null}
        {products.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((p) => <TikTokCard key={p.id} p={p} score={tkScores[p.id]?.score ?? 0} hooks={hooksByProduct[p.id] ?? {}} />)}
          </div>
        ) : <p className="text-sm text-ink-2">{running ? "El TikTok Shop & Viral Spy sigue trabajando…" : "Sin informe de TikTok en esta misión."}</p>}
      </section>

      <section aria-labelledby="ads" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="ads" className="text-sm font-semibold">Anunciantes ganadores en Meta {meta ? `· ${winners.length} de ${lead.length} (${ads.length} anuncios)` : ""}</h2>
          {meta ? <span className="text-xs text-ink-2">ganador = activo ≥ 30 días sin parar · {meta.report.stats.fetched - meta.report.stats.kept} anuncios de &lt; 7 días descartados</span> : null}
        </div>
        {meta ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {winners.map((a) => <AdCard key={a.id} ad={a} ins={insights[a.id]!} score={meta.report.scores[a.id]?.score ?? 0} />)}
            </div>
            {otherAds.length ? (
              <details className="text-sm">
                <summary className="cursor-pointer text-ink-2">{otherAds.length} anunciantes en prueba (aún sin longevidad de ganador)</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {otherAds.map((a) => <AdCard key={a.id} ad={a} ins={insights[a.id]!} score={meta.report.scores[a.id]?.score ?? 0} />)}
                </div>
              </details>
            ) : null}
          </>
        ) : <p className="text-sm text-ink-2">{running ? "El Meta Ads Library Spy sigue trabajando…" : "Sin informe de Meta en esta misión."}</p>}
      </section>
    </div>
  );
}

function HookBars({ totals }: { totals: Record<string, number> }) {
  const rows = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  const max = Math.max(...rows.map((r) => r[1]));
  const sum = rows.reduce((s, r) => s + r[1], 0);
  return (
    <Card>
      <CardHeader><CardTitle>Desglose de hooks (primeros 3 s de los vídeos top)</CardTitle></CardHeader>
      <CardContent className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[110px_1fr_70px] items-center gap-2 text-xs">
            <span>{HOOK_LABEL[k] ?? k}</span>
            <div className="h-2 rounded bg-series-1-track"><div className="h-full rounded bg-series-1" style={{ width: `${(v / max) * 100}%` }} /></div>
            <span className="text-right tabular-nums text-ink-2">{v} · {pct(v / sum, 0)}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function TikTokCard({ p, score, hooks }: { p: TikTokProduct; score: number; hooks: Record<string, number> }) {
  const growth = p.salesPrev7d > 0 ? p.sales7d / p.salesPrev7d - 1 : null;
  const top = Object.entries(hooks).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const spark = p.dailySales.length > 1 ? p.dailySales : null;
  return (
    <Card className="flex flex-col overflow-hidden" data-testid="tiktok-card">
      {p.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.imageUrl} alt={p.title} className="aspect-square w-full bg-surface-2 object-cover" loading="lazy" />
      ) : <div className="aspect-square w-full bg-surface-2" />}
      <CardContent className="flex flex-1 flex-col gap-2 p-3 text-xs">
        <div className="flex items-start justify-between gap-2">
          <span className="line-clamp-2 text-sm font-medium">{p.title}</span>
          <Badge className="shrink-0">{p.market}</Badge>
        </div>
        <div className="grid grid-cols-2 gap-1 text-ink-2">
          <span>Ventas/día <strong className="text-ink">{int(p.sales7d / 7)}</strong></span>
          <span>7 d vs 7 d <strong className={cn(growth !== null && growth >= 0 ? "text-good-text" : "text-critical")}>{growth !== null ? `${growth >= 0 ? "+" : ""}${pct(growth, 0)}` : "—"}</strong></span>
          <span>Creadores <strong className="text-ink">{int(p.creators)}</strong></span>
          <span>Comisión <strong className="text-ink">{p.commissionRate !== null ? pct(p.commissionRate, 0) : "—"}</strong></span>
          <span>Precio <strong className="text-ink">{money(p.price, p.currency)}</strong></span>
          <span>Engagement <strong className="text-ink">{p.engagementRate !== null ? pct(p.engagementRate) : "—"}</strong></span>
        </div>
        {spark ? <Sparkline values={spark} /> : null}
        <div className="flex flex-wrap gap-1">
          {top.map(([k, v]) => <Badge key={k} className="text-[10px]">{HOOK_LABEL[k] ?? k} ×{v}</Badge>)}
        </div>
        {p.topVideos[0] ? <p className="line-clamp-2 italic text-ink-2">“{p.topVideos[0].hookText}” · {compact(p.topVideos[0].views)} vistas</p> : null}
        <div className="mt-auto flex items-center gap-2 pt-1">
          <div className="h-1.5 flex-1 rounded bg-line"><div className="h-full rounded bg-accent" style={{ width: `${Math.round(score * 100)}%` }} /></div>
          <span className="font-mono tabular-nums">{Math.round(score * 100)}</span>
        </div>
      </CardContent>
    </Card>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const w = 120, h = 24, max = Math.max(...values), min = Math.min(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / (max - min || 1)) * h}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-6 w-full" role="img" aria-label={`Ventas diarias: de ${values[0]} a ${values.at(-1)}`}>
      <polyline points={pts} fill="none" stroke="var(--series-1)" strokeWidth="1.5" />
    </svg>
  );
}

function AdCard({ ad, ins, score }: { ad: MetaAd; ins: AdInsight; score: number }) {
  return (
    <Card className="flex flex-col overflow-hidden" data-testid="ad-card">
      {ad.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={ad.imageUrl} alt={ad.title || ad.pageName} className="aspect-video w-full bg-surface-2 object-cover" />
      ) : (
        <div className="flex aspect-video w-full items-center justify-center bg-surface-2 p-4 text-center text-xs text-ink-2">
          Graph API (UE): sin creatividad en la respuesta.{ad.snapshotUrl ? <> <a href={ad.snapshotUrl} className="underline" target="_blank" rel="noreferrer">Ver en la Ad Library</a></> : null}
        </div>
      )}
      <CardContent className="flex flex-1 flex-col gap-2 p-3 text-xs">
        <div className="flex items-start justify-between gap-2">
          <span className="font-medium">{ad.pageName}</span>
          {ins.winner ? <Badge className="border-good text-good-text">ganador</Badge> : <Badge>en prueba</Badge>}
        </div>
        <p className="line-clamp-3 text-ink-2">{ad.title ? <strong className="text-ink">{ad.title}. </strong> : null}{ad.body}</p>
        <div className="grid grid-cols-2 gap-1 text-ink-2">
          <span>Activo <strong className="text-ink">{ins.days} días</strong></span>
          <span>Variantes <strong className="text-ink">{ins.variants}</strong></span>
          <span>Países <strong className="text-ink">{ins.countries.join(", ")}</strong></span>
          <span>{FUNNEL_LABEL[ins.funnel] ?? ins.funnel} {ins.domain ? <strong className="text-ink">{ins.domain}</strong> : null}</span>
        </div>
        <div className="flex flex-wrap gap-1">
          {ins.angles.map((a) => <Badge key={a} className="text-[10px]">{ANGLE_LABEL[a] ?? a}</Badge>)}
          {ins.offers.filter((o) => !ins.angles.some((a) => (ANGLE_LABEL[a] ?? a).toLowerCase() === o.toLowerCase())).map((o) => <Badge key={o} className="border-accent text-[10px] text-accent-strong">{o}</Badge>)}
        </div>
        <div className="mt-auto flex items-center gap-2 pt-1 text-ink-2">
          <span>{ad.source === "META_GRAPH" ? "Graph ads_archive" : "scraper Ad Library"}</span>
          <span className="ml-auto font-mono tabular-nums text-ink">{Math.round(score * 100)}</span>
        </div>
      </CardContent>
    </Card>
  );
}

function Opportunities({ opps, proposals, missionId, headline }: { opps: Opportunity[]; proposals: Map<string, JarvisProposal>; missionId: string; headline: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Oportunidades consolidadas por el Head of Market Intelligence</CardTitle>
        <CardDescription>{headline} · El margen es de cribado (estimado); la decisión exige la validación de 12 puntos.</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <thead>
            <tr><Th>Producto</Th><Th className="text-right">Puntuación</Th><Th>Señales</Th><Th>Margen de cribado</Th><Th>Fábrica</Th><Th>Propuesta</Th><Th /></tr>
          </thead>
          <tbody>
            {opps.map((o) => {
              const p = proposals.get(o.key);
              const best = [...o.margins].filter((m) => m.margin !== null).sort((a, b) => b.margin! - a.margin!)[0];
              return (
                <tr key={o.key} data-testid="opportunity-row">
                  <Td>
                    <div className="flex items-center gap-2">
                      {o.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={o.imageUrl} alt="" className="size-10 rounded bg-surface-2 object-cover" />
                      ) : null}
                      <div>
                        <div className="font-medium">{o.name}</div>
                        <div className="text-xs text-ink-2">confianza {o.confidence === "HIGH" ? "alta" : o.confidence === "MEDIUM" ? "media" : "baja"} · cobertura {pct(o.coverage, 0)}</div>
                      </div>
                    </div>
                  </Td>
                  <Td className="text-right font-mono tabular-nums">{Math.round(o.score * 100)}</Td>
                  <Td className="text-xs">
                    <div className="flex flex-col gap-0.5">
                      {o.tiktok ? <span>TikTok {int(o.tiktok.dailySales)}/día · {o.tiktok.growth7d >= 0 ? "+" : ""}{pct(o.tiktok.growth7d, 0)}</span> : null}
                      {o.ads ? <span>Meta {o.ads.winners} ganadores · máx. {o.ads.maxDaysActive} d</span> : null}
                      {o.arbitrage && o.arbitrage.direction !== "NONE" ? <span>Brecha {o.arbitrage.direction === "US_TO_EU" ? "US → EU" : "EU → US"} {o.arbitrage.bestTarget ? `(${o.arbitrage.bestTarget.replace("AMAZON_", "")})` : ""} {pct(o.arbitrage.gapScore, 0)}</span> : null}
                      {o.conflicts.length ? <span className="text-critical">{o.conflicts.length} conflicto(s)</span> : null}
                    </div>
                  </Td>
                  <Td className="text-xs">{best ? <>{pct(best.margin!, 0)} <span className="text-ink-2">({best.marketplace.replace("AMAZON_", "Amazon ")} a {money(best.price, best.currency)})</span></> : "—"}</Td>
                  <Td className="text-xs">{o.factory ? <>{money(o.factory.unitCostUsd)} · MOQ {int(o.factory.moq)}<div className="text-ink-2">{o.factory.platform} · {o.factory.productionDays ?? "?"} d</div></> : <span className="text-ink-2">sin oferta</span>}</Td>
                  <Td className="text-xs">
                    {p ? <><Badge className={ACTION[p.action].tone}>{ACTION[p.action].label}</Badge><div className="mt-1 max-w-64 text-ink-2">{p.reason}</div></> : "—"}
                  </Td>
                  <Td>
                    {p?.action !== "DISCARD" ? (
                      <form action={sendToValidationAction.bind(null, missionId, o.key)}>
                        <Button size="sm" variant={p?.action === "VALIDATE" ? "default" : "outline"} type="submit">Enviar a validación de 12 puntos</Button>
                      </form>
                    ) : null}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </CardContent>
    </Card>
  );
}
