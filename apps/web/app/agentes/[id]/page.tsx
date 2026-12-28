import Link from "next/link";
import { notFound } from "next/navigation";
import { AGENT_DEFINITIONS, type AgentReport, type DepartmentAgent } from "@evolvix/agents";
import { RecommendationBadge, RunStatusBadge, SeverityIcon } from "@/components/agent-badges";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { metricLabel, metricValue } from "@/lib/agent-format";
import { dateTime, int } from "@/lib/format";
import { getRepos } from "@/lib/niche";
import { RichText } from "@/components/rich-text";
import { RetryRunButton, RunAutoRefresh } from "./live";

export const dynamic = "force-dynamic";

type Run = NonNullable<Awaited<ReturnType<ReturnType<typeof getRepos>["agentRuns"]["get"]>>>;
type Msg = Run["messages"][number];
type Block = { type: string; text?: string; name?: string; id?: string; input?: unknown; thinking?: string };

const ARTIFACT_LABEL: Record<string, string> = {
  LISTING_DRAFT: "Listing", TIKTOK_SCRIPT: "Guion TikTok", PPC_PLAN: "Plan PPC", RFQ: "RFQ", CASHFLOW: "Flujo de caja",
  COMPLIANCE_PLAN: "Plan de compliance", NOTE: "Nota",
};

