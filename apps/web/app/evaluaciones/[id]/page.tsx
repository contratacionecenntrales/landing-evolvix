import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Info, XCircle } from "lucide-react";
import { MetricMeter } from "@/components/metric-meter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { VerdictBadge } from "@/components/verdict-badge";
import { dateTime, MARKETPLACE_LABEL, money, pct } from "@/lib/format";
import { getRepos } from "@/lib/niche";
import { launcherDefaults } from "@/lib/agents";
import { AGENT_DEFINITIONS, DEPARTMENT_AGENTS } from "@evolvix/agents";
import { AgentLauncher } from "./agent-launcher";
import { AgentRunsTable } from "@/components/agent-runs-table";
import type { GatekeeperResult } from "@evolvix/gatekeeper";

export const dynamic = "force-dynamic";

type UE = GatekeeperResult["unitEconomics"][string];
/** P&L lines: label, accessor, format, emphasis. */
const PNL_ROWS: Array<[string, (u: UE) => number, "money" | "pct" | "pct0", boolean?]> = [
  ["Precio de venta", (u) => u.grossPrice, "money"],
  ["IVA", (u) => u.vatAmount, "money"],
  ["Ingreso neto", (u) => u.netRevenue, "money", true],
  ["Coste aterrizado", (u) => u.landed.total, "money"],
  ["Comisión + DST", (u) => u.referralFee + u.digitalServicesFee, "money"],
  ["Fulfilment", (u) => u.fulfillmentFee, "money"],
  ["Almacenaje", (u) => u.storageCost, "money"],
  ["Devoluciones (esperado)", (u) => u.returnsCost, "money"],
  ["Afiliados", (u) => u.affiliateCost, "money"],
  ["Beneficio antes de publicidad", (u) => u.netProfit, "money", true],
  ["Margen neto", (u) => u.netMargin, "pct", true],
  ["ROI", (u) => u.roi, "pct0"],
  ["ACOS de equilibrio", (u) => u.breakEvenAcos, "pct"],
];

