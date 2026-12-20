import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SeverityIcon } from "@/components/severity";
import { dateTime, MARKETPLACE_LABEL } from "@/lib/format";
import { getOps } from "@/lib/ops";
import { ALERT_KIND_LABEL, ALERT_STATUS_LABEL } from "@/lib/ops-labels";
import { AlertActions, SyncNowForm } from "../operaciones/forms";
import { currentMarket } from "@/lib/market";
import { MarketScope } from "@/components/market-scope";

export const dynamic = "force-dynamic";

type AlertRow = Awaited<ReturnType<ReturnType<typeof getOps>["repos"]["ops"]["alerts"]>>[number];

function AlertItem({ a }: { a: AlertRow }) {
  const active = a.status !== "RESOLVED";
  return (
    <li data-testid="alert-item" data-kind={a.kind} data-status={a.status} className="flex flex-col gap-2 border-b border-line py-3 last:border-0 md:flex-row md:items-start md:justify-between">
      <div className="flex min-w-0 gap-3">
        <SeverityIcon severity={a.severity} />
        <div className="min-w-0">
          <div className="text-sm font-medium">{a.title}</div>
          <p className="text-xs text-ink-2">{a.body}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-2">
            <Badge>{ALERT_KIND_LABEL[a.kind] ?? a.kind}</Badge>
            {a.marketplace ? <span>{MARKETPLACE_LABEL[a.marketplace]}</span> : null}
            {typeof (a.data as { portfolioRunId?: unknown } | null)?.portfolioRunId === "string" ? (
              <Link className="hover:underline" data-testid="alert-portfolio-link"
                href={`/analisis-masivo?run=${(a.data as { portfolioRunId: string }).portfolioRunId}&c=${encodeURIComponent(a.productId)}`}>análisis bajo estrés</Link>
            ) : null}
            {a.product.evaluations[0]
              ? <Link className="hover:underline" href={`/evaluaciones/${a.product.evaluations[0].id}`}>{a.product.name}</Link>
              : <span>{a.product.name}</span>}
            <span>· desde {dateTime(a.firstSeenAt)}{a.occurrences > 1 ? ` · vista ${a.occurrences} veces, última ${dateTime(a.lastSeenAt)}` : ""}</span>
            <span>· {a.stateful ? "se cierra sola si la condición desaparece" : "evento: ciérrala cuando lo hayas gestionado"}</span>
            {!active && a.resolution ? <span>· {a.resolution}</span> : null}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Badge>{ALERT_STATUS_LABEL[a.status]}</Badge>
        {active ? <AlertActions id={a.id} status={a.status} /> : null}
      </div>
    </li>
  );
}

export default async function AlertsPage() {
  const ops = getOps().repos.ops;
  const market = await currentMarket();
  const [active, resolved] = await Promise.all([
    ops.alerts({ status: ["OPEN", "ACKNOWLEDGED"], marketplaces: market.filter }),
    ops.alerts({ status: ["RESOLVED"], limit: 30, marketplaces: market.filter }),
  ]);
  const critical = active.filter((a) => a.severity === "CRITICAL").length;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Alertas</h1>
          <div className="mt-1"><MarketScope market={market} /></div>
          <p className="text-sm text-ink-2">
            Generadas por la sincronización con Amazon, TikTok Shop y Walmart: precio, Buy Box, Amazon Retail, BSR, vendedores, tarifas y
            márgenes re-evaluados con las tarifas reales; y por la vigilancia semanal de la cartera bajo estrés (finalistas, colchones y
            escenarios). {active.length} activas{critical ? `, ${critical} críticas` : ""}.
          </p>
        </div>
        <SyncNowForm />
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Activas</CardTitle>
          <CardDescription>«Vista» la deja en la lista sin marcarla como nueva; «Resolver» la cierra. Las críticas y los avisos nuevos se envían también al canal externo (webhook) en modo LIVE.</CardDescription>
        </CardHeader>
        <CardContent>
          {active.length === 0
            ? <p className="text-sm text-ink-2">Sin alertas activas. Sincroniza los marketplaces para comprobar precios, tarifas y competencia.</p>
            : <ul data-testid="alerts-active">{active.map((a) => <AlertItem key={a.id} a={a} />)}</ul>}
        </CardContent>
      </Card>

      {resolved.length ? (
        <Card>
          <CardHeader><CardTitle>Resueltas recientemente</CardTitle></CardHeader>
          <CardContent><ul>{resolved.map((a) => <AlertItem key={a.id} a={a} />)}</ul></CardContent>
        </Card>
      ) : null}
    </div>
  );
}
