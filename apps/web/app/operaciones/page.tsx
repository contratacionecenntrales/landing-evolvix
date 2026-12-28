import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { dateTime, int, MARKETPLACE_LABEL, money, pct } from "@/lib/format";
import { operationsOverview } from "@/lib/ops";
import { FEE_SOURCE_LABEL, JOB_LABEL, RUN_STATUS_LABEL } from "@/lib/ops-labels";
import { BriefingNowForm, SyncNowForm, WatchNowForm } from "./forms";

export const dynamic = "force-dynamic";

const STAGE = { DISCOVERED: "Descubierto", SCREENING: "En análisis", REVIEW: "Pendiente", APPROVED: "Aprobado", SOURCING: "Sourcing", COMPLIANCE: "Compliance", LISTING: "Listing", LAUNCHED: "Lanzado", REJECTED: "Rechazado", ARCHIVED: "Archivado" } as Record<string, string>;

function runSummary(kind: string, stats: unknown): string {
  const s = (stats ?? {}) as Record<string, unknown>;
  if (kind === "MARKETPLACE_SYNC" && typeof s.listings === "number") {
    const re = Array.isArray(s.reevaluated) ? s.reevaluated.length : 0;
    return `${s.listings} listings · ${s.apiCalls ?? 0} llamadas · ${re} re-evaluados · +${s.alertsCreated ?? 0} alertas, ${s.alertsResolved ?? 0} resueltas`;
  }
  if (kind === "MARKET_STUDY" && typeof s.products === "number") {
    const st = Array.isArray(s.studies) ? (s.studies as Array<{ viable: number }>) : [];
    return `${s.products} productos × 6 marketplaces de Amazon · ${s.apiCalls ?? 0} llamadas · ${st.reduce((a, x) => a + x.viable, 0)} mercados viables`;
  }
  if (kind === "PORTFOLIO_WATCH" && typeof s.products === "number") {
    return `${s.products} productos · finalistas ${s.previousFinalists ?? "—"} → ${s.finalists ?? 0} · +${s.alertsCreated ?? 0} alertas, ${s.alertsResolved ?? 0} resueltas`;
  }
  if (kind === "LAUNCH_SALES" && typeof s.launches === "number") {
    return `${s.launches} lanzamientos · ${s.ready ?? 0} listos para el TACoS · ${s.incomplete ?? 0} incompletos · ${s.failed ?? 0} fallidos · ${s.apiCalls ?? 0} llamadas`;
  }
  if (kind === "DAILY_BRIEFING" && typeof s.alerts === "number") return `${s.opportunities ?? 0} oportunidades · ${s.alerts} alertas de mercado`;
  return "—";
}

