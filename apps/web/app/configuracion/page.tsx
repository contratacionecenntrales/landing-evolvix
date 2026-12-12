import Link from "next/link";
import { Ban, CirclePause, Coins, CirclePlay, Gavel, Inbox, Play, Plane, Settings2, Undo2 } from "lucide-react";
import type { ConnectionState } from "@evolvix/ops";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatTile } from "@/components/stat-tile";
import { createHeartbeatRuntime, createSpendRuntime } from "@evolvix/db";
import { getAutopilot } from "@/lib/autopilot";
import { getConnections } from "@/lib/connections";
import { revertDecisionAction, runCycleAction, saveThemesAction, setAutopilotAction, setDelegatedAction } from "./actions";

export const dynamic = "force-dynamic";

const when = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" }) : "—");
const STATE: Record<ConnectionState, { label: string; cls: string }> = {
  READY: { label: "Configurada", cls: "border-good text-good-text" },
  PARTIAL: { label: "Incompleta", cls: "border-warning" },
  MISSING: { label: "Sin configurar", cls: "text-ink-2" },
  MANUAL: { label: "Subida manual", cls: "" },
};
const WORKER: Record<string, string> = { OK: "En marcha", LATE: "Con retraso", DOWN: "Caído", NEVER: "Sin arrancar", NOT_EXPECTED: "Sin worker" };
const SPEND: Record<string, string> = { OK: "dentro del tope", WARN: "cerca del tope", CAPPED: "tope alcanzado" };
const CYCLE: Record<string, string> = { SUCCEEDED: "correcto", PARTIAL: "con fallos", FAILED: "falló", RUNNING: "en curso" };
const ACTION: Record<string, string> = { MISSION: "Misión del enjambre", REEVALUATE: "Re-evaluación", REVIEW: "Revisión de Jarvis + 6 agentes", WINNERS: "Top 5 y marcas", MINE_REVIEWS: "Reseñas de la competencia (M08)", DECIDE: "CEO delegado" };
const DELEGATED: Record<string, string> = { PRODUCT: "Producto", OPPORTUNITY: "Oportunidad", POLICY: "Política", RESULT: "Resultado" };
const INBOX: Record<string, string> = {
  APPROVE_PRODUCT: "Aprobar producto", ORDER_INVENTORY: "Pedir inventario · publicar", POLICY_CHANGE: "Cambiar la política",
  VALIDATE_OPPORTUNITY: "Validar oportunidad", CONFIRM_RESULT: "Confirmar resultado", PROVIDE_DATA: "Aportar datos", REORDER: "Pagar reposición",
};

