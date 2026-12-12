import Link from "next/link";
import { AGENT_DEFINITIONS, DEPARTMENT_AGENTS } from "@evolvix/agents";
import { AgentRunsTable } from "@/components/agent-runs-table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getRepos } from "@/lib/niche";

export const dynamic = "force-dynamic";

export default async function AgentsPage() {
  const runs = await getRepos().agentRuns.list({ limit: 100 });
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold">Agentes</h1>
        <p className="text-sm text-ink-2">Seis agentes departamentales con herramientas deterministas sobre el Gatekeeper. Para encargar una tarea, abre una evaluación y usa «Enviar a un agente».</p>
      </header>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {DEPARTMENT_AGENTS.map((k) => {
          const a = AGENT_DEFINITIONS[k];
          return (
            <Card key={k}>
              <CardHeader>
                <CardTitle>{a.name}</CardTitle>
                <CardDescription>{a.role}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-xs">
                <div><span className="text-ink-2">Herramientas:</span> {a.tools.join(", ")}</div>
                <div><span className="text-ink-2">Consulta a:</span> {a.consults.length ? a.consults.map((c) => AGENT_DEFINITIONS[c].name).join(", ") : "—"}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Ejecuciones</CardTitle>
          <CardDescription>Las consultas entre agentes aparecen dentro de la ejecución que las pidió.</CardDescription>
        </CardHeader>
        <CardContent>
          {runs.length === 0
            ? <p className="text-sm text-ink-2">Aún no hay ejecuciones. Abre una evaluación desde el <Link className="underline" href="/">panel</Link> y envíala a un agente.</p>
            : <AgentRunsTable runs={runs} showProduct />}
        </CardContent>
      </Card>
    </div>
  );
}
