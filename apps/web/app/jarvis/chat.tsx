"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Bot, CheckCircle2, Loader2, Send, User, XCircle } from "lucide-react";
import type { JarvisEvent, DecisionProposal } from "@evolvix/jarvis";
import type { ProductBrief } from "@evolvix/intelligence";
import { SwarmLive } from "@/components/swarm-live";
import { Badge } from "@/components/ui/badge";
import { RecommendationBadge } from "@/components/agent-badges";
import { RichText } from "@/components/rich-text";
import { Button } from "@/components/ui/button";
import { Label, Select, Textarea } from "@/components/ui/input";
import { AGENT_LABEL, DECISION_TEXT, TOOL_LABEL } from "@/lib/jarvis-labels";
import { DecisionForm } from "./decision-form";

type Status = "RUNNING" | "SUCCEEDED" | "FAILED";
type Step = { kind: "note"; text: string } | { kind: "tool"; id: string; name: string; ok: boolean | null; preview: string };
interface AgentView { runId: string; agent: string; parentRunId: string | null; status: Status; recommendation: string | null; summary: string | null; tools: number; error: string | null; consultations?: number }
export interface TurnView {
  key: string; message: string; runId: string | null; status: Status; steps: Step[]; draft: string; answer: string;
  proposals: DecisionProposal[]; agents: AgentView[]; error: string | null;
  briefs?: ProductBrief[];
  missions?: Array<{ missionId: string; query: string; mode: string; niche: string; keywords: string[]; markets: string[] }>;
}

interface Props {
  conversationId: string | null;
  initialTurns: TurnView[];
  focusOptions: Array<{ evaluationId: string; label: string }>;
  initialFocus: string | null;
  pendingEvaluationIds: string[];
  productIdByEvaluation: Record<string, string>;
  /** Latest CEO decision type per evaluation. */
  decidedByEvaluation: Record<string, string>;
}

const EXAMPLES = [
  "Buenos días, ¿qué hay hoy?",
  "Investiga el nicho de accesorios para mascotas en USA y Europa",
  "Analiza los contenedores de silicona para USA y Europa, dime si pasa nuestros 12 filtros y prepárame el escandallo",
  "Prepara el lanzamiento de los contenedores de silicona: listing y campañas PPC",
  "¿Cómo está el pipeline?",
  "Recuerda que el margen mínimo para suplementos es 35 %",
];

function apply(t: TurnView, e: JarvisEvent | { type: "error"; error: string }): TurnView {
  switch (e.type) {
    case "turn.started": return { ...t, runId: e.runId };
    case "text": return { ...t, draft: t.draft + e.delta };
    case "tool.started": {
      const steps = t.draft.trim() ? [...t.steps, { kind: "note" as const, text: t.draft.trim() }] : t.steps;
      return { ...t, draft: "", steps: [...steps, { kind: "tool", id: e.toolUseId, name: e.name, ok: null, preview: "" }] };
    }
    case "tool.finished":
      return { ...t, steps: t.steps.map((s) => (s.kind === "tool" && s.id === e.toolUseId ? { ...s, ok: e.ok, preview: e.preview } : s)) };
    case "agent.started":
      return { ...t, agents: [...t.agents, { runId: e.runId, agent: e.agent, parentRunId: e.parentRunId, status: "RUNNING", recommendation: null, summary: null, tools: 0, error: null }] };
    case "agent.tool":
      return { ...t, agents: t.agents.map((a) => (a.runId === e.runId ? { ...a, tools: a.tools + 1 } : a)) };
    case "agent.finished":
      return { ...t, agents: t.agents.map((a) => (a.runId === e.runId ? { ...a, status: e.status, recommendation: e.recommendation, summary: e.summary, error: e.error } : a)) };
    case "proposal":
      return { ...t, proposals: [...t.proposals.filter((p) => p.evaluationId !== e.proposal.evaluationId), e.proposal] };
    case "manager.brief":
      return { ...t, briefs: [...(t.briefs ?? []).filter((b) => b.evaluationId !== e.brief.evaluationId || b.managerKey !== e.brief.managerKey), e.brief] };
    case "mission.launched": {
      const { type: _t, ...m } = e;
      return { ...t, missions: [...(t.missions ?? []), m] };
    }
    case "turn.finished":
      return { ...t, status: e.status, answer: e.answer, draft: "", proposals: e.proposals, error: e.error };
    case "error":
      return { ...t, status: "FAILED", error: e.error, draft: "" };
    default: return t;
  }
}

