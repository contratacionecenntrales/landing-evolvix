import { createAccessRuntime } from "@evolvix/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { ROLE_NAME } from "@/lib/roles";

export const dynamic = "force-dynamic";

const OUTCOME = { OK: "Hecha", DENIED: "Denegada", FAILED: "Falló" } as const;
const OUTCOME_CLASS = { OK: "", DENIED: "border-critical text-critical", FAILED: "border-warning" } as const;
const when = (d: Date) => d.toLocaleString("es-ES", { dateStyle: "short", timeStyle: "medium", timeZone: "Europe/Madrid" });
const roleName = (r: string) => (r in ROLE_NAME ? ROLE_NAME[r as keyof typeof ROLE_NAME] : r);

export default async function AuditoriaPage({ searchParams }: { searchParams: Promise<{ actor?: string; action?: string; outcome?: string }> }) {
  const sp = await searchParams;
  const outcome = sp.outcome && sp.outcome in OUTCOME ? sp.outcome : undefined;
  const events = await createAccessRuntime().trail({ actor: sp.actor?.trim() || undefined, action: sp.action?.trim() || undefined, outcome, limit: 200 });
  const denied = events.filter((e) => e.outcome === "DENIED").length;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold">Registro de auditoría</h1>
        <p className="max-w-3xl text-sm text-ink-2">
          Quién hizo qué y cuándo: cada acción que cambia algo (decisiones, evaluaciones, subidas, piloto automático, política, usuarios) y cada entrada
          y salida, también las denegadas. Las contraseñas y los campos secretos aparecen como «[oculto]». No se puede editar ni borrar desde la app.
        </p>
      </div>
      <Card>
        <CardContent className="pt-6">
          <form className="grid gap-3 md:grid-cols-4" method="get">
            <Label>Persona<Input name="actor" defaultValue={sp.actor ?? ""} /></Label>
            <Label>Acción<Input name="action" defaultValue={sp.action ?? ""} placeholder="p. ej. decide, login" /></Label>
            <Label>Resultado<Select name="outcome" defaultValue={outcome ?? ""}><option value="">Todos</option>{Object.entries(OUTCOME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Label>
            <div className="flex items-end"><Button type="submit" variant="outline">Filtrar</Button></div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Últimos {events.length} eventos{denied ? ` · ${denied} denegados` : ""}</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          {events.length === 0 && <p className="text-sm text-ink-2">Sin eventos con estos filtros.</p>}
          <table className="w-full text-sm">
            <tbody>
              {events.map((e) => (
                <tr key={e.id} className="border-b border-line align-top" data-testid="audit-row" data-action={e.action} data-outcome={e.outcome}>
                  <td className="whitespace-nowrap py-2 pr-3 text-xs text-ink-2">{when(e.at)}</td>
                  <td className="py-2 pr-3"><div className="font-medium">{e.actorName}</div><div className="text-xs text-ink-2">{roleName(e.role)}{e.ip ? ` · ${e.ip}` : ""}</div></td>
                  <td className="py-2 pr-3"><code className="text-xs">{e.action}</code>{e.path && <div className="text-xs text-ink-2">{e.path}</div>}</td>
                  <td className="py-2 pr-3"><Badge className={OUTCOME_CLASS[e.outcome as keyof typeof OUTCOME_CLASS] ?? ""}>{OUTCOME[e.outcome as keyof typeof OUTCOME] ?? e.outcome}</Badge></td>
                  <td className="max-w-md break-words py-2 font-mono text-xs text-ink-2">{Object.keys((e.detail as object) ?? {}).length ? JSON.stringify(e.detail) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
