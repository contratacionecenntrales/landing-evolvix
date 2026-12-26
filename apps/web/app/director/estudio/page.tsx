import Link from "next/link";
import { ArrowLeft, Megaphone, Palette } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { getDirector } from "@/lib/director";
import { currentMarket } from "@/lib/market";
import { MarketScope } from "@/components/market-scope";

export const dynamic = "force-dynamic";

const STATUS = { OK: { label: "En orden", cls: "border-good/50 text-good-text" }, ATENCION: { label: "A vigilar", cls: "border-warning/60 text-warning" } } as const;
const OWNER = { SISTEMA: "Sistema", CEO: "CEO", PERSONA: "Persona (diseñador)" } as const;

function Swatch({ hex, name }: { hex: string; name: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="size-12 rounded-xl border border-line shadow-inner" style={{ background: hex }} aria-hidden />
      <div className="text-xs"><div className="font-semibold">{name}</div><div className="font-mono text-ink-2">{hex}</div></div>
    </div>
  );
}

export default async function StudioPage() {
  const market = await currentMarket();
  const r = await getDirector().studio(market.space.key);
  if (!r) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">Estudio creativo · Marketing y Diseño</h1>
        <MarketScope market={market} />
        <p className="text-sm text-ink-2">El Director aún no ha elegido producto (o su evaluación no está guardada): no hay lanzamiento que preparar. Vuelve a <Link className="underline" href="/director">Director</Link>.</p>
      </div>
    );
  }
  const s = r.studio;
  const m = s.marketing;
  const d = s.design;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5" data-testid="studio">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/director" className="mb-2 inline-flex items-center gap-1 text-xs text-ink-2 hover:text-ink"><ArrowLeft aria-hidden className="size-3" />Director de Proyecto</Link>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="studio-title">Estudio creativo · «{s.product}»</h1>
          <p className="mt-1 max-w-3xl text-sm text-ink-2" data-testid="studio-headline">{s.headline}</p>
          <div className="mt-2 print:hidden"><MarketScope market={market} /></div>
        </div>
        <Badge className={STATUS[s.status].cls}>{STATUS[s.status].label}</Badge>
      </header>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2" data-testid="studio-departments">
        {s.departments.map((dep) => (
          <Card key={dep.key} className={dep.key === "MARKETING" ? "panel-glow" : ""} data-testid="studio-department">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">{dep.key === "MARKETING" ? <Megaphone aria-hidden className="size-4 text-accent-strong" /> : <Palette aria-hidden className="size-4 text-accent-strong" />}{dep.headName}<Badge className={`ml-auto ${STATUS[dep.status].cls}`}>{STATUS[dep.status].label}</Badge></CardTitle>
              <CardDescription>Departamento de {dep.name} · reporta al Director de Proyecto</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-2 text-sm">
                {dep.agents.map((a) => (
                  <li key={a.key} className="rounded-xl border border-line bg-surface-2 p-3" data-testid="studio-agent">
                    <div className="flex items-center gap-2 font-semibold">{a.name}<Badge className={`ml-auto ${STATUS[a.status].cls}`}>{STATUS[a.status].label}</Badge></div>
                    <p className="mt-1 text-xs text-ink-2">{a.summary}</p>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </section>

      <Card data-testid="studio-positioning">
        <CardHeader><CardTitle>Posicionamiento y promesas</CardTitle><CardDescription>Cada promesa sale de un defecto de la competencia que la fábrica puede corregir (reseñas 1-3★)</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          <p className="text-base font-medium">{m.positioning}</p>
          <p className="text-ink-2">{m.buyer}</p>
          <div className="grid gap-3 md:grid-cols-2">
            {m.promises.map((p) => (
              <div key={p.promise} className="rounded-xl border border-accent/30 bg-accent-soft p-3" data-testid="studio-promise">
                <div className="font-semibold text-accent-strong">{p.promise}</div>
                <div className="mt-1 text-xs">Prueba: {p.proof}</div>
                <div className="mt-1 text-xs text-ink-2">{p.source}</div>
              </div>
            ))}
          </div>
          <p className="text-xs text-ink-2">{m.priceStrategy}</p>
        </CardContent>
      </Card>

      <Card data-testid="studio-listing">
        <CardHeader><CardTitle>Listing de Amazon US (borrador en inglés)</CardTitle><CardDescription>Título ≤ 200 caracteres, 5 bullets ≤ 250, backend ≤ 249 bytes · keywords por volumen de búsqueda ({m.keywords.totalVolume.toLocaleString("es-ES")} búsquedas/mes en el nicho)</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="rounded-xl border border-line bg-surface-2 p-4 font-mono text-[13px] leading-relaxed">
            <div className="text-[11px] text-ink-2">TITLE · {m.listing.title.length} caracteres</div>
            <div className="mt-1 font-semibold" data-testid="studio-listing-title">{m.listing.title}</div>
            <div className="mt-3 text-[11px] text-ink-2">BULLETS</div>
            <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">{m.listing.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
            <div className="mt-3 text-[11px] text-ink-2">DESCRIPTION</div>
            <p className="mt-1">{m.listing.description}</p>
            <div className="mt-3 text-[11px] text-ink-2">BACKEND SEARCH TERMS</div>
            <p className="mt-1">{m.keywords.backend || "—"}</p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {m.keywords.title.map((k) => <Badge key={k} className="border-accent/50 text-accent-strong">título · {k}</Badge>)}
            {m.keywords.bullets.map((k) => <Badge key={k}>bullets · {k}</Badge>)}
            {m.keywords.exact.map((k) => <Badge key={`e${k}`} className="border-series-3/50 text-ink">exact · {k}</Badge>)}
          </div>
          {m.listing.pending.length ? (
            <div className="rounded-xl border border-warning/40 bg-warning/5 p-3 text-xs" data-testid="studio-pending">
              <div className="font-semibold text-warning">Lo que no se escribe (todavía)</div>
              <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4">{m.listing.pending.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card data-testid="studio-channels">
          <CardHeader><CardTitle>Canales del lanzamiento</CardTitle><CardDescription>Presupuestos del plan del Director; Vine y cupón son referencias</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            {m.channels.map((c) => (
              <div key={c.channel} className="rounded-xl border border-line bg-surface-2 p-3">
                <div className="flex items-baseline justify-between gap-2"><span className="font-semibold">{c.channel}</span><span className="text-[11px] text-ink-2">{c.budget}</span></div>
                <p className="mt-1 text-xs text-ink-2">{c.plan}</p>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card data-testid="studio-kpis">
          <CardHeader><CardTitle>KPI del lanzamiento</CardTitle><CardDescription>Qué tiene que pasar y qué hacer si no pasa</CardDescription></CardHeader>
          <CardContent>
            <Table>
              <thead><tr><Th>Cuándo</Th><Th>Métrica</Th><Th>Objetivo</Th></tr></thead>
              <tbody>{m.kpis.map((k) => <tr key={k.when} title={k.ifNot}><Td className="whitespace-nowrap">{k.when}</Td><Td>{k.metric}<div className="text-[11px] text-ink-2">Si no: {k.ifNot}</div></Td><Td className="whitespace-nowrap tabular">{k.target}</Td></tr>)}</tbody>
            </Table>
          </CardContent>
        </Card>
      </section>

      <Card data-testid="studio-identity">
        <CardHeader><CardTitle>Identidad de marca · {d.identity.brand}</CardTitle><CardDescription>Tono {d.identity.mood} · el nombre y el logo los elige y encarga una persona</CardDescription></CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-3">
          <div className="flex flex-col gap-3">
            <Swatch hex={d.identity.palette.primary} name="Principal" />
            <Swatch hex={d.identity.palette.accent} name="Acento" />
            <Swatch hex={d.identity.palette.secondary} name="Fondo" />
          </div>
          <div className="rounded-xl p-5" style={{ background: d.identity.palette.secondary, color: d.identity.palette.primary }} aria-label="Muestra de la marca">
            <div className="text-2xl font-black tracking-tight">{d.identity.brand}</div>
            <div className="mt-1 text-sm font-semibold" style={{ color: "#1f2933" }}>{m.promises[0]?.promise ?? s.product}</div>
            <div className="mt-4 inline-block rounded-lg px-3 py-1.5 text-xs font-bold text-white" style={{ background: d.identity.palette.primary }}>Shop now</div>
            <span className="ml-2 inline-block rounded-lg px-3 py-1.5 text-xs font-bold text-white" style={{ background: d.identity.palette.accent }}>−10 % coupon</span>
          </div>
          <div className="text-xs">
            <div className="font-semibold">Tipografía</div><p className="text-ink-2">{d.identity.typography.headline}; texto: {d.identity.typography.body}.</p>
            <div className="mt-3 font-semibold">Logo</div><p className="text-ink-2">{d.identity.logoBrief}</p>
            <div className="mt-3 font-semibold">Nombre</div><ul className="list-disc pl-4 text-ink-2">{d.identity.nameBrief.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        </CardContent>
      </Card>

      <Card data-testid="studio-gallery">
        <CardHeader><CardTitle>Galería de Amazon · 7 imágenes</CardTitle><CardDescription>Brief para el fotógrafo con las medidas reales y las normas de la imagen principal</CardDescription></CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {d.gallery.map((g) => (
            <div key={g.slot} className="flex flex-col rounded-xl border border-line bg-surface-2 p-3" data-testid="studio-shot">
              <div className="mb-2 grid aspect-square place-items-center rounded-lg border border-dashed border-line text-3xl font-black text-ink-2/40" style={g.slot === 1 ? { background: "#ffffff", color: "#c7cdd3" } : { background: `linear-gradient(135deg, ${d.identity.palette.primary}55, ${d.identity.palette.accent}33)` }}>{g.slot}</div>
              <div className="text-sm font-semibold">{g.title}</div>
              <p className="mt-1 text-xs">{g.brief}</p>
              <p className="mt-1 text-[11px] text-ink-2">{g.specs}</p>
            </div>
          ))}
          <div className="flex flex-col rounded-xl border border-accent/30 bg-accent-soft p-3">
            <div className="text-sm font-semibold">Vídeo · {d.video.lengthSec} s</div>
            <p className="mt-1 text-xs">{d.video.hook}</p>
            <ol className="mt-2 list-decimal pl-4 text-[11px] text-ink-2">{d.video.shots.map((x) => <li key={x}>{x}</li>)}</ol>
          </div>
        </CardContent>
      </Card>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card data-testid="studio-aplus">
          <CardHeader><CardTitle>Contenido A+ (con Brand Registry)</CardTitle></CardHeader>
          <CardContent><ol className="flex flex-col gap-2 text-sm">{d.aPlus.map((a, i) => <li key={a.module} className="flex gap-3"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-3 text-xs font-bold text-accent-strong">{i + 1}</span><div><div className="font-semibold">{a.module}</div><div className="text-xs text-ink-2">{a.brief}</div></div></li>)}</ol></CardContent>
        </Card>
        <Card data-testid="studio-packaging">
          <CardHeader><CardTitle>Packaging · caja {d.packaging.boxCm.l}×{d.packaging.boxCm.w}×{d.packaging.boxCm.h} cm</CardTitle><CardDescription>{d.packaging.boxIn.l}×{d.packaging.boxIn.w}×{d.packaging.boxIn.h} in · la imprime la fábrica con el lote</CardDescription></CardHeader>
          <CardContent><ul className="flex list-disc flex-col gap-1 pl-4 text-sm">{d.packaging.brief.map((x) => <li key={x}>{x}</li>)}</ul></CardContent>
        </Card>
      </section>

      <Card data-testid="studio-steps">
        <CardHeader><CardTitle>Calendario creativo hasta el lanzamiento</CardTitle><CardDescription>Fechas atadas al plan del Director; lo marcado CEO o Persona no lo hace una máquina</CardDescription></CardHeader>
        <CardContent>
          <Table>
            <thead><tr><Th>Fecha</Th><Th>Paso</Th><Th>Quién</Th><Th>Lo prepara</Th></tr></thead>
            <tbody>{s.steps.map((x) => (
              <tr key={x.step} data-testid="studio-step"><Td className="whitespace-nowrap tabular">{x.date}</Td><Td><div className="font-medium">{x.step}</div><div className="text-[11px] text-ink-2">{x.detail}</div></Td>
                <Td><Badge className={x.owner === "SISTEMA" ? "" : "border-accent/50 text-accent-strong"}>{OWNER[x.owner]}</Badge></Td><Td className="text-xs text-ink-2">{x.agent}</Td></tr>
            ))}</tbody>
          </Table>
          <p className="mt-3 text-xs text-ink-2">{s.honesty} · {s.policyVersion}</p>
        </CardContent>
      </Card>
    </div>
  );
}
