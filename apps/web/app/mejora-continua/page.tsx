import Link from "next/link";
import { Bot, Database, Gavel, RefreshCw, Scale } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatTile } from "@/components/stat-tile";
import { auditIfStale, getImprovement } from "@/lib/improvement";
import { auditNowAction, decideImprovementAction } from "./actions";

export const dynamic = "force-dynamic";

const KIND = {
  CODE: { label: "Código", Icon: Bot, hint: "La trabaja el agente de código en una rama aparte; entra en producción solo si la apruebas." },
  DATA: { label: "Datos", Icon: Database, hint: "Falta o se desvía un dato de entrada." },
  POLICY: { label: "Política", Icon: Scale, hint: "Cambio de política versionado (calibración)." },
  DECISION: { label: "Decisión", Icon: Gavel, hint: "Espera una decisión tuya." },
} as const;
const SEVERITY = { HIGH: "border-critical text-critical", MEDIUM: "border-warning", LOW: "text-ink-2" } as const;
const SEVERITY_LABEL = { HIGH: "Alta", MEDIUM: "Media", LOW: "Baja" } as const;
const STATUS = { OPEN: "Abierta", ACCEPTED: "Aceptada", DISMISSED: "Descartada", RESOLVED: "Resuelta sola" } as const;
const when = (d: Date | null | undefined) => (d ? d.toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" }) : "—");

export default async function MejoraContinuaPage() {
  await auditIfStale().catch(() => undefined);
  const ov = await getImprovement().overview();
  const live = ov.findings.filter((f) => f.status !== "RESOLVED");
  const resolved = ov.findings.filter((f) => f.status === "RESOLVED").slice(0, 10);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Mejora continua</h1>
          <p className="max-w-3xl text-sm text-ink-2">
            Un auditor revisa el sistema cada {ov.policy.everyMinutes} minutos, 24/7: agentes y scouts que fallan, datos reales con otro formato,
            previsiones que se desvían de los resultados, alertas que vuelven, trabajos que fallan y datos que siempre faltan.
            Propone; nunca aplica. Lo que es código lo trabaja el agente de código en una rama aparte y solo entra si lo apruebas.
          </p>
        </div>
        <form action={auditNowAction}>
          <Button type="submit" variant="outline" data-testid="audit-now"><RefreshCw aria-hidden className="size-4" />Auditar ahora</Button>
        </form>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <StatTile label="Abiertas" value={String(ov.counts.open)} hint={`${ov.counts.high} de prioridad alta`} />
        <StatTile label="Aceptadas" value={String(ov.counts.accepted)} hint={`${ov.counts.code} de código en curso o pendientes`} />
        <StatTile label="Resueltas solas" value={String(ov.counts.resolved)} hint={`${ov.counts.dismissed} descartadas`} />
        <StatTile label="Última auditoría" value={when(ov.lastRun?.startedAt)} hint={ov.lastRun ? `${ov.lastRun.status === "SUCCEEDED" ? "correcta" : "falló"} · ${ov.lastRun.trigger} · ${ov.policy.version}` : "Aún no se ha auditado"} />
      </div>

      <Card data-testid="improvement-backlog">
        <CardHeader>
          <CardTitle>Lista de mejoras por prioridad</CardTitle>
          <CardDescription>Prioridad = gravedad + magnitud (0-100). Una mejora descartada sigue descartada mientras dure la causa; si la causa desaparece, se resuelve sola.</CardDescription>
        </CardHeader>
        <CardContent>
          {live.length === 0 ? (
            <p data-testid="improvement-empty" className="text-sm text-ink-2">Nada que mejorar ahora mismo: nada se repite ni se desvía por encima de los umbrales.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {live.map((f) => {
                const k = KIND[f.kind as keyof typeof KIND] ?? KIND.DATA;
                return (
                  <li key={f.id} data-testid="improvement" data-key={f.key} data-status={f.status} data-kind={f.kind} className="flex flex-col gap-2 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-8 text-right font-mono text-sm tabular-nums" title="Prioridad">{f.priority}</span>
                      <Badge className={SEVERITY[f.severity as keyof typeof SEVERITY] ?? ""}>{SEVERITY_LABEL[f.severity as keyof typeof SEVERITY_LABEL] ?? f.severity}</Badge>
                      <Badge title={k.hint}><k.Icon aria-hidden className="mr-1 inline size-3" />{k.label}</Badge>
                      <span className="text-sm font-medium">{f.title}</span>
                      {f.status !== "OPEN" ? <Badge className="ml-auto">{STATUS[f.status as keyof typeof STATUS] ?? f.status}</Badge> : null}
                    </div>
                    <div className="pl-10 text-xs text-ink-2">
                      <p>{f.detail}</p>
                      <p className="mt-1 text-ink"><span className="font-medium">Propuesta:</span> {f.recommendation}</p>
                      <p className="mt-1">Responsable: {f.owner} · visto {f.occurrences > 1 ? `${f.occurrences} veces · ` : ""}desde {when(f.firstSeenAt)} · última vez {when(f.lastSeenAt)} · <Link href={f.href} className="underline underline-offset-2">abrir</Link>{f.decisionNote ? ` · nota: «${f.decisionNote}»` : ""}</p>
                    </div>
                    <form className="flex flex-wrap items-center gap-2 pl-10">
                      <input type="hidden" name="findingId" value={f.id} />
                      <input name="note" placeholder="Nota (opcional)" aria-label="Nota" className="h-8 w-56 rounded-md border border-line bg-surface px-2 text-xs" />
                      {f.status !== "ACCEPTED" ? <Button type="submit" size="sm" formAction={decideImprovementAction.bind(null, "ACCEPT")} data-testid="improvement-accept">Aceptar</Button> : null}
                      {f.status !== "DISMISSED" ? <Button type="submit" size="sm" variant="outline" formAction={decideImprovementAction.bind(null, "DISMISS")} data-testid="improvement-dismiss">Descartar</Button> : null}
                      {f.status !== "OPEN" ? <Button type="submit" size="sm" variant="ghost" formAction={decideImprovementAction.bind(null, "REOPEN")}>Reabrir</Button> : null}
                    </form>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Agente de código</CardTitle>
            <CardDescription>Trabaja sobre el repositorio cada 6 horas, en una rama aparte.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm text-ink-2">
            <p>Pasa los tests, el barrido de estrés y este mismo auditor sobre los datos de demostración, elige la mejora de código más valiosa, la implementa con tests y deja la rama lista para que la revises. Nunca fusiona en la rama principal ni toca claves.</p>
            <p>Su protocolo está en <code>docs/mejora-continua.md</code>; desde la terminal: <code>pnpm ops:improve [--json]</code>.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Últimas auditorías</CardTitle>
            <CardDescription>{ov.mode === "LIVE" ? "Las nuevas de prioridad alta se avisan por el webhook." : "SANDBOX: los avisos se quedan en la app."}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-1 text-xs" data-testid="improvement-runs">
              {ov.runs.map((r) => (
                <li key={r.id} className="flex justify-between gap-2">
                  <span>{when(r.startedAt)} · {r.trigger}</span>
                  <span className="text-ink-2">{r.status === "SUCCEEDED" ? `${r.found} pendientes · +${r.created} · ↺${r.reopened} · ✓${r.resolved}` : `falló: ${r.error ?? "—"}`}</span>
                </li>
              ))}
            </ul>
            {resolved.length ? (
              <>
                <p className="mt-4 text-xs font-medium">Resueltas solas recientemente</p>
                <ul className="mt-1 flex flex-col gap-1 text-xs text-ink-2">
                  {resolved.map((f) => <li key={f.id}>✓ {f.title} ({when(f.resolvedAt)})</li>)}
                </ul>
              </>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
