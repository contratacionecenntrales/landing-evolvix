import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleDashed, ExternalLink, FileWarning, ShieldCheck, XCircle } from "lucide-react";
import { READINESS_KEYS, type ConnectionState, type ConnectionStatus, type ReadinessStatus } from "@evolvix/ops";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getConnections } from "@/lib/connections";
import { dateTime } from "@/lib/format";
import { ProbeAllForm, ProbeForm, ReadinessAllForm, ReadinessForm } from "./forms";

export const dynamic = "force-dynamic";

const STATE: Record<ConnectionState, { label: string; cls: string }> = {
  READY: { label: "Configurada", cls: "border-good text-good-text" },
  PARTIAL: { label: "Incompleta", cls: "border-warning" },
  MISSING: { label: "Sin configurar", cls: "text-ink-2" },
  MANUAL: { label: "Subida manual", cls: "" },
};

type Overview = Awaited<ReturnType<ReturnType<typeof getConnections>["overview"]>>;
type Check = Overview["lastCheck"][string];

function CheckLine({ check }: { check: Check | undefined }) {
  if (!check) return <p className="text-xs text-ink-2">Sin comprobar todavía.</p>;
  const Icon = check.ok === true ? CheckCircle2 : check.ok === false ? XCircle : CircleDashed;
  const color = check.ok === true ? "var(--good)" : check.ok === false ? "var(--critical)" : "var(--text-2)";
  const subs = (check.checks as Array<{ name: string; ok: boolean; detail: string }>) ?? [];
  return (
    <div className="flex flex-col gap-1 text-xs" data-testid="last-check" data-ok={String(check.ok)}>
      <p className="flex items-start gap-1.5"><Icon aria-hidden className="mt-0.5 size-3.5 shrink-0" style={{ color }} />
        <span>{check.detail} <span className="text-ink-2">· {dateTime(check.checkedAt)}{check.latencyMs !== null ? ` · ${check.latencyMs} ms` : ""} · {check.mode}</span></span></p>
      {subs.length > 0 && <ul className="ml-5 list-disc text-ink-2">{subs.map((s) => <li key={s.name}>{s.ok ? "✓" : "✗"} {s.name}: {s.detail}</li>)}</ul>}
    </div>
  );
}

type Readiness = Awaited<ReturnType<ReturnType<typeof getConnections>["readiness"]>>;
type ReadinessRow = Readiness["last"][string];

const READINESS: Record<ReadinessStatus, { label: string; cls: string }> = {
  READY: { label: "Datos como se esperan", cls: "border-good text-good-text" },
  MISMATCH: { label: "Difiere: hay que ajustar", cls: "border-critical text-critical" },
  INCONCLUSIVE: { label: "Sin muestra suficiente", cls: "border-warning" },
  FAILED: { label: "Falló", cls: "border-critical text-critical" },
  NOT_CONFIGURED: { label: "Sin configurar", cls: "text-ink-2" },
  NOT_APPLICABLE: { label: "No aplica", cls: "text-ink-2" },
};

