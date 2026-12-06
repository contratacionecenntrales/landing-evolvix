import Link from "next/link";
import { AlertTriangle, Info, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { VerdictBadge } from "@/components/verdict-badge";
import { dateTime, pct } from "@/lib/format";
import { CONVERSATION_ID, commandCenter } from "@/lib/jarvis";
import { AGENT_LABEL, DECISION_TEXT, MEMORY_LABEL } from "@/lib/jarvis-labels";
import { getRepos } from "@/lib/niche";
import { JarvisChat, type TurnView } from "./chat";
import { DecisionForm } from "./decision-form";

export const dynamic = "force-dynamic";

const PENDING_SHOWN = 4;

const SEVERITY = {
  CRITICAL: { Icon: XCircle, color: "var(--critical)", label: "Crítica" },
  WARN: { Icon: AlertTriangle, color: "var(--warning)", label: "Alerta" },
  INFO: { Icon: Info, color: "var(--text-2)", label: "Info" },
} as const;

export default async function CommandCenterPage({ searchParams }: { searchParams: Promise<{ c?: string; f?: string }> }) {
  const sp = await searchParams;
  const conversationId = sp.c && CONVERSATION_ID.test(sp.c) ? sp.c : null;
  const now = new Date();
  const [cc, turns] = await Promise.all([
    commandCenter(now),
    conversationId ? getRepos().agentRuns.conversation(conversationId) : Promise.resolve([]),
  ]);
  const mode = process.env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const { briefing } = cc;
  const initialTurns: TurnView[] = turns.map((t) => ({
    key: t.runId, message: t.message, runId: t.runId, status: t.status === "SUCCEEDED" ? "SUCCEEDED" : t.status === "FAILED" ? "FAILED" : "RUNNING",
    steps: [], draft: "", answer: t.answer, proposals: t.proposals, error: t.error,
    agents: t.agents.map((a) => ({ runId: a.runId, agent: a.agent, parentRunId: t.runId, status: a.status === "SUCCEEDED" ? "SUCCEEDED" : a.status === "FAILED" ? "FAILED" : "RUNNING", recommendation: a.recommendation, summary: a.summary, tools: a.tools, error: a.error, consultations: a.consultations })),
  }));
  const pendingIds = cc.pending.map((p) => p.product.latest!.evaluationId);
  const productIdByEvaluation = Object.fromEntries(cc.pending.map((p) => [p.product.latest!.evaluationId, p.product.productId]));
  const focus = sp.f && cc.focusOptions.some((o) => o.evaluationId === sp.f) ? sp.f : null;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Jarvis · Command Center</h1>
          <p className="text-sm text-ink-2">Órdenes en lenguaje natural, agentes trabajando en tiempo real y tus decisiones. {briefing.headline}.</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Badge>Modo {mode}</Badge>
          {conversationId ? <Link className="text-ink-2 hover:underline" href="/jarvis">Nueva conversación</Link> : null}
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardHeader>
            <CardTitle>Conversación</CardTitle>
            <CardDescription>Jarvis delega en paralelo y te muestra cada agente mientras trabaja. Las cifras salen de herramientas auditables.</CardDescription>
          </CardHeader>
          <CardContent>
            <JarvisChat key={conversationId ?? "new"} conversationId={conversationId} initialTurns={initialTurns}
              focusOptions={cc.focusOptions} initialFocus={focus} pendingEvaluationIds={pendingIds} productIdByEvaluation={productIdByEvaluation} decidedByEvaluation={cc.decidedByEvaluation} />
          </CardContent>
        </Card>

        <aside className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Pendiente de tu decisión</CardTitle>
              <CardDescription>Productos en revisión sin decisión tras su última evaluación.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {cc.pending.length === 0 ? <p className="text-sm text-ink-2">Nada pendiente.</p> : cc.pending.slice(0, PENDING_SHOWN).map(({ product: p, proposal }) => (
                <div key={p.productId} className="flex flex-col gap-2 border-b border-line pb-4 last:border-0 last:pb-0" data-testid="pending-decision">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/evaluaciones/${p.latest!.evaluationId}`} className="text-sm font-medium hover:underline">{p.name}</Link>
                    <VerdictBadge verdict={p.latest!.verdict} />
                  </div>
                  <div className="text-xs text-ink-2 tabular-nums">
                    {p.latest!.totalScore.toLocaleString("es-ES", { maximumFractionDigits: 1 })}/100{p.latest!.primary ? ` · margen ${pct(p.latest!.primary.netMargin)} · ROI ${pct(p.latest!.primary.roi, 0)}` : ""}
                  </div>
                  {proposal ? (
                    <p className="text-xs"><span className="font-medium">Jarvis propone: {DECISION_TEXT[proposal.type]}.</span> <span className="text-ink-2">{proposal.rationale}</span></p>
                  ) : <p className="text-xs text-ink-2">Sin propuesta de Jarvis todavía.</p>}
                  <DecisionForm compact productId={p.productId} evaluationId={p.latest!.evaluationId} jarvisRunId={proposal?.runId ?? null} rationale={proposal?.rationale} />
                </div>
              ))}
              {cc.pending.length > PENDING_SHOWN ? <p className="text-xs text-ink-2">Y {cc.pending.length - PENDING_SHOWN} más, ordenados por puntuación (pídele a Jarvis el estado del pipeline).</p> : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Briefing {briefing.date}</CardTitle>
              <CardDescription>{briefing.counts.products} productos · {briefing.counts.inExecution} en ejecución · {briefing.counts.rejected} rechazados</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 text-sm">
              <section>
                <h3 className="mb-1 text-xs font-medium text-ink-2">Oportunidades</h3>
                {briefing.opportunities.length ? (
                  <ul className="flex flex-col gap-1">{briefing.opportunities.map((o) => (
                    <li key={o.productId}><Link href={`/evaluaciones/${o.evaluationId}`} className="hover:underline">{o.title}</Link><div className="text-xs text-ink-2">{o.detail}</div></li>
                  ))}</ul>
                ) : <p className="text-xs text-ink-2">Sin oportunidades activas.</p>}
              </section>
              <section>
                <h3 className="mb-1 text-xs font-medium text-ink-2">Alertas</h3>
                {briefing.alerts.length ? (
                  <ul className="flex flex-col gap-2">{briefing.alerts.map((a, i) => {
                    const s = SEVERITY[a.severity];
                    return (
                      <li key={i} className="flex items-start gap-2">
                        <s.Icon aria-label={s.label} className="mt-0.5 size-4 shrink-0" style={{ color: s.color }} />
                        <div><div>{a.title}</div><div className="text-xs text-ink-2">{a.detail}</div></div>
                      </li>
                    );
                  })}</ul>
                ) : <p className="text-xs text-ink-2">Sin alertas.</p>}
              </section>
              <section data-testid="market-alerts">
                <h3 className="mb-1 flex items-center justify-between text-xs font-medium text-ink-2">
                  <span>Alertas de mercado</span>
                  <Link className="font-normal hover:underline" href="/alertas">Ver todas ({cc.marketAlerts.length})</Link>
                </h3>
                {cc.marketAlerts.length ? (
                  <ul className="flex flex-col gap-2">{cc.marketAlerts.slice(0, 4).map((a) => {
                    const s = SEVERITY[a.severity === "WARNING" ? "WARN" : a.severity];
                    return (
                      <li key={a.id} className="flex items-start gap-2">
                        <s.Icon aria-label={s.label} className="mt-0.5 size-4 shrink-0" style={{ color: s.color }} />
                        <div>{a.title}{a.status === "ACKNOWLEDGED" ? <span className="text-xs text-ink-2"> · vista</span> : null}</div>
                      </li>
                    );
                  })}</ul>
                ) : <p className="text-xs text-ink-2">Sin alertas de los marketplaces.</p>}
              </section>
              <section>
                <h3 className="mb-1 text-xs font-medium text-ink-2">Siguientes pasos</h3>
                <ul className="flex flex-col gap-1 text-xs">{briefing.nextSteps.slice(0, 8).map((n, i) => (
                  <li key={i}><span className="font-medium">{n.owner === "CEO" ? "CEO" : AGENT_LABEL[n.owner]}:</span> {n.title}</li>
                ))}</ul>
              </section>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Memoria ejecutiva</CardTitle>
              <CardDescription>Lo último que Jarvis recuerda (búsqueda semántica con pgvector).</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-2 text-xs">{cc.memories.map((m) => (
                <li key={m.id}><span className="font-medium">{MEMORY_LABEL[m.kind]}</span> · <span className="text-ink-2">{dateTime(new Date(m.createdAt))}</span><div className="line-clamp-3">{m.content}</div></li>
              ))}</ul>
            </CardContent>
          </Card>

          {cc.decisions.length ? (
            <Card>
              <CardHeader><CardTitle>Decisiones recientes</CardTitle></CardHeader>
              <CardContent>
                <ul className="flex flex-col gap-2 text-xs">{cc.decisions.map((d) => (
                  <li key={d.id}><span className="font-medium">{DECISION_TEXT[d.type] ?? d.type}</span> · {d.product?.name ?? "—"} · <span className="text-ink-2">{dateTime(d.decidedAt)}</span><div className="line-clamp-2 text-ink-2">{d.rationale}</div></li>
                ))}</ul>
              </CardContent>
            </Card>
          ) : null}

          {cc.conversations.length ? (
            <Card>
              <CardHeader><CardTitle>Conversaciones</CardTitle></CardHeader>
              <CardContent>
                <ul className="flex flex-col gap-1 text-xs">{cc.conversations.map((c) => (
                  <li key={c.conversationId}><Link href={`/jarvis?c=${c.conversationId}`} className={`hover:underline ${c.conversationId === conversationId ? "font-semibold" : ""}`}>{c.firstMessage.slice(0, 70)}</Link>
                    <span className="text-ink-2"> · {c.turns} turno(s) · {dateTime(c.lastAt)}</span></li>
                ))}</ul>
              </CardContent>
            </Card>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
