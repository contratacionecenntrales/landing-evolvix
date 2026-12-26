import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleDashed, ArrowRight, XCircle, Terminal } from "lucide-react";
import type { CheckLevel, StepState } from "@evolvix/ops";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatTile } from "@/components/stat-tile";
import { getGoLive } from "@/lib/golive";

export const dynamic = "force-dynamic";

const LEVEL: Record<CheckLevel, { Icon: typeof CheckCircle2; color: string; label: string }> = {
  OK: { Icon: CheckCircle2, color: "var(--good)", label: "Correcto" },
  WARN: { Icon: AlertTriangle, color: "var(--warning)", label: "Aviso" },
  BLOCK: { Icon: XCircle, color: "var(--critical)", label: "Bloquea" },
};
const STEP: Record<StepState, { Icon: typeof CheckCircle2; color: string; label: string; cls: string }> = {
  DONE: { Icon: CheckCircle2, color: "var(--good)", label: "Hecho", cls: "border-good text-good-text" },
  NEXT: { Icon: ArrowRight, color: "var(--text)", label: "Siguiente", cls: "border-ink" },
  BLOCKED: { Icon: XCircle, color: "var(--critical)", label: "Bloqueado", cls: "border-critical text-critical" },
  PENDING: { Icon: CircleDashed, color: "var(--text-2)", label: "Pendiente", cls: "text-ink-2" },
};

export default async function PuestaEnMarchaPage() {
  const { preflight, steps, done, total, next } = await getGoLive().plan();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold">Puesta en marcha</h1>
        <p className="text-sm text-ink-2">Del servidor vacío al primer nicho real decidido, lanzado y medido. Cada paso se comprueba con lo que hay en el sistema.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile label="Ruta completada" value={`${done}/${total}`} hint={next ? `Siguiente: ${next.title}` : "Todo en marcha"} />
        <StatTile label="Servidor" value={preflight.ok ? "Listo" : `${preflight.blocking} bloqueo(s)`} hint={`${preflight.warnings} aviso(s)`} />
        <StatTile label="Modo" value={preflight.mode} hint={preflight.mode === "LIVE" ? "Datos de tus cuentas" : "Grabaciones de demostración"} />
      </div>

      <Card data-testid="golive-route">
        <CardHeader>
          <CardTitle>Ruta hasta el primer nicho real</CardTitle>
          <CardDescription>Un nicho cuenta como real si su nombre no lleva «demo», «sandbox», «e2e» ni «prueba».</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="flex flex-col divide-y divide-line">
            {steps.map((s, i) => {
              const st = STEP[s.state];
              return (
                <li key={s.key} data-testid="golive-step" data-key={s.key} data-state={s.state} className="flex flex-wrap items-start gap-3 py-3">
                  <st.Icon aria-hidden className="mt-0.5 size-4 shrink-0" style={{ color: st.color }} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{i + 1}. {s.title}</span>
                      <Badge className={st.cls}>{st.label}</Badge>
                    </div>
                    <p className="text-xs text-ink-2">{s.detail}</p>
                  </div>
                  {s.state !== "DONE" && s.action ? (
                    s.action.href
                      ? <Link href={s.action.href} className="text-xs font-medium underline underline-offset-2">{s.action.label}</Link>
                      : <code className="flex items-center gap-1 rounded bg-surface-2 px-2 py-1 text-xs"><Terminal aria-hidden className="size-3" />{s.action.command}</code>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>

      <Card data-testid="preflight">
        <CardHeader>
          <CardTitle>Comprobación del servidor</CardTitle>
          <CardDescription>Lo mismo que <code>pnpm ops:preflight</code>. Solo se leen nombres de variables y longitudes, nunca valores.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col divide-y divide-line">
            {preflight.checks.map((c) => {
              const l = LEVEL[c.level];
              return (
                <li key={c.key} data-testid="preflight-check" data-key={c.key} data-level={c.level} className="flex items-start gap-3 py-2">
                  <l.Icon aria-hidden className="mt-0.5 size-4 shrink-0" style={{ color: l.color }} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{c.label} <span className="text-xs font-normal text-ink-2">· {l.label}</span></div>
                    <p className="text-xs text-ink-2">{c.detail}{c.fix ? <> <span className="text-ink">{c.fix}</span></> : null}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
