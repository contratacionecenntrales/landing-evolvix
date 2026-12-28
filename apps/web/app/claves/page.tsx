import { Lock, RefreshCw, Wrench } from "lucide-react";
import { createMaintenanceRuntime } from "@evolvix/db";
import { CONNECTIONS, type CrewMember } from "@evolvix/ops";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { runMaintenanceAction } from "./actions";
import { KeysConsole, type ConnCard, type KeyVar } from "./console";

export const dynamic = "force-dynamic";

const when = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" }) : "—");

const CREW: Record<CrewMember["status"], { label: string; dot: string }> = {
  OK: { label: "En guardia", dot: "bg-[var(--good)]" },
  TRABAJANDO: { label: "Trabajando", dot: "bg-[var(--accent)] animate-pulse" },
  AVISO: { label: "Aviso", dot: "bg-[var(--warning)]" },
  FALLO: { label: "Fallo", dot: "bg-[var(--critical)]" },
};

export default async function ClavesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const m = createMaintenanceRuntime();
  // without a worker nobody runs the rounds: the room starts one when the last is older than 5 min (detached)
  if (!process.env.REDIS_URL) void m.due("claves:apertura").catch(() => undefined);
  const o = await m.overview();
  const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);
  const toVar = (c: (typeof o.credentials)[number]): KeyVar => ({
    name: c.name, secret: c.secret, required: c.required, hint: c.hint, source: c.source, preview: c.preview,
    updatedAt: iso(c.updatedAt), updatedBy: c.updatedBy, unreadable: c.unreadable,
  });
  const planOf = new Map(o.plan.connections.map((p) => [p.key, p]));
  const cards: ConnCard[] = [...CONNECTIONS].sort((a, b) => a.priority - b.priority).map((d) => {
    const p = planOf.get(d.key);
    return {
      key: d.key, name: d.name, category: d.category, unlocks: d.unlocks, signup: d.signup ?? null, guide: [...d.guide],
      testable: Boolean(d.probe), manual: Boolean(d.manual), noProbeReason: d.noProbeReason ?? null,
      state: p?.state ?? "SIN_COMPROBAR", detail: p?.detail ?? null, lastCheckAt: iso(p?.lastCheckAt),
      vars: o.credentials.filter((c) => c.connection === d.key).map(toVar),
    };
  });
  const settingGroups = [...new Set(o.credentials.filter((c) => !c.connection).map((c) => c.group))];
  const settings: ConnCard[] = settingGroups.map((g) => ({
    key: null, name: g, category: "Ajuste", unlocks: null, signup: null, guide: [], testable: false, manual: false, noProbeReason: null,
    state: "SIN_PRUEBA", detail: null, lastCheckAt: null, vars: o.credentials.filter((c) => !c.connection && c.group === g).map(toVar),
  }));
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

      <KeysConsole cards={cards} settings={settings} owner />

      <section className="grid gap-4">
        <Card data-testid="maint-crew">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Wrench className="size-4 text-ink-2" />Equipo de mantenimiento · 24/7</CardTitle>
            <CardDescription>Ronda cada {o.policy.tickEveryMinutes} min en el worker{process.env.REDIS_URL ? "" : " (sin worker, al abrir esta sala)"}.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-x-8 divide-line md:grid-cols-2 xl:grid-cols-3">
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

      </section>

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