export default async function ConfiguracionPage() {
  const [ov, conn, worker, spend] = await Promise.all([getAutopilot().overview(), getConnections().overview(), createHeartbeatRuntime().health(), createSpendRuntime().today()]);
  const paused = ov.setting.paused;
  const delegated = ov.setting.delegated;
  type Result = { kind: string; target: string; status: string; detail: string; error?: string };
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold"><Settings2 aria-hidden className="size-5" />Configuración</h1>
          <p className="max-w-3xl text-sm text-ink-2">
            La empresa en piloto automático: los scouts buscan nichos, los managers consolidan, el Gatekeeper evalúa y Jarvis revisa cada producto
            con los 6 agentes. {delegated
              ? "Has delegado las decisiones: el CEO delegado las toma cada ciclo con reglas fijas y prudentes, deja el motivo y puedes deshacerlas. Solo te espera lo que el sistema no puede hacer: pagar y publicar."
              : "Jarvis propone y tú decides: todo lo que cuesta dinero o no tiene vuelta atrás te espera en la bandeja."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <form action={setAutopilotAction.bind(null, !paused)}>
            <Button type="submit" variant={paused ? "default" : "outline"} data-testid="autopilot-toggle">
              {paused ? <><CirclePlay aria-hidden className="size-4" />Reanudar piloto automático</> : <><CirclePause aria-hidden className="size-4" />Pausar piloto automático</>}
            </Button>
          </form>
          <form action={setDelegatedAction.bind(null, !delegated)}>
            <Button type="submit" variant={delegated ? "outline" : "default"} data-testid="delegation-toggle">
              <Gavel aria-hidden className="size-4" />{delegated ? "Volver a decidir yo" : "Delegar las decisiones"}
            </Button>
          </form>
          <form action={runCycleAction}>
            <Button type="submit" variant="outline" disabled={paused} data-testid="autopilot-run"><Play aria-hidden className="size-4" />Ejecutar un ciclo ahora</Button>
          </form>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-5">
        <div data-testid="worker-health" data-status={worker.status}>
          <StatTile label="Worker (latido)" value={WORKER[worker.status] ?? worker.status} hint={worker.message} />
        </div>
        <StatTile label="Piloto automático" value={paused ? "En pausa" : "En marcha"} hint={ov.setting.changedAt ? `cambiado ${when(ov.setting.changedAt)}` : `${ov.policy.version}`} />
        <StatTile label="Decisiones" value={delegated ? "Delegadas" : "Las tomas tú"} hint={delegated ? `${ov.delegatedDecisions.length} tomadas · ${ov.inbox.length} pendientes` : `${ov.inbox.length} te esperan`} />
        <StatTile label="Último ciclo" value={when(ov.cycles[0]?.startedAt)} hint={ov.cycles[0] ? `${CYCLE[ov.cycles[0].status] ?? ov.cycles[0].status} · ${ov.cycles[0].trigger}` : "Aún no ha corrido"} />
        <StatTile label="Ritmo" value={`cada ${ov.policy.cycleEveryMinutes} min`} hint={ov.worker ? "en el worker" : "sin worker: usa «Ejecutar un ciclo ahora» o pnpm ops:autopilot"} />
      </div>

      <Card data-testid="spend" data-blocked={String(spend.blocked.llm || spend.blocked.scrapers)}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Coins aria-hidden className="size-4" />Gasto de hoy ({spend.date})</CardTitle>
          <CardDescription>
            Topes diarios de la IA (OpenAI) y de los scrapers (solo cuenta LIVE). Al llegar al tope el piloto deja de lanzar misiones o revisiones hasta mañana;
            todo lo demás sigue. Topes: EVOLVIX_DAILY_CAP_LLM_TOKENS, EVOLVIX_DAILY_CAP_SCRAPER_ITEMS y, con precios, EVOLVIX_DAILY_CAP_EUR · {spend.policyVersion}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <StatTile label="IA (tokens)" value={`${Math.round(spend.llm.ratio * 100)} %`} hint={`${spend.llm.used.toLocaleString("es-ES")} de ${spend.llm.cap.toLocaleString("es-ES")} · ${SPEND[spend.llm.state]}`} />
          <StatTile label="Scrapers (resultados)" value={`${Math.round(spend.scrapers.ratio * 100)} %`} hint={`${spend.scrapers.used.toLocaleString("es-ES")} de ${spend.scrapers.cap.toLocaleString("es-ES")} · ${SPEND[spend.scrapers.state]}`} />
          <StatTile label="Euros" value={spend.eur.used === null ? "Sin precios" : `${spend.eur.used.toFixed(2).replace(".", ",")} €`} hint={spend.eur.used === null ? `faltan ${spend.eur.missingPrices.join(", ")}` : spend.eur.cap === null ? "sin tope en euros" : `de ${spend.eur.cap.toFixed(2).replace(".", ",")} € · ${SPEND[spend.eur.state ?? "OK"]}`} />
          <ul className="text-sm text-ink-2 sm:col-span-3" data-testid="spend-lines">{spend.lines.map((l) => <li key={l}>{l}</li>)}</ul>
        </CardContent>
      </Card>

      <Card data-testid="autopilot" data-paused={String(paused)}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Plane aria-hidden className="size-4" />Piloto automático</CardTitle>
          <CardDescription>
            Cada ciclo: una misión del enjambre cada {ov.policy.missionEveryHours} h (temas en rotación), re-evaluación de lo que tiene más de {ov.policy.reevaluateAfterDays} días
            y revisión de Jarvis con los 6 agentes (máx. {ov.policy.maxReviewsPerCycle} por ciclo y {ov.policy.maxReviewsPerDay} al día: en LIVE usan la IA de OpenAI).
            El informe diario sale a partir de las {ov.policy.reportHour}:00 ({ov.mode === "LIVE" ? "webhook y aquí" : "SANDBOX: solo aquí"}).
            La pausa solo detiene estos ciclos: la sincronización, el briefing y el auditor siguen (son de solo lectura).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-2 text-sm">
            <p className="font-medium">Próximo ciclo</p>
            {ov.next.skipped ? <p className="text-ink-2" data-testid="autopilot-skipped">{ov.next.skipped}</p> : null}
            {!ov.next.skipped && ov.next.actions.length === 0 ? <p className="text-ink-2">Nada pendiente: todo está evaluado y revisado.</p> : null}
            <ul className="flex flex-col gap-1 text-xs" data-testid="autopilot-next">
              {ov.next.actions.map((a, i) => (
                <li key={i}>→ <span className="font-medium">{ACTION[a.kind]}</span>: {a.kind === "MISSION" ? a.query : a.kind === "WINNERS" ? `Top 5 de ${a.date}` : a.name} <span className="text-ink-2">— {a.reason}</span></li>
              ))}
              {ov.next.notes.map((n) => <li key={n} className="text-ink-2">· {n}</li>)}
            </ul>
            {ov.report ? (
              <div className="mt-3 rounded-md border border-line p-3 text-xs" data-testid="autopilot-report">
                <p className="mb-1 font-medium">Informe diario · {ov.report.date}</p>
                {ov.report.lines.map((l, i) => <p key={i}>{l}</p>)}
              </div>
            ) : null}
          </div>
          <form action={saveThemesAction} className="flex flex-col gap-2 text-sm">
            <label htmlFor="themes" className="font-medium">Temas de investigación (uno por línea, en rotación)</label>
            <textarea id="themes" name="themes" rows={5} defaultValue={ov.setting.themes.join("\n")} className="rounded-md border border-line bg-surface p-2 text-xs" />
            <p className="text-xs text-ink-2">{ov.mode === "SANDBOX" ? "SANDBOX: solo responden los nichos grabados (mascotas, utensilios de cocina); otro tema falla con su motivo." : "Cada misión gasta créditos de los scrapers configurados."}</p>
            <Button type="submit" size="sm" variant="outline" className="self-start">Guardar temas</Button>
          </form>
        </CardContent>
      </Card>

      <Card data-testid="delegated" data-delegated={String(delegated)}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Gavel aria-hidden className="size-4" />CEO delegado</CardTitle>
          <CardDescription>
            Reglas {ov.delegation.version}: sigue a Jarvis cuando descarta o pide datos; aprueba solo con PASS ≥ {ov.delegation.product.approveMinScore}, si supera todos los filtros del Top 5, y
            como mucho {ov.delegation.product.maxApprovalsPerDay} productos nuevos al día; acepta una calibración solo si en su prueba no pierde ganadores ni deja pasar más
            perdedores; abre nicho a las oportunidades con cribado ≥ {Math.round(ov.delegation.opportunity.minScore * 100)}; confirma resultados con el TACoS de Amazon Ads.
            Nunca paga, ni publica, ni pone claves.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          {!delegated ? <p className="text-ink-2">Desactivado: decides tú en la bandeja.</p> : null}
          {ov.deferred.length ? (
            <div><p className="text-xs font-medium">Aplazado en el último ciclo</p>
              <ul className="ml-4 list-disc text-xs text-ink-2">{ov.deferred.slice(0, 10).map((d, i) => <li key={i}>{d}</li>)}</ul></div>
          ) : null}
          {ov.delegatedDecisions.length === 0 ? <p className="text-ink-2">Aún no ha decidido nada.</p> : (
            <ul className="flex flex-col divide-y divide-line">
              {ov.delegatedDecisions.map((d) => (
                <li key={d.key} data-testid="delegated-decision" data-kind={d.kind} className="flex flex-col gap-1 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge>{DELEGATED[d.kind]}</Badge>
                    <Link href={d.href} className="font-medium underline-offset-2 hover:underline">{d.title}</Link>
                    <span className="text-xs text-ink-2">{when(d.at)}</span>
                    {d.decisionId ? (
                      <form action={revertDecisionAction.bind(null, d.decisionId)} className="ml-auto">
                        <Button type="submit" size="sm" variant="ghost" data-testid="delegated-revert"><Undo2 aria-hidden className="size-3" />Deshacer</Button>
                      </form>
                    ) : null}
                  </div>
                  <p className="text-xs text-ink-2">{d.detail}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card data-testid="ceo-inbox">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Inbox aria-hidden className="size-4" />{delegated ? "Lo que el sistema no puede hacer por ti" : "Bandeja del CEO"}</CardTitle>
          <CardDescription>{delegated
            ? "Pagar al proveedor, publicar el listing y aportar datos que no llegan por API (p. ej. el gasto en anuncios de TikTok). Lo aplazado por los topes se decide en el siguiente ciclo."
            : "Lo que cuesta dinero o no se puede deshacer: aprobar un producto, pedir inventario, publicar un listing, cambiar la política."}</CardDescription>
        </CardHeader>
        <CardContent>
          {ov.inbox.length === 0 ? <p className="text-sm text-ink-2">No hay nada esperándote.</p> : (
            <ul className="flex flex-col divide-y divide-line">
              {ov.inbox.slice(0, 30).map((i) => (
                <li key={i.key} data-testid="inbox-item" data-kind={i.kind} className="flex flex-col gap-1 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge>{INBOX[i.kind] ?? i.kind}</Badge>
                    <span className="font-medium">{i.title}</span>
                    <Link href={i.href} className="ml-auto text-xs underline underline-offset-2">Decidir</Link>
                  </div>
                  <p className="text-xs text-ink-2">{i.detail}</p>
                  <p className="flex items-center gap-1 text-xs text-ink-2"><Ban aria-hidden className="size-3" />{i.why}</p>
                </li>
              ))}
              {ov.inbox.length > 30 ? <li className="py-2 text-xs text-ink-2">… y {ov.inbox.length - 30} más.</li> : null}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card data-testid="automations">
        <CardHeader>
          <CardTitle>Tareas automáticas</CardTitle>
          <CardDescription>Todo lo que corre solo, cuándo, qué hace y qué gasta. Horas en Europe/Madrid salvo el agente de código (UTC).</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-ink-2"><tr><th className="py-1 pr-3">Tarea</th><th className="pr-3">Cuándo</th><th className="pr-3">Qué hace</th><th className="pr-3">Gasta</th><th className="pr-3">Última vez</th></tr></thead>
            <tbody>
              {ov.tasks.map((t) => (
                <tr key={t.key} data-testid="automation" data-key={t.key} className="border-t border-line align-top">
                  <td className="py-2 pr-3 font-medium">{t.name}{t.paused ? <Badge className="ml-2 border-warning">En pausa</Badge> : null}<div className="font-normal text-ink-2">{t.where}</div></td>
                  <td className="pr-3">{t.cadence}{t.cron ? <div className="font-mono text-ink-2">{t.cron}</div> : null}</td>
                  <td className="pr-3 text-ink-2">{t.does}</td>
                  <td className="pr-3 text-ink-2">{t.spends}</td>
                  <td className="pr-3 text-ink-2">{t.last ? `${when(t.last.at)} · ${CYCLE[t.last.status] ?? t.last.status.toLowerCase()}` : t.where === "Claude Code" ? "ver ramas claude/mejora-continua-*" : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card data-testid="settings-connections">
        <CardHeader>
          <CardTitle>Conexiones ({conn.ready}/{conn.total} listas)</CardTitle>
          <CardDescription>Las claves viven solo en el servidor (.env.production): aquí ves los nombres de las variables, nunca sus valores. Pruebas y comprobación de datos en <Link href="/conexiones" className="underline underline-offset-2">Conexiones</Link>.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-ink-2"><tr><th className="py-1 pr-3">#</th><th className="pr-3">Fuente</th><th className="pr-3">Estado</th><th className="pr-3">Desbloquea</th><th className="pr-3">Falta</th></tr></thead>
            <tbody>
              {conn.connections.map((c) => (
                <tr key={c.key} data-testid="settings-connection" data-key={c.key} data-state={c.state} className="border-t border-line align-top">
                  <td className="py-2 pr-3 tabular-nums text-ink-2">{c.def.priority}</td>
                  <td className="pr-3 font-medium">{c.def.name}</td>
                  <td className="pr-3"><Badge className={STATE[c.state].cls}>{STATE[c.state].label}</Badge>{c.live ? <Badge className="ml-1 border-good text-good-text">Datos reales</Badge> : null}</td>
                  <td className="pr-3 text-ink-2">{c.def.unlocks}</td>
                  <td className="pr-3">{c.missing.map((m) => <code key={m} className="mr-1 rounded bg-surface-2 px-1">{m}</code>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Últimos ciclos</CardTitle>
        </CardHeader>
        <CardContent>
          {ov.cycles.length === 0 ? <p className="text-sm text-ink-2">Aún no ha corrido ningún ciclo.</p> : (
            <ul className="flex flex-col gap-2 text-xs" data-testid="autopilot-cycles">
              {ov.cycles.map((c) => (
                <li key={c.id}>
                  <span className="font-medium">{when(c.startedAt)} · {CYCLE[c.status] ?? c.status}</span> <span className="text-ink-2">· {c.trigger} · {c.missions} misión · {c.reevaluations} re-evaluación(es) · {c.reviews} revisión(es) · {c.decisions} decisión(es){c.failed ? ` · ${c.failed} fallo(s)` : ""}{c.error ? ` · ${c.error}` : ""}</span>
                  <ul className="ml-4 text-ink-2">
                    {(c.results as unknown as Result[]).map((r, i) => <li key={i}>{r.status === "SUCCEEDED" ? "✓" : "✗"} {ACTION[r.kind] ?? r.kind}: {r.target} — {r.error ?? r.detail}</li>)}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
