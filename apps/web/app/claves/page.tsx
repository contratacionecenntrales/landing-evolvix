import Link from "next/link";
import { KeyRound, Lock, RefreshCw, ShieldCheck, Wrench } from "lucide-react";
import { createMaintenanceRuntime } from "@evolvix/db";
import type { CrewMember, MaintenanceState } from "@evolvix/ops";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { removeCredentialAction, runMaintenanceAction, saveCredentialAction } from "./actions";

export const dynamic = "force-dynamic";

const when = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" }) : "—");

const STATE: Record<MaintenanceState, { label: string; tone: string }> = {
  OK: { label: "Funciona", tone: "text-[var(--good-text)] border-[var(--good)]" },
  CAMBIADA: { label: "Comprobando", tone: "text-[var(--accent-strong)] border-[var(--accent)]" },
  FALLA: { label: "Falla", tone: "text-[var(--critical)] border-[var(--critical)]" },
  DIFIERE: { label: "Formato distinto", tone: "text-[var(--warning)] border-[var(--warning)]" },
  SIN_COMPROBAR: { label: "Sin comprobar", tone: "text-ink-2" },
  SIN_CONFIGURAR: { label: "Sin claves", tone: "text-ink-2 opacity-70" },
  MANUAL: { label: "Manual", tone: "text-ink-2" },
  SIN_PRUEBA: { label: "Sin prueba automática", tone: "text-ink-2" },
};
const CREW: Record<CrewMember["status"], { label: string; dot: string }> = {
  OK: { label: "En guardia", dot: "bg-[var(--good)]" },
  TRABAJANDO: { label: "Trabajando", dot: "bg-[var(--accent)] animate-pulse" },
  AVISO: { label: "Aviso", dot: "bg-[var(--warning)]" },
  FALLO: { label: "Fallo", dot: "bg-[var(--critical)]" },
};
const SOURCE = { PANEL: "Panel", SERVIDOR: "Servidor", NINGUNA: "—" } as const;

