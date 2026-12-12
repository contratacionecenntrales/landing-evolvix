import Link from "next/link";
import { AlertTriangle, Info, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dateTime } from "@/lib/format";
import { CONVERSATION_ID, commandCenter } from "@/lib/jarvis";
import { AGENT_LABEL, DECISION_TEXT, MEMORY_LABEL } from "@/lib/jarvis-labels";
import { getRepos } from "@/lib/niche";
import { JarvisChat, type TurnView } from "./chat";
import { SwarmLive } from "@/components/swarm-live";
import { buildKanban } from "@/lib/kanban";
import { Kanban } from "./kanban";
import { Managers } from "./managers";

export const dynamic = "force-dynamic";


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
    steps: [], draft: "", answer: t.answer, proposals: t.proposals, error: t.error, briefs: t.briefs, missions: t.missions,
    agents: t.agents.map((a) => ({ runId: a.runId, agent: a.agent, parentRunId: t.runId, status: a.status === "SUCCEEDED" ? "SUCCEEDED" : a.status === "FAILED" ? "FAILED" : "RUNNING", recommendation: a.recommendation, summary: a.summary, tools: a.tools, error: a.error, consultations: a.consultations })),
  }));
  const pendingIds = cc.pending.map((p) => p.product.latest!.evaluationId);
  const productIdByEvaluation = Object.fromEntries(cc.pending.map((p) => [p.product.latest!.evaluationId, p.product.productId]));
  const kanban = buildKanban(cc.board, cc.pending.map(({ product, proposal }) => ({
    product: { productId: product.productId, name: product.name, latest: product.latest ? { evaluationId: product.latest.evaluationId, verdict: product.latest.verdict, totalScore: product.latest.totalScore } : null },
    proposal: proposal ? { type: proposal.type, rationale: proposal.rationale, runId: proposal.runId } : null,
  })));
  const focus = sp.f && cc.focusOptions.some((o) => o.evaluationId === sp.f) ? sp.f : null;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-ink-2">War Room · Pantalla 1</p>
          <h1 className="text-xl font-semibold">Jarvis · Command Center</h1>
          <p className="text-sm text-ink-2">Órdenes en lenguaje natural, agentes trabajando en tiempo real y tus decisiones. {briefing.headline}.</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Badge>Modo {mode}</Badge>
          {conversationId ? <Link className="text-ink-2 hover:underline" href="/jarvis">Nueva conversación</Link> : null}
        </div>
      </header>

      <section aria-labelledby="managers" className="flex flex-col gap-3">
        <h2 id="managers" className="text-sm font-semibold">Resumen de los Managers y estado del enjambre</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Managers managers={cc.managers} />
          <Card data-testid="swarm-panel">
            <CardHeader><CardTitle>Estado del enjambre</CardTitle><CardDescription>En directo: sigue la misión en curso o la próxima que lances.</CardDescription></CardHeader>
            <CardContent>
              {cc.swarmError ? <p className="text-xs text-critical">{cc.swarmError}</p>
                : <SwarmLive follow missionId={cc.latestMission?.id ?? null} query={cc.latestMission?.query ?? null} status={cc.latestMission?.status} events={cc.latestMission?.events ?? []} />}
            </CardContent>
          </Card>
        </div>
      </section>

      <section aria-labelledby="kanban" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="kanban" className="text-sm font-semibold">Decisiones — oportunidades del enjambre y productos evaluados</h2>
          <p className="text-xs text-ink-2">Cada tarjeta empieza en la columna que propone JARVIS; tu decisión la mueve y queda en la memoria.</p>
        </div>
        <Kanban cards={kanban} />
      </section>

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