export default async function OperationsPage() {
  const o = await operationsOverview();
  const briefing = o.briefing;
  const delivery = (briefing?.delivery ?? null) as { channel?: string; detail?: string } | null;
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Operaciones</h1>
          <p className="text-sm text-ink-2">
            Conectores oficiales, tarifas reales, colas y tareas programadas ({o.policy.version}). Cada sincronización guarda lo que dice el
            marketplace, re-evalúa con las tarifas reales y genera alertas.
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2"><SyncNowForm /><BriefingNowForm /><WatchNowForm /></div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Conectores</CardTitle><CardDescription>Sin credenciales en LIVE el canal queda sin configurar: nunca se mezclan datos SANDBOX con reales.</CardDescription></CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2 text-sm" data-testid="connectors">
              {o.connectors.map((c) => (
                <li key={c.channel} className="flex items-start justify-between gap-2">
                  <div><div>{c.channel}</div><div className="text-xs text-ink-2">{c.detail}</div></div>
                  <Badge className={c.mode === "UNCONFIGURED" ? "text-critical" : ""}>{c.mode === "UNCONFIGURED" ? "Sin configurar" : c.mode}</Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Cola y programación</CardTitle>
            <CardDescription>
              {o.queueMode === "bullmq" ? "BullMQ sobre Redis: los trabajos los ejecuta `pnpm worker`." : "Sin REDIS_URL: los trabajos se ejecutan al momento en el servidor y no hay tareas programadas."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <div className="flex justify-between"><span className="text-ink-2">Briefing diario</span><span className="tabular">{o.policy.schedule.briefingCron} ({o.policy.schedule.timezone})</span></div>
            <div className="flex justify-between"><span className="text-ink-2">Sincronización</span><span className="tabular">{o.policy.schedule.syncCron} ({o.policy.schedule.timezone})</span></div>
            <div className="flex justify-between"><span className="text-ink-2">Estudio de mercado Amazon</span><span className="tabular">{o.policy.schedule.studyCron} ({o.policy.schedule.timezone})</span></div>
            <div className="flex justify-between"><span className="text-ink-2">Vigilancia de cartera</span><span className="tabular">{o.policy.schedule.portfolioWatchCron} ({o.policy.schedule.timezone})</span></div>
            {o.queueInfo ? (
              <>
                <div className="text-xs text-ink-2">
                  En espera {o.queueInfo.counts.waiting ?? 0} · en curso {o.queueInfo.counts.active ?? 0} · completados {o.queueInfo.counts.completed ?? 0} · fallidos {o.queueInfo.counts.failed ?? 0}
                </div>
                {o.queueInfo.schedulers.map((s) => (
                  <div key={s.id} className="flex justify-between text-xs"><span>{s.id}</span><span className="text-ink-2">próxima {s.next ? dateTime(new Date(s.next)) : "—"}</span></div>
                ))}
                {o.queueInfo.schedulers.length === 0 ? <p className="text-xs text-ink-2">Arranca `pnpm worker` para registrar las tareas programadas.</p> : null}
              </>
            ) : null}
            {o.queueError ? <p className="text-xs text-critical">Redis: {o.queueError}</p> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Último briefing</CardTitle><CardDescription>Se genera cada mañana; se envía al webhook en LIVE.</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-1 text-sm">
            {briefing ? (
              <>
                <div>{dateTime(briefing.generatedAt)} · {briefing.trigger}</div>
                <div className="text-xs text-ink-2">{(briefing.content as { headline?: string }).headline}</div>
                <div className="text-xs text-ink-2">{(briefing.alerts as unknown[]).length} alertas de mercado · entrega: {delivery?.detail ?? "—"}</div>
                <Link className="text-xs underline" href="/jarvis">Ver en el Command Center</Link>
              </>
            ) : <p className="text-sm text-ink-2">Aún no se ha generado ninguno.</p>}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Listings sincronizados</CardTitle>
          <CardDescription>Lo que dice cada marketplace sobre el ASIN / producto de referencia y las tarifas a nuestro precio. «Estimada» = tabla publicada (Walmart, TikTok sin ventas suficientes); el resto lo calcula el marketplace.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table data-testid="listings">
            <thead>
              <tr><Th>Producto</Th><Th>Marketplace</Th><Th className="text-right">Nuestro precio</Th><Th className="text-right">Mercado</Th><Th className="text-right">BSR</Th><Th className="text-right">Ofertas</Th><Th className="text-right">Comisión</Th><Th className="text-right">Logística</Th><Th>Fuente de tarifas</Th></tr>
            </thead>
            <tbody>
              {o.listings.map((l) => {
                const ob = l.observation;
                const cur = l.currency;
                return (
                  <tr key={l.listingId}>
                    <Td><div className="font-medium">{l.productName}</div><div className="text-xs text-ink-2">{l.externalId} · {STAGE[l.stage] ?? l.stage}</div></Td>
                    <Td>{MARKETPLACE_LABEL[l.marketplace]}</Td>
                    <Td className="text-right tabular">{money(l.sellingPrice, cur)}</Td>
                    <Td className="text-right tabular">
                      {ob?.price !== undefined ? money(ob.price, cur) : "—"}
                      {ob?.amazonRetailOffer ? <div className="text-xs text-critical">Amazon Retail</div> : null}
                      {l.previousPrice !== null && ob?.price !== undefined && ob.price !== l.previousPrice
                        ? <div className="text-xs text-ink-2">antes {money(l.previousPrice, cur)}</div> : null}
                    </Td>
                    <Td className="text-right tabular">{ob?.bsr !== undefined ? int(ob.bsr) : "—"}</Td>
                    <Td className="text-right tabular">{ob?.offerCount ?? "—"}</Td>
                    <Td className="text-right tabular">{l.fee ? <>{money(l.fee.referralFee, cur)}<div className="text-xs text-ink-2">{pct(l.fee.referralRate, 2)}</div></> : "—"}</Td>
                    <Td className="text-right tabular">{l.fee?.fulfillmentFee != null ? money(l.fee.fulfillmentFee, cur) : "—"}</Td>
                    <Td className="text-xs">{l.fee ? <><div>{FEE_SOURCE_LABEL[l.fee.source]}{l.fee.estimated ? " · estimada" : ""}</div><div className="text-ink-2">{l.fee.asOf}</div></> : <span className="text-ink-2">{l.stage === "REJECTED" || l.stage === "ARCHIVED" ? "no se sincroniza (rechazado/archivado)" : "sin sincronizar"}</span>}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          {o.listings.length === 0 ? <p className="mt-2 text-sm text-ink-2">Ningún listing tiene aún ASIN / id de marketplace. `pnpm db:seed` asigna los de los productos SANDBOX.</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Ejecuciones</CardTitle><CardDescription>Cada trabajo (programado, manual o encolado) queda registrado con sus cifras.</CardDescription></CardHeader>
        <CardContent>
          <Table data-testid="ops-runs">
            <thead><tr><Th>Trabajo</Th><Th>Origen</Th><Th>Estado</Th><Th>Inicio</Th><Th>Resultado</Th></tr></thead>
            <tbody>
              {o.runs.map((r) => (
                <tr key={r.id}>
                  <Td>{JOB_LABEL[r.kind]}</Td>
                  <Td className="text-xs">{r.trigger}</Td>
                  <Td><Badge className={r.status === "FAILED" ? "text-critical" : ""}>{RUN_STATUS_LABEL[r.status]}</Badge></Td>
                  <Td className="text-xs tabular">{dateTime(r.startedAt)}{r.finishedAt ? ` · ${((r.finishedAt.getTime() - r.startedAt.getTime()) / 1000).toFixed(1)} s` : ""}</Td>
                  <Td className="text-xs">{r.error ?? runSummary(r.kind, r.stats)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
