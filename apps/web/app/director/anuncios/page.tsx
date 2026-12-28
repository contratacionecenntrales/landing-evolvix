import Link from "next/link";
import { Download, FlaskConical, Play, Sparkles } from "lucide-react";
import type { AdAnalysis, AdRoundPlan, ComponentStat } from "@evolvix/ops";
import { PageHeader, linkButton } from "@/components/page-header";
import { StatTile } from "@/components/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { getAdBrain } from "@/lib/adbrain";
import { demoAdResultsAction, nextAdRoundAction, startAdRoundAction } from "./actions";
import { ResultsUpload } from "./upload";

export const dynamic = "force-dynamic";

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${(v * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })} %`);
const int = (v: number) => v.toLocaleString("es-ES");
const money = (v: number | null | undefined, cur: string) => (v === null || v === undefined ? "—" : v.toLocaleString("es-ES", { style: "currency", currency: cur }));

/** The method as a flow: what the room does, step by step, with the live numbers of this round. */
function Flow({ plan, analysis }: { plan: AdRoundPlan; analysis: AdAnalysis | null }) {
  const steps = plan.round === 1
    ? [
      { k: "Ganchos", v: `${plan.hooks.length}`, d: "primeros 5 s, ángulos distintos" },
      { k: "Cuerpos", v: `${plan.meats.length}`, d: "enseñar · romper creencia · demostrar" },
      { k: "Llamadas", v: `${plan.ctas.length}`, d: "al final del anuncio" },
      { k: "Anuncios", v: int(plan.ads.length), d: `${plan.production.clips} clips grabados` },
    ]
    : [
      { k: "Control", v: plan.control?.adId ?? "—", d: "el anuncio a batir" },
      { k: "Ganadores", v: `${plan.hooks.filter((h) => h.origin === "GANADOR").length}`, d: "mismo texto, otro fondo" },
      { k: "Nuevos", v: `${plan.hooks.filter((h) => h.origin === "NUEVO" && h.id !== plan.control?.hookId).length}`, d: "de los ángulos ganadores" },
      { k: "Anuncios", v: int(plan.ads.length), d: "con el mejor cuerpo y llamada" },
    ];
  const after = [
    { k: "Top 5 ganchos", v: analysis ? `${analysis.topHooks.length}` : "…", d: "vistas de 3 s / impresiones" },
    { k: "Mejor cuerpo", v: analysis?.bestMeat?.id ?? "…", d: "siguen viendo tras el gancho" },
    { k: "Mejor llamada", v: analysis?.bestCta?.id ?? "…", d: "clics y compras" },
    { k: "Control", v: analysis?.control?.adId ?? "…", d: analysis?.newControl ? "nuevo: batió al anterior" : "lo que la próxima ronda intenta batir" },
  ];
  const Box = ({ s, on }: { s: { k: string; v: string; d: string }; on: boolean }) => (
    <div className={`min-w-0 flex-1 rounded-lg border px-3 py-2.5 ${on ? "border-line-strong bg-surface" : "border-dashed border-line bg-surface-2 text-ink-2"}`}>
      <div className="text-[11.5px] text-ink-2">{s.k}</div>
      <div className="truncate font-mono text-[17px] font-semibold tabular-nums">{s.v}</div>
      <div className="truncate text-[11.5px] text-ink-2">{s.d}</div>
    </div>
  );
  return (
    <div className="flex flex-col gap-2" data-testid="ads-flow">
      <div className="flex flex-wrap items-stretch gap-2">{steps.map((s, i) => <Box key={i} s={s} on />)}</div>
      <div className="pl-1 text-[12px] text-ink-2">↓ se publican, corren con el mismo presupuesto por anuncio y se sube el export ↓</div>
      <div className="flex flex-wrap items-stretch gap-2">{after.map((s, i) => <Box key={i} s={s} on={!!analysis} />)}</div>
    </div>
  );
}

function StatCell({ s }: { s: ComponentStat | undefined }) {
  if (!s) return <Td className="text-ink-2">—</Td>;
  return <Td className="font-mono tabular-nums whitespace-nowrap">{pct(s.rate)}<span className="ml-1 text-[11px] text-ink-2">{s.enough ? `n=${int(s.sample)}` : "pocos datos"}</span></Td>;
}

export default async function AdBrainPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const o = await getAdBrain().overview(sp.ronda);
  const r = o.selected;

  if (!o.input) {
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <PageHeader title="Cerebro de anuncios" testId="ads-title" summary={o.reason} eyebrow={<Link href="/director" className="hover:text-ink">Director de Proyecto</Link>} />
      </div>
    );
  }

  const plan = r?.plan;
  const a = r?.analysis ?? null;
  const hookStat = new Map(a?.hooks.map((h) => [h.id, h]) ?? []);
  const top = new Set(a?.topHooks.map((h) => h.id) ?? []);
  const cur = plan?.currency ?? o.input.currency;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5" data-testid="ad-brain">
      <PageHeader
        testId="ads-title"
        eyebrow={<Link href="/director" className="hover:text-ink">Director de Proyecto</Link>}
        title={<>Cerebro de anuncios · «{o.input.product}»</>}
        summary="Muchos ganchos, pocos cuerpos y pocas llamadas: se prueba todo contra todo, se queda lo que gana y la siguiente ronda intenta batirlo."
        actions={r ? (
          <>
            <a className={linkButton} href={`/director/anuncios/csv?ronda=${r.id}`} data-testid="ads-sheet"><Download aria-hidden />Hoja para el editor</a>
            {r.status === "ANALYZED" ? <form action={nextAdRoundAction.bind(null, r.id)}><Button type="submit" data-testid="ads-next"><Sparkles aria-hidden />Preparar la ronda {r.round + 1}</Button></form> : null}
          </>
        ) : (
          <form action={startAdRoundAction}><Button type="submit" data-testid="ads-start"><Play aria-hidden />Preparar la ronda 1</Button></form>
        )}
        meta={<><span>Política {o.policy.version}</span><span>Modo {o.mode}</span>{r ? <span>Ronda {r.round} · {r.status === "ANALYZED" ? "analizada" : "por publicar"}</span> : null}</>}
        info={<>
          <p>Ronda 1: {o.policy.matrix.hooks} ganchos de ≤ {o.policy.matrix.hookSeconds} s (8 ángulos: problema, demostración, antes y después, POV, pregunta, choque, oferta y prueba social) × 3 cuerpos (enseñar, romper una creencia, demostrar) × 3 llamadas = {o.policy.matrix.hooks * 9} anuncios. Se graban {o.policy.matrix.hooks + 6} clips, no 450: el editor los combina.</p>
          <p className="mt-2">Los textos salen solo de datos medidos del producto: keywords con su volumen, defectos de la competencia que la fábrica corrige (reseñas 1-3★), medidas reales y precio del plan. No se promete lo que no tiene arreglo ni certificados que no están obtenidos.</p>
          <p className="mt-2">Gancho = vistas de 3 s / impresiones; cuerpo = quien sigue viendo / vistas de 3 s; llamada = clics y compras. Cada tasa se acerca a la media mientras tiene pocos datos (no gana un gancho por suerte con 200 impresiones). Un retador solo sustituye al control si lo supera en compras por impresión con significación (z ≥ 1,96). Es correlación medida en la ronda, no ley.</p>
          <p className="mt-2">El sistema prepara, lee y decide qué probar; grabar, montar y publicar los anuncios lo hace una persona. El CPM es una referencia, no un precio medido.</p>
        </>}
      />

      {!r || !plan ? (
        <Card><CardContent className="py-6 text-sm text-ink-2">Aún no hay rondas. «Preparar la ronda 1» escribe los {o.policy.matrix.hooks} ganchos, 3 cuerpos y 3 llamadas para «{o.input.product}» a {money(o.input.price, o.input.currency)}.</CardContent></Card>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="ads-kpis">
            <StatTile label="Anuncios" value={int(plan.ads.length)} hint={plan.formula} />
            <StatTile label="Clips a grabar" value={int(plan.production.clips)} hint={`${plan.production.hookClips} ganchos · ${plan.production.meatClips} cuerpos · ${plan.production.ctaClips} llamadas`} />
            <StatTile label="Coste máximo por compra" value={money(plan.maxCpa, cur)} hint="beneficio por unidad antes de publicidad" />
            <StatTile label="Presupuesto de prueba (ref.)" value={money(plan.budget.spendUsd, "USD")} hint={`${int(plan.budget.impressions)} impresiones a ${money(plan.budget.referenceCpmUsd, "USD")} de CPM`} />
          </section>

          <Card><CardContent className="pt-5"><Flow plan={plan} analysis={a} /></CardContent></Card>

          {o.rounds.length > 1 ? (
            <nav className="flex flex-wrap gap-2 text-[12.5px]" data-testid="ads-rounds">
              {o.rounds.map((x) => (
                <Link key={x.id} href={`/director/anuncios?ronda=${x.id}`} className={`rounded-md border px-2.5 py-1 ${x.id === r.id ? "border-line-strong bg-surface font-medium" : "border-line text-ink-2 hover:text-ink"}`}>
                  Ronda {x.round}{x.controlAdId ? ` · control ${x.controlAdId}` : ""}
                </Link>
              ))}
            </nav>
          ) : null}

          <Card data-testid="ads-results">
            <CardHeader>
              <CardTitle>Resultados de la ronda {r.round}</CardTitle>
              <CardDescription>El nombre de cada anuncio debe llevar su código (por ejemplo {plan.ads[0]?.id}); el sistema casa las filas por ese código y nunca adivina.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap items-end gap-3">
                <ResultsUpload roundId={r.id} />
                {o.mode === "SANDBOX" ? (
                  <form action={demoAdResultsAction.bind(null, r.id)}>
                    <Button variant="outline" type="submit" data-testid="ads-demo"><FlaskConical aria-hidden />Resultados de demostración</Button>
                  </form>
                ) : null}
              </div>
              {r.resultsSource ? <p className="text-[12.5px] text-ink-2">Fuente: {r.resultsSource === "DEMO" ? "demostración SANDBOX (aritmética fija sobre el código del anuncio; enseña el método, no cómo rinden anuncios reales)" : r.resultsSource}</p> : null}
              {r.results?.errors.length ? (
                <details className="text-[12.5px]"><summary className="cursor-pointer text-warning">{r.results.errors.length} filas sin leer</summary>
                  <ul className="mt-2 list-disc pl-5 text-ink-2">{r.results.errors.slice(0, 30).map((e) => <li key={e}>{e}</li>)}</ul></details>
              ) : null}
              {a ? (
                <div className="flex flex-col gap-4" data-testid="ads-analysis">
                  <p className="text-[14px] font-medium" data-testid="ads-verdict">{a.verdict}</p>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                    <StatTile label="Anuncios leídos" value={int(a.matched)} hint={a.unknown.length ? `${a.unknown.length} de otra ronda` : undefined} />
                    <StatTile label="Gancho (3 s)" value={pct(a.totals.hookRate)} hint="media de la ronda" />
                    <StatTile label="Retención del cuerpo" value={pct(a.totals.holdRate)} />
                    <StatTile label="CTR" value={pct(a.totals.ctr)} />
                    <StatTile label="Coste por compra" value={money(a.totals.cpa, cur)} hint={`${int(a.totals.purchases)} compras · ${money(a.totals.spend, cur)}`} />
                  </div>
                  {a.control ? (
                    <div className="rounded-lg border border-accent/40 bg-accent-soft p-3 text-[13px]" data-testid="ads-control">
                      <div className="font-semibold">Control: <span className="font-mono">{a.control.adId}</span>{a.newControl ? <Badge className="ml-2 border-good/50 text-good-text">Nuevo</Badge> : null}</div>
                      <div className="mt-1 text-ink-2">{a.control.why} · gancho {pct(a.control.hookRate)} · compras por impresión {pct(a.control.purchaseRate)} · coste por compra {money(a.control.cpa, cur)}</div>
                    </div>
                  ) : null}
                  <div className="grid gap-4 md:grid-cols-3">
                    <div>
                      <h3 className="mb-2 text-[13px] font-semibold">Top {a.topHooks.length} ganchos</h3>
                      <ol className="flex flex-col gap-1.5 text-[12.5px]" data-testid="ads-top-hooks">
                        {a.topHooks.map((h, i) => <li key={h.id} className="flex gap-2"><span className="font-mono text-ink-2">{i + 1}.</span><span className="min-w-0"><span className="font-mono">{h.id}</span> · {pct(h.rate)}<span className="block truncate text-ink-2">{h.label}</span></span></li>)}
                      </ol>
                    </div>
                    <div>
                      <h3 className="mb-2 text-[13px] font-semibold">Cuerpos y llamadas</h3>
                      <ul className="flex flex-col gap-1.5 text-[12.5px]">
                        {a.meats.map((m) => <li key={m.id} className={m.id === a.bestMeat?.id ? "font-semibold" : "text-ink-2"}><span className="font-mono">{m.id}</span> {m.kind}: {pct(m.rate)} siguen viendo</li>)}
                        {a.ctas.map((c) => <li key={c.id} className={c.id === a.bestCta?.id ? "font-semibold" : "text-ink-2"}><span className="font-mono">{c.id}</span> {c.kind}: {pct(c.rate)} hacen clic · {int(c.purchases)} compras</li>)}
                      </ul>
                    </div>
                    <div>
                      <h3 className="mb-2 text-[13px] font-semibold">Ángulos</h3>
                      <ul className="flex flex-col gap-1.5 text-[12.5px]" data-testid="ads-angles">
                        {a.angles.map((g) => {
                          const max = Math.max(...a.angles.map((x) => x.rate ?? 0), 0.0001);
                          return (
                            <li key={g.angle}>
                              <div className="flex justify-between"><span className={a.bestAngles.includes(g.angle) ? "font-semibold" : ""}>{g.name}</span><span className="font-mono tabular-nums">{pct(g.rate)}</span></div>
                              <div className="mt-0.5 h-1.5 rounded-full bg-surface-2"><div className="h-1.5 rounded-full bg-ink/70" style={{ width: `${((g.rate ?? 0) / max) * 100}%` }} /></div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                  {a.challengers.length ? (
                    <details className="text-[12.5px]"><summary className="cursor-pointer">Retadores frente al control ({a.challengers.filter((c) => c.beats).length} lo superan)</summary>
                      <Table className="mt-2"><thead><tr><Th>Anuncio</Th><Th>Mide</Th><Th>Tasa</Th><Th>Control</Th><Th>z</Th><Th>¿Lo supera?</Th></tr></thead>
                        <tbody>{a.challengers.slice(0, 40).map((c) => <tr key={c.adId}><Td className="font-mono">{c.adId}</Td><Td>{c.metric === "COMPRA" ? "compras" : "gancho"}</Td><Td className="font-mono">{pct(c.rate)}</Td><Td className="font-mono">{pct(c.controlRate)}</Td><Td className="font-mono">{c.z}</Td><Td>{c.beats ? "Sí" : "No"}</Td></tr>)}</tbody></Table>
                    </details>
                  ) : null}
                  <ul className="list-disc pl-5 text-[13px] text-ink-2" data-testid="ads-lessons">{a.lessons.map((l) => <li key={l}>{l}</li>)}</ul>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card data-testid="ads-hooks">
            <CardHeader><CardTitle>Ganchos ({plan.hooks.length})</CardTitle><CardDescription>Los primeros {o.policy.matrix.hookSeconds} segundos: lo que para el scroll. En inglés, para Amazon US y TikTok Shop US.</CardDescription></CardHeader>
            <CardContent>
              <Table>
                <thead><tr><Th>Código</Th><Th>Ángulo</Th><Th>Gancho</Th><Th>Fondo</Th><Th>Vistas 3 s</Th></tr></thead>
                <tbody>
                  {plan.hooks.map((h) => (
                    <tr key={h.id} className={top.has(h.id) ? "bg-accent-soft" : ""}>
                      <Td className="font-mono whitespace-nowrap">{h.id}{h.id === plan.control?.hookId ? <Badge className="ml-2">control</Badge> : null}</Td>
                      <Td className="whitespace-nowrap text-ink-2">{o.policy.angleNames[h.angle]}</Td>
                      <Td>{h.text}</Td>
                      <Td className="text-ink-2">{h.background ?? "—"}</Td>
                      <StatCell s={hookStat.get(h.id)} />
                    </tr>
                  ))}
                </tbody>
              </Table>
            </CardContent>
          </Card>

          <section className="grid gap-4 md:grid-cols-2">
            <Card data-testid="ads-meats">
              <CardHeader><CardTitle>Cuerpos ({plan.meats.length})</CardTitle><CardDescription>{o.policy.matrix.meatSeconds} s que explican: enseñar, romper una creencia o demostrar</CardDescription></CardHeader>
              <CardContent className="flex flex-col gap-3 text-[13px]">
                {plan.meats.map((m) => <div key={m.id} className="rounded-lg border border-line p-3"><div className="font-semibold"><span className="font-mono">{m.id}</span> · {o.policy.meatNames[m.type]}</div><p className="mt-1 text-ink-2">{m.text}</p></div>)}
              </CardContent>
            </Card>
            <Card data-testid="ads-ctas">
              <CardHeader><CardTitle>Llamadas a la acción ({plan.ctas.length})</CardTitle><CardDescription>Lo último que se oye: qué hacer ahora</CardDescription></CardHeader>
              <CardContent className="flex flex-col gap-3 text-[13px]">
                {plan.ctas.map((c) => <div key={c.id} className="rounded-lg border border-line p-3"><div className="font-semibold"><span className="font-mono">{c.id}</span> · {o.policy.ctaNames[c.type]}</div><p className="mt-1 text-ink-2">{c.text}</p></div>)}
              </CardContent>
            </Card>
          </section>

          <Card data-testid="ads-production">
            <CardHeader><CardTitle>Producción y presupuesto</CardTitle><CardDescription>Lo hace una persona: grabar, montar y publicar</CardDescription></CardHeader>
            <CardContent className="text-[13px]">
              <ul className="list-disc pl-5 text-ink-2">{[...plan.production.brief, plan.budget.note, ...plan.notes].map((l) => <li key={l}>{l}</li>)}</ul>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