export default async function EvaluationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const e = await getRepos().evaluations.get(id);
  if (!e) notFound();
  const r = e.result;
  const ues = Object.values(r.unitEconomics);
  const warnings = r.flags.filter((f) => f.code !== "INSUFFICIENT_DATA");
  const repos = getRepos();
  const project = e.product.projectId ? await repos.projects.get(e.product.projectId) : null;
  const activeRows = e.product.projectId ? await repos.imports.activeRows(e.product.projectId) : {};
  const runs = await repos.agentRuns.list({ evaluationId: e.id, limit: 20 });
  const market = await repos.ops.productStudy(e.productId).catch(() => null);
  const mainImage = market?.study?.images[0];
  const agents = DEPARTMENT_AGENTS.map((k) => {
    const a = AGENT_DEFINITIONS[k];
    return { kind: a.kind, name: a.name, role: a.role, defaultObjective: a.defaultObjective, tools: a.tools };
  });

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-end gap-4">
          {mainImage ? (
            <Link href={`/productos/${e.productId}`} title="Imágenes y estudio de mercado" className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element -- catalog image from the marketplace CDN */}
              <img src={mainImage.url} alt={e.product.name} className="size-20 rounded-md border border-line bg-white object-contain" data-testid="evaluation-image" />
            </Link>
          ) : null}
          <div>
          {e.product.projectId ? <Link href={`/nichos/${e.product.projectId}`} className="text-xs text-ink-2 hover:underline">← Nicho</Link>
            : <Link href="/" className="text-xs text-ink-2 hover:underline">← Panel</Link>}
          <h1 className="text-xl font-semibold">{e.product.name}</h1>
          <p className="text-sm text-ink-2">
            {e.product.category} · {MARKETPLACE_LABEL[e.product.primaryMarketplace]} ·{" "}
            <Link href={`/productos/${e.productId}`} className="underline">estudio de mercado en Amazon{market?.study ? ` (viable en ${market.study.summary.viable}/6)` : ""}</Link>
          </p>
          </div>
        </div>
        <div className="flex items-end gap-4">
          <div className="text-right">
            <div className="text-5xl font-semibold leading-none">{r.totalScore.toFixed(1)}</div>
            <div className="text-xs text-ink-2">de 100 puntos</div>
          </div>
          <VerdictBadge verdict={r.verdict} />
        </div>
      </header>

      <Card>
        <CardHeader><CardTitle>Motivo del veredicto</CardTitle></CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-1 text-sm">
            {r.verdictReasons.map((reason) => <li key={reason}>• {reason}</li>)}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Las 12 métricas</CardTitle>
          <CardDescription>Puntos obtenidos sobre el peso de cada métrica. Pasa el cursor por una fila para ver el detalle.</CardDescription>
        </CardHeader>
        <CardContent>
          {r.metrics.map((m) => (
            <MetricMeter key={m.id} label={`${m.id.slice(1, 3)} · ${m.label}`} points={m.points} weight={m.weight}
              title={m.explanation} incomplete={!m.dataComplete} />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Detalle por métrica</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <thead><tr><Th>Métrica</Th><Th className="text-right">Score</Th><Th className="text-right">Puntos</Th><Th>Explicación</Th><Th>Sub-scores</Th></tr></thead>
            <tbody>
              {r.metrics.map((m) => (
                <tr key={m.id}>
                  <Td className="whitespace-nowrap">{m.label}</Td>
                  <Td className="tabular text-right">{m.score.toFixed(3)}</Td>
                  <Td className="tabular text-right">{m.points.toFixed(2)} / {m.weight}</Td>
                  <Td className="text-xs">{m.explanation}
                    {m.knockouts.map((k) => <div key={k.code} className="mt-1 flex items-center gap-1"><XCircle aria-hidden className="size-3.5" style={{ color: "var(--critical)" }} />Knockout: {k.message}</div>)}
                  </Td>
                  <Td className="tabular text-xs text-ink-2">{Object.entries(m.components).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(" · ")}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Unit economics por marketplace</CardTitle>
          <CardDescription>Por pedido enviado, antes de publicidad. Margen sobre ingreso neto (sin IVA); ROI sobre coste aterrizado.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Table>
            <thead>
              <tr><Th>Partida (por pedido)</Th>{ues.map((u) => <Th key={u.marketplace} className="text-right">{MARKETPLACE_LABEL[u.marketplace]}</Th>)}</tr>
            </thead>
            <tbody>
              {PNL_ROWS.map(([label, get, kind, strong]) => (
                <tr key={label}>
                  <Td className={strong ? "font-medium" : ""}>{label}</Td>
                  {ues.map((u) => (
                    <Td key={u.marketplace} className={`tabular text-right ${strong ? "font-medium" : ""}`}>
                      {kind === "money" ? money(get(u), u.currency) : pct(get(u), kind === "pct0" ? 0 : 1)}
                      {label === "Fulfilment" && u.fulfillmentFeeEstimated ? "*" : ""}
                    </Td>
                  ))}
                </tr>
              ))}
              {ues.some((u) => !u.complete) ? (
                <tr><Td>Datos faltantes</Td>{ues.map((u) => <Td key={u.marketplace} className="text-right text-xs text-ink-2">{u.missing.join(", ") || "—"}</Td>)}</tr>
              ) : null}
            </tbody>
          </Table>
          {ues.map((u) => (
            <details key={u.marketplace} className="text-xs">
              <summary className="cursor-pointer text-ink-2">Desglose del coste aterrizado y supuestos — {MARKETPLACE_LABEL[u.marketplace]}</summary>
              <div className="mt-2 grid gap-1 md:grid-cols-3">
                {([["Producto", u.landed.goods], ["Flete", u.landed.freight], ["Seguro", u.landed.insurance], ["Costes fijos envío", u.landed.fixedShipmentCosts],
                  ["Arancel", u.landed.duty], ["Arancel adicional", u.landed.additionalTariff], ["MPF", u.landed.mpf], ["HMF", u.landed.hmf],
                  ["Preparación", u.landed.prep], ["Inbound", u.landed.inbound], ["IVA importación (recuperable)", u.landed.importVatRecoverable]] as const)
                  .map(([k, v]) => <div key={k} className="flex justify-between gap-2"><span className="text-ink-2">{k}</span><span className="tabular">{money(v, u.currency)}</span></div>)}
              </div>
              {u.feeSources ? (
                <p className="mt-2" data-testid="fee-sources">
                  <span className="text-ink-2">Fuente de tarifas — comisión:</span> {u.feeSources.referral} · <span className="text-ink-2">logística:</span> {u.feeSources.fulfillment}
                </p>
              ) : null}
              {u.assumptions.length ? <ul className="mt-2 list-disc pl-5 text-ink-2">{u.assumptions.map((a) => <li key={a}>{a}</li>)}</ul> : null}
            </details>
          ))}
          <p className="text-xs text-ink-2">* Tarifa estimada con la tabla de referencia (sin dato de SP-API). Las tarifas reales entran al sincronizar los marketplaces (Operaciones) y generan una nueva evaluación.</p>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Requisitos de compliance</CardTitle><CardDescription>Derivados de los atributos del producto. Agente Compliance.</CardDescription></CardHeader>
          <CardContent>
            {r.compliance.length === 0 ? <p className="text-sm text-ink-2">Sin requisitos específicos para las regiones evaluadas.</p> : (
              <ul className="flex flex-col gap-2 text-sm">
                {r.compliance.map((c) => (
                  <li key={c.code}><span className="font-medium">{c.region}</span> · {c.title} <span className="text-xs text-ink-2">({c.authority}, {c.status})</span>
                    <div className="text-xs text-ink-2">{c.note}</div></li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Alertas</CardTitle></CardHeader>
          <CardContent>
            {warnings.length === 0 ? <p className="text-sm text-ink-2">Sin alertas.</p> : (
              <ul className="flex flex-col gap-2 text-sm">
                {warnings.map((f) => (
                  <li key={`${f.metric}-${f.code}`} className="flex items-start gap-2">
                    {f.severity === "WARN"
                      ? <AlertTriangle aria-label="Alerta" className="mt-0.5 size-4 shrink-0" style={{ color: "var(--warning)" }} />
                      : <Info aria-label="Información" className="mt-0.5 size-4 shrink-0 text-ink-2" />}
                    <span>{f.message} <span className="text-xs text-ink-2">({f.metric})</span></span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card id="agentes">
        <CardHeader>
          <CardTitle>Enviar a un agente</CardTitle>
          <CardDescription>El agente trabaja sobre esta evaluación (candidato, keywords del nicho y los datos que añadas) con herramientas deterministas; cada cifra de su informe cita la llamada que la produjo.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <AgentLauncher evaluationId={e.id} agents={agents} defaults={await launcherDefaults(e.productId, project?.name)}
            hasKeywords={Boolean(activeRows.CEREBRO?.length || activeRows.MAGNET?.length)} />
          {runs.length ? <AgentRunsTable runs={runs} /> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Auditoría</CardTitle></CardHeader>
        <CardContent className="grid gap-1 text-xs md:grid-cols-2">
          <div><span className="text-ink-2">Política:</span> {r.policyVersion}</div>
          <div><span className="text-ink-2">Evaluado:</span> {dateTime(r.evaluatedAt)}</div>
          <div className="break-all"><span className="text-ink-2">Hash del input (SHA-256):</span> <span className="font-mono">{r.inputHash}</span></div>
          <div><span className="text-ink-2">Origen:</span> {e.triggeredBy ?? "—"} · <Link className="underline" href={`/evaluaciones/${e.id}/json`}>JSON completo</Link></div>
        </CardContent>
      </Card>
    </div>
  );
}