function ReadinessLine({ r }: { r: ReadinessRow | undefined }) {
  if (!r) return <p className="text-xs text-ink-2">Datos sin comprobar todavía: «Comprobar datos» lee una muestra real y la compara con lo que espera el sistema.</p>;
  const s = READINESS[r.status];
  const issues = r.findings.filter((f) => f.ok !== true);
  return (
    <div className="flex flex-col gap-1 rounded-md border border-line p-3 text-xs" data-testid="readiness-result" data-status={r.status} data-production={String(r.production)}>
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">Comprobación de arranque</span><Badge className={s.cls}>{s.label}</Badge>
        {r.production ? <Badge className="border-good text-good-text">Verificada en producción</Badge> : null}
        <span className="text-ink-2">{dateTime(r.checkedAt)} · {r.mode}{r.sample ? ` · ${r.sample}` : ""}{r.calls ? ` · ${r.calls} llamada(s)` : ""}</span>
      </p>
      <p>{r.summary}</p>
      {issues.length > 0 && (
        <ul className="ml-1 flex flex-col gap-1" data-testid="readiness-findings">
          {issues.map((f, i) => (
            <li key={i} className="flex items-start gap-1.5">
              {f.ok === false ? <XCircle aria-hidden className="mt-0.5 size-3.5 shrink-0" style={{ color: "var(--critical)" }} /> : <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" style={{ color: "var(--text-2)" }} />}
              <span><b>{f.aspect}</b>: esperado {f.expected}; llegó {f.observed}.{f.fix ? <span className="text-ink-2"> {f.fix}</span> : null}</span>
            </li>
          ))}
        </ul>
      )}
      {r.findings.some((f) => f.ok === true) && <p className="text-ink-2">✓ {r.findings.filter((f) => f.ok === true).map((f) => f.aspect).join(" · ")}</p>}
      {r.observedFields.length > 0 && (
        <details><summary className="cursor-pointer text-ink-2">Campos recibidos ({r.observedFields.length}, solo nombres)</summary>
          <p className="mt-1 font-mono text-[11px] text-ink-2">{r.observedFields.join(", ")}</p></details>
      )}
    </div>
  );
}

function ConnectionCard({ c, check, h10, mode, readiness }: { c: ConnectionStatus; check: Check | undefined; h10: Overview["helium10"]; mode: "LIVE" | "SANDBOX"; readiness: ReadinessRow | undefined }) {
  const checksData = READINESS_KEYS.includes(c.key);
  const s = STATE[c.state];
  const ready = c.state === "MANUAL" ? h10.real > 0 : c.state === "READY";
  return (
    <Card data-testid="connection" data-key={c.key} data-state={c.state}>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-2 tabular-nums">{c.def.priority}.</span>
            <CardTitle>{c.def.name}</CardTitle>
            <Badge className={s.cls}>{s.label}</Badge>
            {c.live ? <Badge className="border-good text-good-text">Datos reales</Badge> : ready && c.state !== "MANUAL" && mode === "SANDBOX" ? <Badge>Lista · modo demostración</Badge> : null}
          </div>
          <CardDescription>{c.def.category} · {c.def.unlocks}</CardDescription>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {c.def.probe ? <ProbeForm connectionKey={c.key} disabled={c.state !== "READY"} /> : null}
          {checksData ? <ReadinessForm connectionKey={c.key} disabled={c.state === "MANUAL" ? h10.real === 0 : mode === "LIVE" && c.state === "MISSING"} /> : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {c.state === "MANUAL" ? (
          <p className="text-xs">{h10.real > 0 ? `${h10.real} informe(s) reales activos en ${h10.niches} nicho(s).` : "Aún no hay informes de nichos reales (los de demostración no cuentan)."} <Link href="/nichos" className="underline">Subir informes</Link></p>
        ) : c.missing.length > 0 ? (
          <p className="text-xs" data-testid="missing">Falta: {c.missing.map((m) => <code key={m} className="mr-1 rounded bg-surface-2 px-1">{m}</code>)}</p>
        ) : null}
        {c.def.probe ? <CheckLine check={check} /> : <p className="text-xs text-ink-2">{c.def.noProbeReason}</p>}
        {checksData ? <ReadinessLine r={readiness} /> : null}
        <details className="rounded-md border border-line p-3">
          <summary className="cursor-pointer text-xs font-medium">Cómo abrirla, paso a paso</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs">{c.def.guide.map((g) => <li key={g}>{g}</li>)}</ol>
          <a href={c.def.signup} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs underline">{c.def.signup.replace(/^https:\/\//, "")} <ExternalLink aria-hidden className="size-3" /></a>
        </details>
      </CardContent>
    </Card>
  );
}

export default async function ConnectionsPage() {
  const [o, rd] = await Promise.all([getConnections().overview(), getConnections().readiness()]);
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Conexiones</h1>
          <p className="text-sm text-ink-2">Las fuentes de datos reales, por orden de impacto en la búsqueda de productos ganadores.</p>
        </div>
        <div className="flex flex-wrap items-start gap-2"><ProbeAllForm /><ReadinessAllForm /></div>
      </header>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-6 p-5 text-sm">
          <div data-testid="readiness"><div className="text-2xl font-semibold tabular-nums">{o.ready}/{o.total}</div><div className="text-xs text-ink-2">conexiones listas</div></div>
          <div data-testid="production-verified"><div className="text-2xl font-semibold tabular-nums">{rd.verified}/{rd.total}</div><div className="text-xs text-ink-2">datos verificados en producción</div></div>
          <div><div className="text-sm font-semibold">Modo {o.mode === "LIVE" ? "LIVE · datos reales" : "SANDBOX · demostración"}</div>
            <div className="text-xs text-ink-2">{o.mode === "LIVE" ? "Cada fuente configurada trae datos reales; las que no, quedan «sin configurar» (nunca se mezclan con datos de prueba)." : "Puedes configurar y probar las claves ya; los datos reales empiezan al poner EVOLVIX_MODE=LIVE."}</div></div>
          {o.next && <div className="ml-auto max-w-sm text-xs" data-testid="next-step"><span className="font-medium">Siguiente paso:</span> {o.next.def.name} — {o.next.def.unlocks}</div>}
        </CardContent>
      </Card>

      {rd.mismatches.length > 0 && (
        <Card data-testid="readiness-mismatches">
          <CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle aria-hidden className="size-4" style={{ color: "var(--critical)" }} />Datos que difieren de lo esperado</CardTitle>
            <CardDescription>No uses estas fuentes para decidir hasta ajustar el mapeo: el detalle está en su tarjeta.</CardDescription></CardHeader>
          <CardContent className="text-xs">{rd.mismatches.map((k) => o.connections.find((c) => c.key === k)?.def.name ?? k).join(" · ")}</CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><ShieldCheck aria-hidden className="size-4" />Garantías de los datos</CardTitle>
          <CardDescription>Cómo evita el sistema que un dato mal leído convierta un producto malo en uno «ganador».</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-2 text-xs">
          <p>· <b>Contrato de datos por fuente</b>: cada respuesta de un scraper (TikTok Shop, Meta, Alibaba/1688, Temu, AliExpress) se valida campo a campo antes de puntuar. Si el proveedor cambia el nombre del precio, de las ventas o de la comisión, la fuente falla con el campo exacto en vez de producir productos a 0 $ o sin ventas.</p>
          <p>· <b>Liquidaciones de TikTok Shop</b>: si faltan los campos de ingreso o comisión, se mantiene la tabla publicada y queda el error (nunca una comisión del 0 %).</p>
          <p>· <b>Tarifas</b>: una tarifa real de SP-API sustituye a la estimación; nada pisa un dato real.</p>
          <p>· <b>Comprobación de arranque</b>: con las claves puestas, «Comprobar datos» pide una muestra real de solo lectura (un ASIN, una búsqueda, las liquidaciones de 30 días, un día del informe de anuncios) y compara los nombres y formatos de los campos con lo que lee el sistema. Solo cuenta como verificada en producción una fuente LIVE sin diferencias. Se guardan los nombres de los campos, nunca valores ni claves. Con <code>pnpm ops:readiness --record</code> la muestra queda además como captura anonimizada (sin claves, ids de la cuenta ni datos de clientes; volúmenes escalados) para ajustar el mapeo a tu formato real.</p>
          <p>· <b>Las claves</b> van solo en las variables de entorno del servidor: esta sala ve sus nombres, nunca sus valores.</p>
        </CardContent>
      </Card>

      {o.violations.length > 0 && (
        <Card data-testid="violations">
          <CardHeader><CardTitle className="flex items-center gap-2"><FileWarning aria-hidden className="size-4" style={{ color: "var(--critical)" }} />Contratos de datos incumplidos (30 días)</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-2 text-xs">
            {o.violations.map((v) => <p key={v.id}><Link className="underline" href={`/sala-de-juntas?mission=${v.missionId}`}>{v.agentKey}</Link> · {v.finishedAt ? dateTime(v.finishedAt) : ""} — {v.message}</p>)}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-col gap-4">
        {o.connections.map((c) => <ConnectionCard key={c.key} c={c} check={o.lastCheck[c.key]} h10={o.helium10} mode={o.mode} readiness={rd.last[c.key]} />)}
      </div>
    </div>
  );
}