export function JarvisChat({ conversationId, initialTurns, focusOptions, initialFocus, pendingEvaluationIds, productIdByEvaluation, decidedByEvaluation }: Props) {
  const router = useRouter();
  const [turns, setTurns] = useState<TurnView[]>(initialTurns);
  const [message, setMessage] = useState("");
  const [focus, setFocus] = useState(initialFocus ?? "");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [turns]);

  async function send(text: string) {
    const msg = text.trim();
    if (!msg || busy) return;
    setBusy(true);
    setMessage("");
    const key = `t${Date.now()}`;
    const update = (e: Parameters<typeof apply>[1]) => setTurns((ts) => ts.map((t) => (t.key === key ? apply(t, e) : t)));
    setTurns((ts) => [...ts, { key, message: msg, runId: null, status: "RUNNING", steps: [], draft: "", answer: "", proposals: [], agents: [], error: null }]);
    let conv = conversationId;
    try {
      const res = await fetch("/api/jarvis", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: msg, conversationId, focusEvaluationId: focus || null }),
      });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        update({ type: "error", error: err.error ?? `Error ${res.status}` });
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const e = JSON.parse(line) as JarvisEvent | { type: "conversation"; conversationId: string } | { type: "error"; error: string };
          if (e.type === "conversation") conv = e.conversationId;
          else update(e);
        }
      }
    } catch (err) {
      update({ type: "error", error: (err as Error).message });
    } finally {
      setBusy(false);
      if (conv && conv !== conversationId) router.replace(`/jarvis?c=${conv}${focus ? `&f=${focus}` : ""}`, { scroll: false });
      else router.refresh();
    }
  }

  return (
    <div className="flex min-h-[60vh] flex-col gap-4">
      <ol className="flex flex-col gap-5" aria-label="Conversación con Jarvis">
        {turns.length === 0 ? (
          <li className="rounded-lg border border-dashed border-line p-4 text-sm text-ink-2">
            Da una orden en lenguaje natural. Jarvis consulta la memoria y el pipeline, delega en paralelo en los agentes y te propone una decisión; tú decides.
            <div className="mt-3 flex flex-wrap gap-2">
              {EXAMPLES.map((x) => <Button key={x} type="button" variant="outline" size="sm" className="h-auto py-1.5 text-left" onClick={() => send(x)} disabled={busy}>{x}</Button>)}
            </div>
          </li>
        ) : null}
        {turns.map((t) => (
          <li key={t.key} className="flex flex-col gap-3">
            <div className="flex items-start gap-2 self-end rounded-lg bg-surface-2 px-3 py-2 text-sm">
              <User aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-2" /><span className="whitespace-pre-line">{t.message}</span>
            </div>
            <div className="flex items-start gap-2">
              <Bot aria-hidden className="mt-1 size-5 shrink-0 text-ink-2" />
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                {t.steps.length || t.agents.length ? <Timeline turn={t} /> : null}
                {(t.missions ?? []).map((m) => (
                  <div key={m.missionId} className="rounded-lg border border-accent p-3" data-testid="chat-mission">
                    <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-medium">Misión del enjambre</span>
                      {m.keywords.map((k) => <Badge key={k} className="font-mono text-[10px]">{k}</Badge>)}
                      <span className="text-ink-2">· {m.markets.join(", ")}</span>
                    </div>
                    <SwarmLive missionId={m.missionId} query={m.query} status="QUEUED" />
                  </div>
                ))}
                {(t.briefs ?? []).map((b) => <BriefCard key={`${b.managerKey}:${b.evaluationId}`} brief={b} />)}
                {t.status === "RUNNING" && t.draft ? <div aria-live="polite" className="text-sm"><RichText text={t.draft} /></div> : null}
                {t.status === "RUNNING" && !t.draft && t.steps.length === 0 ? <p className="flex items-center gap-2 text-sm text-ink-2"><Loader2 aria-hidden className="size-4 animate-spin" />Jarvis está pensando…</p> : null}
                {t.answer ? <div className="rounded-lg border border-line bg-surface p-4 text-sm leading-relaxed" data-testid="jarvis-answer"><RichText text={t.answer} /></div> : null}
                {t.error ? <p role="alert" className="flex items-start gap-2 text-sm text-critical"><XCircle aria-hidden className="mt-0.5 size-4 shrink-0" />{t.error}</p> : null}
                {t.proposals.map((p) => (
                  <div key={p.evaluationId} className="rounded-lg border border-line p-3 text-sm" data-testid="jarvis-proposal">
                    <div className="mb-1 font-medium">Propuesta de Jarvis: {DECISION_TEXT[p.type]} · {p.productName}</div>
                    <p className="mb-2 text-xs text-ink-2">{p.rationale}</p>
                    {pendingEvaluationIds.includes(p.evaluationId) && t.status !== "RUNNING"
                      ? <DecisionForm compact productId={productIdByEvaluation[p.evaluationId] ?? p.productId} evaluationId={p.evaluationId} jarvisRunId={t.runId} rationale={p.rationale} />
                      : decidedByEvaluation[p.evaluationId]
                        ? <p role="status" className="flex items-center gap-1 text-xs text-good-text"><CheckCircle2 aria-hidden className="size-3.5" />Decisión registrada: {DECISION_TEXT[decidedByEvaluation[p.evaluationId]!]}. Guardada en el pipeline y en la memoria de Jarvis.</p>
                        : <p className="text-xs text-ink-2">{t.status === "RUNNING" ? "" : "Fuera de revisión."}</p>}
                  </div>
                ))}
                {t.runId && t.status !== "RUNNING" ? <Link href={`/agentes/${t.runId}`} className="text-xs text-ink-2 hover:underline">Traza auditable de este turno →</Link> : null}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <div ref={endRef} />

      <form
        className="flex flex-col gap-2 border-t border-line pt-3"
        onSubmit={(e) => { e.preventDefault(); void send(message); }}
      >
        <div className="flex flex-col gap-2 md:flex-row md:items-end">
          <Label className="md:w-72">Producto en foco
            <Select name="focus" value={focus} onChange={(e) => setFocus(e.target.value)}>
              <option value="">— Ninguno (Jarvis lo deduce) —</option>
              {focusOptions.map((o) => <option key={o.evaluationId} value={o.evaluationId}>{o.label}</option>)}
            </Select>
          </Label>
          <Label className="flex-1">Orden para Jarvis
            <Textarea name="message" value={message} rows={2} className="min-h-12" placeholder="p. ej. Analiza este producto y prepárame el escandallo"
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(message); } }} />
          </Label>
          <Button type="submit" disabled={busy || !message.trim()}>{busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Send aria-hidden className="size-4" />}Enviar</Button>
        </div>
      </form>
    </div>
  );
}