export default async function AgentRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const run = await getRepos().agentRuns.get(id);
  if (!run) notFound();
  const agent = AGENT_DEFINITIONS[run.agent as DepartmentAgent];
  const isJarvis = run.agent === "JARVIS";
  const report = isJarvis ? null : (run.output as AgentReport | null);
  const jarvisAnswer = isJarvis ? ((run.output as { answer?: string } | null)?.answer ?? null) : null;
  const seconds = run.finishedAt ? (run.finishedAt.getTime() - run.startedAt.getTime()) / 1000 : null;
  const toolMsgs = run.messages.filter((m) => m.role === "tool");
  const toolNames = new Map(toolMsgs.map((m) => [(m.content as { toolUseId: string }).toolUseId, m.toolName ?? "?"]));

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {isJarvis && run.conversationId ? <Link href={`/jarvis?c=${run.conversationId}`} className="text-xs text-ink-2 hover:underline">← Conversación en el Command Center</Link>
            : run.parentRunId ? <Link href={`/agentes/${run.parentRunId}`} className="text-xs text-ink-2 hover:underline">← {run.parent?.agent === "JARVIS" ? "Turno de Jarvis que delegó" : "Ejecución que hizo la consulta"}</Link>
            : run.evaluationId ? <Link href={`/evaluaciones/${run.evaluationId}`} className="text-xs text-ink-2 hover:underline">← Evaluación</Link>
            : <Link href="/agentes" className="text-xs text-ink-2 hover:underline">← Agentes</Link>}
          <h1 className="text-xl font-semibold">{agent?.name ?? (isJarvis ? "Jarvis" : run.agent)}</h1>
          <p className="text-sm text-ink-2">{run.product?.name ?? "Sin producto"}{run.project ? ` · ${run.project.name}` : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          {!isJarvis && run.evaluationId && (run.status === "FAILED" || run.status === "SUCCEEDED" || run.status === "CANCELLED") ? <RetryRunButton runId={run.id} /> : null}
          <RunStatusBadge status={run.status} />
          {report ? <RecommendationBadge value={report.recommendation} /> : null}
        </div>
      </header>

      <RunAutoRefresh status={run.status} />

      <Card>
        <CardHeader><CardTitle>Tarea</CardTitle></CardHeader>
        <CardContent className="whitespace-pre-line text-sm">{run.task}</CardContent>
      </Card>

      {run.error ? (
        <Card>
          <CardHeader><CardTitle>Error</CardTitle></CardHeader>
          <CardContent className="flex items-start gap-2 text-sm"><SeverityIcon severity="CRITICAL" /><span>{run.error}</span></CardContent>
        </Card>
      ) : null}

      {jarvisAnswer ? (
        <Card>
          <CardHeader><CardTitle>Respuesta de Jarvis</CardTitle></CardHeader>
          <CardContent className="text-sm"><RichText text={jarvisAnswer} /></CardContent>
        </Card>
      ) : null}

      {report ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Informe</CardTitle>
              <CardDescription>Confianza {Math.round(report.confidence * 100)} % · cada hallazgo enlaza a las llamadas de herramienta que lo sustentan.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <p className="text-base">{report.summary}</p>
              {Object.keys(report.metrics).length ? (
                <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {Object.entries(report.metrics).map(([k, v]) => (
                    <div key={k} className="rounded-lg border border-line p-3">
                      <dt className="text-xs text-ink-2">{metricLabel(k)}</dt>
                      <dd className="text-lg font-semibold tabular-nums">{metricValue(k, v)}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              <ul className="flex flex-col gap-3">
                {report.findings.map((f, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    <SeverityIcon severity={f.severity} />
                    <div>
                      <div className="font-medium">{f.title}</div>
                      <div className="text-ink-2">{f.detail}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {f.evidence.map((e) => (
                          <a key={e} href={`#${e}`} className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-ink-2 hover:bg-surface-2">
                            {toolNames.get(e) ?? "?"} · {e.slice(-8)}
                          </a>
                        ))}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {report.actions.length ? (
            <Card>
              <CardHeader><CardTitle>Acciones propuestas</CardTitle></CardHeader>
              <CardContent>
                <Table>
                  <thead><tr><Th>Prioridad</Th><Th>Responsable</Th><Th>Acción</Th></tr></thead>
                  <tbody>
                    {report.actions.map((a, i) => (
                      <tr key={i}>
                        <Td className="font-mono text-xs">{a.priority}</Td>
                        <Td className="whitespace-nowrap">{a.owner === "CEO" ? "CEO" : AGENT_DEFINITIONS[a.owner].name}</Td>
                        <Td>{a.action}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </CardContent>
            </Card>
          ) : null}

          {report.artifacts.map((a, i) => (
            <Card key={i}>
              <CardHeader><CardTitle>{a.title}</CardTitle><CardDescription>{ARTIFACT_LABEL[a.kind] ?? a.kind}</CardDescription></CardHeader>
              <CardContent><pre className="whitespace-pre-wrap rounded-lg bg-surface-2 p-4 font-mono text-xs leading-relaxed">{a.body}</pre></CardContent>
            </Card>
          ))}
        </>
      ) : null}

      {run.children.length ? (
        <Card>
          <CardHeader><CardTitle>{isJarvis ? "Agentes delegados (en paralelo)" : "Consultas a otros agentes"}</CardTitle></CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2 text-sm">
              {run.children.map((c) => {
                const r = c.output as AgentReport | null;
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-2">
                    <Link className="font-medium underline-offset-2 hover:underline" href={`/agentes/${c.id}`}>{AGENT_DEFINITIONS[c.agent as DepartmentAgent]?.name ?? c.agent}</Link>
                    <RunStatusBadge status={c.status} />
                    {r ? <RecommendationBadge value={r.recommendation} /> : null}
                    <span className="text-ink-2">{r?.summary ?? c.error}</span>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Traza</CardTitle>
          <CardDescription>Mensajes del agente y llamadas a herramientas en orden, tal como se persistieron.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="flex flex-col gap-3">
            {run.messages.map((m) => <TraceItem key={m.id} m={m} />)}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Auditoría</CardTitle></CardHeader>
        <CardContent className="grid gap-1 text-xs md:grid-cols-2">
          <div><span className="text-ink-2">Modo:</span> {run.mode} · <span className="text-ink-2">modelo:</span> {run.model ?? "—"}</div>
          <div><span className="text-ink-2">Políticas:</span> {run.policyVersion ?? "—"}</div>
          <div><span className="text-ink-2">Inicio:</span> {dateTime(run.startedAt)}{seconds !== null ? ` · ${seconds.toFixed(1)} s` : ""}</div>
          <div><span className="text-ink-2">Tokens:</span> {int(run.tokensIn ?? 0)} entrada · {int(run.tokensOut ?? 0)} salida</div>
          <div className="font-mono">{run.id}</div>
        </CardContent>
      </Card>
    </div>
  );
}

function TraceItem({ m }: { m: Msg }) {
  if (m.role === "user") {
    const text = typeof m.content === "string" ? m.content : JSON.stringify(m.content);
    return (
      <li className="rounded-lg border border-line p-3 text-sm">
        <details>
          <summary className="cursor-pointer text-xs font-medium text-ink-2">Mensaje al agente</summary>
          <pre className="mt-2 whitespace-pre-wrap font-mono text-xs">{text}</pre>
        </details>
      </li>
    );
  }
  if (m.role === "assistant") {
    const c = m.content as { blocks?: Block[]; stopReason?: string };
    const texts = (c.blocks ?? []).filter((b) => b.type === "text" && b.text).map((b) => b.text!);
    const thinking = (c.blocks ?? []).some((b) => b.type === "thinking");
    if (!texts.length && !thinking) return null;
    return (
      <li className="rounded-lg bg-surface-2 p-3 text-sm">
        <div className="text-xs text-ink-2">Agente{thinking ? " · razonamiento interno (no expuesto)" : ""}</div>
        {texts.map((t, i) => <p key={i} className="whitespace-pre-line">{t}</p>)}
      </li>
    );
  }
  const t = m.content as { toolUseId: string; input: unknown; output?: unknown; error?: string };
  return (
    <li id={t.toolUseId} className="scroll-mt-6 rounded-lg border border-line p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {t.error !== undefined ? <SeverityIcon severity="CRITICAL" /> : null}
        <span className="font-mono text-xs font-semibold">{m.toolName}</span>
        <span className="font-mono text-[11px] text-ink-2">{t.toolUseId}</span>
      </div>
      {t.error !== undefined ? <p className="mt-1 text-critical">{t.error}</p> : null}
      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-ink-2">Entrada y resultado</summary>
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          <pre className="max-h-80 overflow-auto rounded bg-surface-2 p-2 font-mono text-[11px]">{JSON.stringify(t.input, null, 2)}</pre>
          <pre className="max-h-80 overflow-auto rounded bg-surface-2 p-2 font-mono text-[11px]">{t.error !== undefined ? "—" : JSON.stringify(t.output, null, 2)}</pre>
        </div>
      </details>
    </li>
  );
}