export default async function ClavesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const m = createMaintenanceRuntime();
  // without a worker nobody runs the rounds: the room starts one when the last is older than 5 min (detached)
  if (!process.env.REDIS_URL) void m.due("claves:apertura").catch(() => undefined);
  const o = await m.overview();
  const groups = [...new Set(o.credentials.map((c) => c.group))];
  const fromPanel = o.credentials.filter((c) => c.source === "PANEL").length;
  const fromServer = o.credentials.filter((c) => c.source === "SERVIDOR").length;
  const unreadable = o.credentials.filter((c) => c.unreadable);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        testId="claves-title"
        title="Claves y mantenimiento"
        summary="Pon y cambia aquí las claves de todas las APIs. Se guardan cifradas, se aplican en la web y el worker en 30 s y los agentes de mantenimiento las comprueban solos, sin pedirte nada."
        actions={<form action={runMaintenanceAction}><Button type="submit" variant="outline" data-testid="maint-run"><RefreshCw />Ronda de mantenimiento ahora</Button></form>}
        meta={<>
          <span className="inline-flex items-center gap-1.5"><Lock className="size-3.5" />Cifrado AES-256-GCM · clave maestra: <b className="font-medium text-ink" data-testid="vault-key">{o.vault.keySource ?? "ninguna"}</b></span>
          <span>Modo {o.facts.mode}</span>
          <span>{fromPanel} desde el panel · {fromServer} del servidor · {o.credentials.length} variables</span>
        </>}
        info={<div className="mt-2 grid max-w-[80ch] gap-1.5 text-ink-2">
          <p>Una clave del panel sustituye a la del servidor con el mismo nombre; si la quitas, vuelve a valer la del servidor. Los valores secretos nunca se vuelven a mostrar: solo quién y cuándo la cambió. El registro de auditoría guarda el nombre de la variable, nunca su valor.</p>
          <p>No se cambian desde aquí la base de datos, Redis, el modo LIVE/SANDBOX, la contraseña de acceso ni las claves de sesión y del panel: un error ahí te dejaría fuera.</p>
          <p>El Agente de Conexiones comprueba (solo lectura) cada fuente en cuanto cambian sus claves, cada {o.policy.probeEveryHours} h y reintenta cada {o.policy.retryFailedMinutes} min las que fallan; el Agente de Arranque pide una muestra real y compara el formato cada {o.policy.readinessEveryHours} h.</p>
        </div>}
      />
      {sp.error && <p className="rounded-md border border-critical p-3 text-sm text-critical" data-testid="claves-error">{sp.error}</p>}
      {sp.ok && <p className="rounded-md border border-line p-3 text-sm" data-testid="claves-ok">{sp.ok}</p>}
      {o.vault.development && (
        <p className="rounded-md border border-[var(--warning)] p-3 text-sm text-[var(--warning)]" data-testid="vault-dev">
          Clave maestra de desarrollo: sirve para probar en local, no para claves reales. En el servidor pon EVOLVIX_VAULT_KEY (el instalador la genera).
        </p>
      )}
      {o.vault.keySource === "EVOLVIX_SESSION_SECRET" && (
        <p className="rounded-md border border-line p-3 text-sm text-ink-2">Las claves se cifran con EVOLVIX_SESSION_SECRET: si lo cambias, tendrás que volver a ponerlas. Mejor una EVOLVIX_VAULT_KEY propia.</p>
      )}
      {unreadable.length > 0 && (
        <p className="rounded-md border border-critical p-3 text-sm text-critical">No se pueden leer {unreadable.map((c) => c.name).join(", ")}: la clave maestra cambió. Vuelve a ponerlas.</p>
      )}

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <Card data-testid="maint-crew">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Wrench className="size-4 text-ink-2" />Equipo de mantenimiento · 24/7</CardTitle>
            <CardDescription>Ronda cada {o.policy.tickEveryMinutes} min en el worker{process.env.REDIS_URL ? "" : " (sin worker, al abrir esta sala)"}.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col divide-y divide-line">
            {o.plan.crew.map((c) => (
              <div key={c.key} className="flex items-start gap-3 py-2.5" data-testid="maint-member" data-status={c.status}>
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${CREW[c.status].dot}`} aria-hidden />
                <div className="min-w-0 grow">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="text-[13.5px] font-medium">{c.name}</span>
                    <span className="text-[12px] text-ink-2">{CREW[c.status].label} · {when(c.lastAt)}</span>
                  </div>
                  <div className="text-[12.5px] text-ink-2">{c.role}</div>
                  <div className="text-[12.5px]">{c.detail}</div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card data-testid="maint-connections">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-4 text-ink-2" />Estado de cada fuente</CardTitle>
            <CardDescription>
              {o.plan.summary.ok} funcionan · {o.plan.summary.failing} con problemas · {o.plan.summary.pending} por comprobar · {o.plan.summary.unconfigured} sin claves
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[12.5px]">
              <thead className="text-left text-ink-2"><tr><th className="py-1.5 font-medium">Fuente</th><th className="font-medium">Estado</th><th className="font-medium">Última</th><th className="font-medium">Próxima</th></tr></thead>
              <tbody className="divide-y divide-line">
                {o.plan.connections.map((c) => (
                  <tr key={c.key} data-testid="maint-connection" data-state={c.state}>
                    <td className="py-2 pr-3 align-top"><div className="font-medium">{c.name}</div><div className="max-w-[44ch] text-ink-2">{c.detail}</div></td>
                    <td className="pr-3 align-top"><Badge className={STATE[c.state].tone}>{STATE[c.state].label}</Badge></td>
                    <td className="pr-3 align-top whitespace-nowrap tabular-nums">{when(c.lastCheckAt)}</td>
                    <td className="align-top whitespace-nowrap tabular-nums">{c.nextAt ? when(c.nextAt) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {o.plan.actions.length > 0 && (
              <p className="mt-3 text-[12.5px] text-ink-2">Próxima ronda: {o.plan.actions.map((a) => `${a.kind === "PROBE" ? "comprobar" : "muestra de formato de"} ${a.name}`).join(" · ")}.</p>
            )}
            {o.plan.notes.map((n) => <p key={n} className="mt-1 text-[12.5px] text-ink-2">{n}</p>)}
          </CardContent>
        </Card>
      </section>

      <Card data-testid="keys-panel">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><KeyRound className="size-4 text-ink-2" />Panel de claves</CardTitle>
          <CardDescription>Cada fuente con sus variables. «Obligatoria» = sin ella la fuente no funciona. La guía para conseguir cada clave está en <Link className="underline" href="/conexiones">Conexiones</Link>.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {groups.map((g) => (
            <section key={g} className="flex flex-col gap-1.5" data-testid="keys-group">
              <h3 className="text-[13px] font-semibold">{g}</h3>
              <div className="flex flex-col divide-y divide-line rounded-md border border-line">
                {o.credentials.filter((c) => c.group === g).map((c) => (
                  <div key={c.name} className="grid items-center gap-x-4 gap-y-1.5 px-3 py-2 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)]" data-testid="key-row" data-name={c.name} data-source={c.source}>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <code className="font-mono text-[12.5px] break-all">{c.name}</code>
                        {c.required && <Badge>Obligatoria</Badge>}
                        <Badge className={c.source === "PANEL" ? "border-[var(--accent)] text-[var(--accent-strong)]" : c.source === "SERVIDOR" ? "" : "text-ink-2 opacity-70"} data-testid="key-source">{SOURCE[c.source]}</Badge>
                        {c.overridesServer && <span className="text-[11.5px] text-ink-2">sustituye a la del servidor</span>}
                      </div>
                      <div className="mt-0.5 text-[12px] text-ink-2">
                        {c.secret ? (c.source === "NINGUNA" ? "Secreta · sin valor" : "Secreta · configurada (no se muestra)") : c.preview ? <>Valor: <code className="font-mono">{c.preview}</code></> : "Sin valor"}
                        {c.updatedAt ? ` · cambiada ${when(c.updatedAt)}${c.updatedBy ? ` por ${c.updatedBy}` : ""}` : ""}
                        {c.hint ? ` · ${c.hint}` : ""}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <form action={saveCredentialAction} className="flex min-w-0 grow items-center gap-2">
                        <input type="hidden" name="name" value={c.name} />
                        <Input name="value" type={c.secret ? "password" : "text"} autoComplete="off" spellCheck={false} required maxLength={4096}
                          placeholder={c.source === "NINGUNA" ? "Pegar valor" : "Nuevo valor"} aria-label={`Valor de ${c.name}`} className="h-8 min-w-0 grow font-mono text-[12.5px]" />
                        <Button type="submit" size="sm">Guardar</Button>
                      </form>
                      {c.source === "PANEL" && (
                        <form action={removeCredentialAction.bind(null, c.name)}><Button type="submit" size="sm" variant="ghost">Quitar</Button></form>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </CardContent>
      </Card>

      <Card data-testid="maint-runs">
        <CardHeader><CardTitle>Últimas rondas de mantenimiento</CardTitle><CardDescription>Qué comprobó cada ronda y con qué resultado (sin valores de claves).</CardDescription></CardHeader>
        <CardContent className="flex flex-col divide-y divide-line text-[12.5px]">
          {o.runs.length === 0 && <p className="text-ink-2">Aún no hay rondas.</p>}
          {o.runs.map((r) => {
            const res = (r.results ?? []) as Array<{ kind: string; name: string; ok: boolean | null; detail: string }>;
            return (
              <div key={r.id} className="py-2">
                <div className="flex flex-wrap gap-x-3"><span className="tabular-nums">{when(r.startedAt)}</span><span className="text-ink-2">{r.trigger}</span><span className="text-ink-2">{r.status}</span><span>{r.probes} comprobación(es) · {r.samples} muestra(s){r.failed ? ` · ${r.failed} fallo(s)` : ""}</span></div>
                {res.map((x, i) => <div key={i} className="text-ink-2"><span className={x.ok === false ? "text-[var(--critical)]" : x.ok ? "text-[var(--good-text)]" : ""}>{x.ok === false ? "✗" : x.ok ? "✓" : "·"}</span> {x.kind === "PROBE" ? "Conexión" : "Formato"} · {x.name}: {x.detail}</div>)}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