function Timeline({ turn }: { turn: TurnView }) {
  const top = turn.agents.filter((a) => a.parentRunId === turn.runId);
  const consults = (id: string) => turn.agents.filter((a) => a.parentRunId === id);
  return (
    <div className="flex flex-col gap-2 text-xs">
      <ul className="flex flex-wrap gap-1.5" aria-label="Pasos de Jarvis">
        {turn.steps.map((s, i) => s.kind === "note"
          ? <li key={i} className="w-full text-ink-2">{s.text}</li>
          : (
            <li key={s.id} className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5" title={s.preview}>
              {s.ok === null ? <Loader2 aria-hidden className="size-3 animate-spin" /> : s.ok ? <CheckCircle2 aria-hidden className="size-3" style={{ color: "var(--good)" }} /> : <AlertTriangle aria-hidden className="size-3" style={{ color: "var(--warning)" }} />}
              <span className="font-medium">{TOOL_LABEL[s.name] ?? s.name}</span>
              {s.preview ? <span className="max-w-64 truncate text-ink-2">· {s.preview}</span> : null}
            </li>
          ))}
      </ul>
      {top.length ? (
        <ul className="grid grid-cols-1 gap-2 md:grid-cols-3" aria-label="Agentes trabajando">
          {top.map((a) => (
            <li key={a.runId} className="rounded-lg border border-line p-2.5" data-testid="agent-card">
              <div className="flex items-center justify-between gap-2">
                <Link href={`/agentes/${a.runId}`} className="font-medium hover:underline">{AGENT_LABEL[a.agent] ?? a.agent}</Link>
                {a.status === "RUNNING" ? <Loader2 aria-label="En curso" className="size-3.5 animate-spin" />
                  : a.status === "FAILED" ? <XCircle aria-label="Fallida" className="size-3.5" style={{ color: "var(--critical)" }} />
                  : a.recommendation ? <RecommendationBadge value={a.recommendation as "GO"} /> : null}
              </div>
              <div className="mt-1 text-ink-2">{a.status === "RUNNING" ? `trabajando · ${a.tools} herramienta(s)` : `${a.tools} herramienta(s)`}{consults(a.runId).map((c) => ` · consultó a ${AGENT_LABEL[c.agent]}${c.status === "RUNNING" ? "…" : ""}`).join("")}{!consults(a.runId).length && a.consultations ? ` · ${a.consultations} consulta(s)` : ""}</div>
              {a.summary ? <p className="mt-1 line-clamp-3">{a.summary}</p> : a.error ? <p className="mt-1 line-clamp-3 text-critical">{a.error}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const BRIEF_TEXT = {
  HEAD_PRODUCT_SUPPLY: { GO: "Adelante", NO_GO: "No seguir", REVIEW: "Revisar con condiciones" },
  HEAD_GROWTH: { GO: "Listo para lanzar", NO_GO: "No lanzar", REVIEW: "Lanzar con condiciones" },
} as const;
const MANAGER_TITLE = { HEAD_PRODUCT_SUPPLY: "Head of Product & Supply Chain", HEAD_GROWTH: "Head of Growth & Launch" } as const;
const SUPPLY_TONE = { GO: "border-good text-good-text", NO_GO: "border-critical text-critical", REVIEW: "border-warning" } as const;

/** Level 2 hand-off: what a Manager gives Jarvis (Supply: Sourcing + CFO + Compliance · Growth: Listing + Media Buyer). */
function BriefCard({ brief }: { brief: ProductBrief }) {
  const points: Array<{ id: string; title: string; resolution: string; effect: string }> = brief.conflicts.filter((c) => c.effect !== "NOTED");
  const key = brief.managerKey;
  return (
    <div className="rounded-lg border border-line p-3 text-xs" data-testid={key === "HEAD_GROWTH" ? "growth-brief" : "supply-brief"}>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{MANAGER_TITLE[key]}</span>
        <Badge className={SUPPLY_TONE[brief.recommendation]}>{BRIEF_TEXT[key][brief.recommendation]}</Badge>
      </div>
      <p className="text-ink-2">{brief.headline}</p>
      {points.length ? (
        <ul className="mt-2 flex flex-col gap-1">
          {points.map((c) => <li key={c.id}><span className="font-medium">⚖ {c.title}.</span> <span className="text-ink-2">{c.resolution}</span></li>)}
        </ul>
      ) : null}
    </div>
  );
}
