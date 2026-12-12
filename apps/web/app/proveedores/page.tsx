import Link from "next/link";
import { Factory, MessageSquareReply, PackageSearch, Radar, Send, ShieldCheck, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getOutreach } from "@/lib/outreach";
import { CopyButton, ReplyForm } from "./client";
import { runOutreachAction } from "./actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; cls: string }> = {
  NEW: { label: "Nueva", cls: "border-line-strong text-ink-2" },
  READY: { label: "Preparada", cls: "border-accent/50 text-accent-strong" },
  SENT: { label: "Enviada", cls: "border-series-3/50 text-series-3" },
  FOLLOWED_UP: { label: "Recordatorio enviado", cls: "border-series-2/50 text-series-2" },
  REPLIED: { label: "Respondió", cls: "border-good/50 text-good-text" },
  QUOTED: { label: "Cotizó", cls: "border-good bg-good/10 text-good-text" },
  CLOSED: { label: "Cerrada sin respuesta", cls: "border-line-strong text-ink-2" },
};
const PLATFORM: Record<string, string> = { ALIBABA: "Alibaba", "1688": "1688" };
const usd = (n: number) => `${n.toFixed(2)} US$`;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" }) : "—");

export default async function SuppliersPage() {
  const o = await getOutreach().overview();
  const byKey = new Map(o.threads.map((t) => [`${t.productId}:${t.factoryId}`, t]));
  const shortlisted = o.plan.products.reduce((n, p) => n + p.shortlist.length, 0);
  const stages = [
    { label: "Fábricas en el radar", value: o.radar.factories, Icon: Radar },
    { label: "Seleccionadas", value: shortlisted, Icon: Factory },
    { label: "Preparadas", value: o.counts.READY, Icon: Sparkles },
    { label: "Enviadas por el agente", value: o.threads.filter((t) => t.lastSentAt).length, Icon: Send },
    { label: "Respuestas", value: o.counts.REPLIED + o.counts.QUOTED, Icon: MessageSquareReply },
    { label: "Cotizaciones", value: o.counts.QUOTED, Icon: ShieldCheck },
  ];
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6" data-testid="suppliers">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-accent-strong">War Room · Importación · 24/7</p>
          <h1 className="text-2xl font-bold tracking-tight">Contacto con proveedores</h1>
          <p className="mt-1 max-w-3xl text-sm text-ink-2">
            Cada ciclo del piloto automático, el <strong>Agente de Contacto con Proveedores</strong> elige las fábricas de Alibaba y 1688 que el radar encontró para
            el producto del Director y el Top 5, les pide cotización con las medidas, el lote y las mejoras reales, hace el seguimiento y lee sus respuestas.
            Nunca paga, pide ni firma.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Badge className={o.delivery.configured ? "border-good/50 text-good-text" : "border-warning/60 text-warning"} data-testid="outreach-delivery">
            <span className={`live-dot mr-1.5 inline-block size-1.5 rounded-full ${o.delivery.configured ? "bg-good" : "bg-warning"}`} aria-hidden />
            {o.delivery.configured ? "Canal de envío conectado" : "Canal de envío sin conectar"}
          </Badge>
          <form action={runOutreachAction}><Button type="submit" data-testid="outreach-run"><Send aria-hidden className="size-4" />Ejecutar el agente ahora</Button></form>
        </div>
      </header>

      <section className="panel rounded-2xl p-5" aria-label="Embudo de proveedores" data-testid="outreach-funnel">
        <ol className="grid grid-cols-2 gap-3 md:grid-cols-6">
          {stages.map((s, i) => (
            <li key={s.label} className="relative">
              <div className="flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface-2/60 px-2 py-3 text-center rise" style={{ animationDelay: `${i * 70}ms` }}>
                <span className="grid size-9 place-items-center rounded-full bg-accent-soft text-accent-strong"><s.Icon aria-hidden className="size-4" /></span>
                <span className="text-2xl font-bold tabular-nums" data-testid="funnel-value">{s.value}</span>
                <span className="text-[11px] leading-tight text-ink-2">{s.label}</span>
              </div>
              {i < stages.length - 1 ? (
                <span aria-hidden className="flow-track absolute -right-3 top-1/2 hidden h-px w-3 md:block"><span className="flow-dot" style={{ animationDelay: `${i * 300}ms` }} /></span>
              ) : null}
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-ink-2">{o.delivery.detail} Hoy: {o.sentToday} de {o.policy.sendsPerDay} mensajes nuevos como mucho · recordatorio a los {o.policy.followUpDays} días, {o.policy.maxFollowUps} como mucho · política {o.policy.version}.</p>
      </section>

      {o.plan.products.length === 0 ? (
        <Card><CardContent className="p-6 text-sm text-ink-2">Aún no hay producto del Director ni Top 5: el agente espera a que haya algo que comprar. <Link className="underline" href="/director">Director de Proyecto</Link>.</CardContent></Card>
      ) : null}

      {o.plan.products.map((p) => (
        <section key={p.productId} className="flex flex-col gap-3" data-testid="outreach-product">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-lg font-semibold">{p.displayName}</h2>
            <Badge>{p.source}</Badge>
            <span className="text-xs text-ink-2">Lote {p.lotUnits} uds · coste de la evaluación {usd(p.targetUnitCostUsd)} por unidad · buscado como «{p.name}»{p.aliases.length ? ` y ${p.aliases.map((a) => `«${a}»`).join(", ")}` : ""}</span>
          </div>
          {p.note ? <p className="rounded-xl border border-dashed border-line-strong p-4 text-sm text-ink-2">{p.note}</p> : null}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {p.shortlist.map((t, i) => {
              const th = byKey.get(`${p.productId}:${t.factoryId}`);
              const st = STATUS[th?.status ?? "NEW"]!;
              const delta = p.targetUnitCostUsd > 0 ? t.unitCostUsd / p.targetUnitCostUsd - 1 : 0;
              return (
                <Card key={t.factoryId} className={`lift rise ${i === 0 ? "panel-glow" : ""}`} style={{ animationDelay: `${i * 80}ms` }} data-testid="outreach-factory">
                  <CardHeader className="pb-2">
                    <div className="flex items-start gap-3">
                      {t.imageUrl ? <img src={t.imageUrl} alt="" className="size-16 shrink-0 rounded-xl border border-line bg-surface-2 object-contain" /> : <div className="grid size-16 shrink-0 place-items-center rounded-xl border border-line bg-surface-2"><Factory aria-hidden className="size-6 text-ink-2" /></div>}
                      <div className="min-w-0 flex-1">
                        <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="truncate">{t.supplier}</span>
                          <Badge className="text-[10px]">{PLATFORM[t.platform]}</Badge>
                          <Badge className={`ml-auto text-[10px] ${st.cls}`} data-testid="thread-status">{st.label}</Badge>
                        </CardTitle>
                        <CardDescription className="mt-0.5 line-clamp-2">{t.url ? <a className="hover:underline" href={t.url} target="_blank" rel="noreferrer">{t.title}</a> : t.title}</CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3 text-sm">
                    <div className="grid grid-cols-4 gap-2 text-center">
                      <Metric label="Precio" value={usd(t.unitCostUsd)} hint={`${delta <= 0 ? "" : "+"}${Math.round(delta * 100)} % vs evaluación`} />
                      <Metric label="MOQ" value={String(t.moq)} hint={t.moqOk ? "cabe en el lote" : "pedido de prueba"} />
                      <Metric label="Coincide" value={`${Math.round(t.match * 100)} %`} hint={t.exact ? "mismo producto" : "parecido"} />
                      <Metric label="Puntuación" value={String(Math.round(t.rank * 100))} hint="de 100" />
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="bar-grow h-full rounded-full bg-accent" style={{ width: `${Math.round(t.rank * 100)}%` }} /></div>
                    <ul className="flex flex-wrap gap-1.5 text-[11px] text-ink-2">{t.why.map((w) => <li key={w} className="rounded-full bg-surface-2 px-2 py-0.5">{w}</li>)}</ul>
                    <details className="rounded-xl border border-line bg-surface-2/50">
                      <summary className="cursor-pointer px-3 py-2 text-xs font-medium">
                        {t.channel === "SOURCING_AGENT" ? "Mensaje para el agente de compras en China (1688)" : "Solicitud de cotización (inglés)"} · {th?.messages.length ?? 0} mensaje(s) en la conversación
                      </summary>
                      <div className="flex flex-col gap-2 border-t border-line p-3">
                        <p className="text-xs font-semibold">{t.message.subject}</p>
                        <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-surface p-3 font-mono text-[11px] leading-relaxed" data-testid="rfq-body">{th?.body ?? t.message.body}</pre>
                        <div className="flex flex-wrap items-center gap-2"><CopyButton text={`${t.message.subject}\n\n${th?.body ?? t.message.body}`} />
                          {th?.lastSentAt ? <span className="text-xs text-ink-2">Último envío {when(th.lastSentAt)} · {th.followUps} recordatorio(s)</span> : null}</div>
                        {th?.messages.length ? (
                          <ol className="flex flex-col gap-1.5 border-t border-line pt-2">
                            {th.messages.map((m, k) => (
                              <li key={k} className={`rounded-lg px-2 py-1.5 text-[11px] ${m.direction === "IN" ? "bg-good/10" : "bg-surface"}`}>
                                <span className="font-semibold">{m.direction === "IN" ? "Proveedor" : "Evolvix"} · {m.kind}</span> · {when(m.at)}{m.delivery ? ` · ${m.delivery}` : ""}
                                {m.direction === "IN" ? <p className="mt-1 whitespace-pre-wrap">{m.body}</p> : null}
                              </li>
                            ))}
                          </ol>
                        ) : null}
                        {th?.quote && th.status === "QUOTED" ? (
                          <p className="rounded-lg bg-good/10 p-2 text-xs text-good-text" data-testid="thread-quote">Cotización leída: {th.quote.unitPriceUsd} US$/ud{th.quote.moq ? ` · MOQ ${th.quote.moq}` : ""}{th.quote.leadDays ? ` · ${th.quote.leadDays} días` : ""}{th.quote.samplePriceUsd ? ` · muestra ${th.quote.samplePriceUsd} US$` : ""}. Está en las cotizaciones del producto (<Link className="underline" href="/sourcing">Sourcing</Link>).</p>
                        ) : null}
                        {th && th.status !== "CLOSED" ? <ReplyForm threadId={th.id} /> : null}
                      </div>
                    </details>
                  </CardContent>
                </Card>
              );
            })}
          </div>
          {p.samples.length ? (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm"><PackageSearch aria-hidden className="size-4 text-accent-strong" />Muestra rápida por AliExpress</CardTitle>
                <CardDescription>Para tocar el producto antes de que respondan las fábricas: {o.policy.samples.units} unidades. Comprarlas lo hace una persona (pago).</CardDescription></CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-3" data-testid="outreach-samples">
                {p.samples.map((s) => (
                  <a key={s.id} href={s.url ?? undefined} target="_blank" rel="noreferrer" className="lift flex items-center gap-3 rounded-xl border border-line p-3">
                    {s.imageUrl ? <img src={s.imageUrl} alt="" className="size-12 rounded-lg border border-line object-contain" /> : null}
                    <span className="min-w-0 text-xs"><span className="line-clamp-2 font-medium">{s.title}</span>
                      <span className="text-ink-2">{usd(s.priceUsd)}/ud · {o.policy.samples.units} uds ≈ {usd(s.totalUsd)}{s.rating ? ` · ${s.rating}★` : ""}{s.reviews ? ` (${s.reviews})` : ""}</span></span>
                  </a>
                ))}
              </CardContent>
            </Card>
          ) : null}
          {p.excluded.length ? (
            <details className="text-xs text-ink-2"><summary className="cursor-pointer">{p.excluded.length} fábrica(s) descartada(s) y por qué</summary>
              <ul className="mt-2 flex flex-col gap-1">{p.excluded.map((e, k) => <li key={k}><strong>{e.supplier}</strong> ({PLATFORM[e.platform] ?? e.platform}): {e.reason}</li>)}</ul></details>
          ) : null}
        </section>
      ))}

      <Card>
        <CardHeader><CardTitle>Cómo trabaja sin nadie</CardTitle><CardDescription>Lo que hace solo, y lo que tiene que conectar una persona una vez.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 text-sm md:grid-cols-3">
          <div><p className="font-semibold">1 · Encuentra</p><p className="text-ink-2">Los scouts recorren Alibaba, 1688, AliExpress, TikTok y la biblioteca de anuncios de Meta cada 12 horas y para el producto del Director cada 24; el radar puntúa cada fábrica.</p></div>
          <div><p className="font-semibold">2 · Escribe y sigue</p><p className="text-ink-2">Alibaba y AliExpress no tienen API de mensajes para compradores: el agente envía por <code>EVOLVIX_OUTREACH_WEBHOOK_URL</code> (tu correo o tu automatización: Make, Zapier, n8n). 1688 solo vende dentro de China: su mensaje va a un agente de compras.</p></div>
          <div><p className="font-semibold">3 · Lee las respuestas</p><p className="text-ink-2">Tu buzón reenvía cada respuesta a <code>POST /api/proveedores/respuesta</code> con <code>EVOLVIX_OUTREACH_INBOUND_TOKEN</code>. Precio, MOQ y plazo con su unidad pasan a las cotizaciones del producto y el Director recalcula.</p></div>
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg bg-surface-2/70 px-1.5 py-2">
      <div className="text-[10px] uppercase tracking-wide text-ink-2">{label}</div>
      <div className="text-sm font-bold tabular-nums">{value}</div>
      <div className="text-[10px] text-ink-2">{hint}</div>
    </div>
  );
}
