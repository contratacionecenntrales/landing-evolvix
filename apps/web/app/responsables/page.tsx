import Link from "next/link";
import { History, RefreshCw, Vote } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatTile } from "@/components/stat-tile";
import { MarketScope } from "@/components/market-scope";
import { currentMarket, inMarket } from "@/lib/market";
import { getHeads, roundIfDue } from "@/lib/heads";
import { headsRoundAction } from "./actions";
import type { HeadVote } from "@evolvix/ops";

export const dynamic = "force-dynamic";

const VOTE: Record<HeadVote, { label: string; mark: string; cls: string }> = {
  SI: { label: "Sí", mark: "✓", cls: "border-good text-good-text" },
  NO: { label: "No", mark: "✕", cls: "border-critical text-critical" },
  DUDA: { label: "Duda", mark: "?", cls: "border-warning text-ink" },
};
const fmt = (d: Date | string) => new Date(d).toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function VoteBadge({ vote, testId }: { vote: HeadVote; testId?: string }) {
  const v = VOTE[vote];
  return <Badge className={v.cls} data-testid={testId}><span aria-hidden className="font-mono">{v.mark}</span>{v.label}</Badge>;
}

export default async function ResponsablesPage() {
  await roundIfDue().catch(() => undefined);
  const heads = getHeads();
  const [last, history, market] = await Promise.all([heads.latest(), heads.history(24), currentMarket()]);
  const r = last?.round ?? null;
  const products = (r?.products ?? []).filter((p) => inMarket(market.space, p.marketplace));
  const hidden = (r?.products.length ?? 0) - products.length;
  const count = (v: HeadVote) => products.filter((p) => p.table === v).length;
  const order: Record<HeadVote, number> = { SI: 0, DUDA: 1, NO: 2 };
  const sorted = [...products].sort((a, b) => order[a.table] - order[b.table] || b.totalScore - a.totalScore);
  const changes = (r?.changes ?? []).filter((c) => products.some((p) => p.productId === c.productId));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Mesa de responsables"
        summary={<>Cada hora, cada jefe de departamento dice sí, no o duda sobre cada producto, con su motivo. Todo queda guardado.</>}
        info={<>Siete responsables leen los mismos datos y votan desde su área: Mercado (demanda y competencia), Producto y compras (margen, coste y plazo),
          Crecimiento (coste de captar clientes y diferenciación), Marca y legal (patentes, marcas, certificados), Logística (tamaño, peso, peligrosidad),
          Plataforma y resultados (filtros del Top 5) y Riesgo (Director de Proyecto: estrés, colchón y la prudencia del plan). La mesa dice <b>no</b> si veta
          Producto, Legal o Riesgo, si tres dicen no o si el Gatekeeper lo rechaza; dice <b>sí</b> solo con 5 o más síes, ningún no y PASS; si no, <b>duda</b>.
          Corre cada {heads.policy.everyMinutes} minutos, día y noche, aunque el piloto automático esté en pausa. Proponen; no compran ni aprueban:
          el CEO delegado no aprueba un producto al que la mesa dice no.</>}
        meta={<MarketScope market={market} hidden={hidden} />}
        actions={<form action={headsRoundAction}>
          <Button type="submit" variant="outline" data-testid="heads-round"><RefreshCw aria-hidden className="size-4" />Votar ahora</Button>
        </form>}
      />

      <div className="grid gap-3 sm:grid-cols-4">
        <StatTile label="Sí" value={r ? String(count("SI")) : "—"} hint={r ? `de ${products.length} productos` : "Aún no hay ronda"} />
        <StatTile label="No" value={r ? String(count("NO")) : "—"} hint="veto o tres en contra" />
        <StatTile label="En duda" value={r ? String(count("DUDA")) : "—"} hint="lo que falta, en cada fila" />
        <StatTile label="Última ronda" value={last ? fmt(last.createdAt) : "—"} hint={last ? `${changes.length} cambio(s) · ${last.trigger} · ${heads.policy.version}` : ""} />
      </div>

      {changes.length ? (
        <Card data-testid="heads-changes">
          <CardHeader><CardTitle>Cambios desde la ronda anterior</CardTitle></CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2 text-sm">
              {changes.map((c) => (
                <li key={c.productId} className="flex flex-wrap items-center gap-2">
                  <Link href={`/productos/${c.productId}`} className="font-medium underline-offset-2 hover:underline">{c.name}</Link>
                  {c.from ? <VoteBadge vote={c.from} /> : <Badge>Nuevo</Badge>}<span aria-hidden>→</span><VoteBadge vote={c.to} />
                  <span className="text-ink-2">{c.reason}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card data-testid="heads-table">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Vote aria-hidden className="size-4" />Votos de la última ronda</CardTitle>
          <CardDescription>Primero los síes. Abre un producto para ver el motivo y los datos de cada responsable.</CardDescription>
        </CardHeader>
        <CardContent>
          {!r ? <p className="text-sm text-ink-2">Aún no hay ninguna ronda: pulsa «Votar ahora» o espera a la siguiente hora.</p>
            : !sorted.length ? <p className="text-sm text-ink-2">Ningún producto evaluado en este mercado.</p> : (
            <ul className="flex flex-col divide-y divide-line">
              {sorted.map((p) => (
                <li key={p.productId} data-testid="heads-product" className="py-2">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                      <VoteBadge vote={p.table} testId="heads-table-vote" />
                      <span className="font-medium">{p.name}</span>
                      <span className="text-xs text-ink-2">{p.marketplace} · Gatekeeper {p.verdict} {p.totalScore.toFixed(1)}</span>
                      <span className="ml-auto flex gap-1" aria-label={`${p.yes} sí, ${p.no} no, ${p.doubt} en duda`}>
                        {p.heads.map((h) => <span key={h.key} title={`${h.area}: ${VOTE[h.vote].label}`} className={`inline-flex size-5 items-center justify-center rounded border font-mono text-[11px] ${VOTE[h.vote].cls}`}>{VOTE[h.vote].mark}</span>)}
                      </span>
                    </summary>
                    <div className="mt-2 flex flex-col gap-2 pl-2">
                      <p className="text-xs text-ink-2">{p.tableReason}</p>
                      <table className="w-full text-left text-xs">
                        <thead className="text-ink-2"><tr><th className="py-1 pr-2 font-medium">Responsable</th><th className="py-1 pr-2 font-medium">Voto</th><th className="py-1 pr-2 font-medium">Motivo</th><th className="py-1 font-medium">Datos</th></tr></thead>
                        <tbody>
                          {p.heads.map((h) => (
                            <tr key={h.key} className="border-t border-line align-top">
                              <td className="py-1 pr-2">{h.area}<div className="text-ink-2">{h.name}</div></td>
                              <td className="py-1 pr-2"><VoteBadge vote={h.vote} /></td>
                              <td className="py-1 pr-2">{h.reason}</td>
                              <td className="py-1 text-ink-2">{h.evidence.join(" · ")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <Link href={`/productos/${p.productId}`} className="text-xs underline underline-offset-2">Abrir el producto</Link>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {r ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Por responsable</CardTitle><CardDescription>Cuántos productos aprueba, rechaza o deja en duda cada uno (todos los mercados).</CardDescription></CardHeader>
            <CardContent>
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-ink-2"><tr><th className="py-1 font-medium">Área</th><th className="py-1 text-right font-medium">Sí</th><th className="py-1 text-right font-medium">No</th><th className="py-1 text-right font-medium">Duda</th></tr></thead>
                <tbody>{r.byHead.map((h) => <tr key={h.key} className="border-t border-line"><td className="py-1">{h.area}</td><td className="py-1 text-right font-mono tabular-nums">{h.yes}</td><td className="py-1 text-right font-mono tabular-nums">{h.no}</td><td className="py-1 text-right font-mono tabular-nums">{h.doubt}</td></tr>)}</tbody>
              </table>
            </CardContent>
          </Card>
          <Card data-testid="heads-history">
            <CardHeader><CardTitle className="flex items-center gap-2"><History aria-hidden className="size-4" />Rondas guardadas</CardTitle><CardDescription>Las últimas {history.length}; cada una queda en la base de datos.</CardDescription></CardHeader>
            <CardContent>
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-ink-2"><tr><th className="py-1 font-medium">Hora</th><th className="py-1 text-right font-medium">Sí</th><th className="py-1 text-right font-medium">No</th><th className="py-1 text-right font-medium">Duda</th><th className="py-1 text-right font-medium">Cambios</th></tr></thead>
                <tbody>{history.map((h) => <tr key={h.id} className="border-t border-line"><td className="py-1">{fmt(h.createdAt)} <span className="text-xs text-ink-2">{h.trigger}</span></td><td className="py-1 text-right font-mono tabular-nums">{h.yes}</td><td className="py-1 text-right font-mono tabular-nums">{h.no}</td><td className="py-1 text-right font-mono tabular-nums">{h.doubt}</td><td className="py-1 text-right font-mono tabular-nums">{h.changes}</td></tr>)}</tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
