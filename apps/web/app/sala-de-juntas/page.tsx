import { INTEL_POLICY, ORG, type AgentNode } from "@evolvix/intelligence";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getRepos } from "@/lib/niche";
import { getSwarm } from "@/lib/swarm";
import { Boardroom } from "./boardroom";

export const dynamic = "force-dynamic";

export default async function SalaDeJuntasPage({ searchParams }: { searchParams: Promise<{ mission?: string }> }) {
  const sp = await searchParams;
  try {
    const { repo } = getSwarm();
    const [rows, missions, projects] = await Promise.all([repo.hierarchy(), repo.listMissions(15), getRepos().projects.list()]);
    // The code org chart is the source of truth; the table is its mirror (seeded). Fallback if not seeded yet.
    const org: AgentNode[] = rows.length === ORG.length ? rows.map((r) => ({ ...r, level: r.level as 1 | 2 | 3 } as AgentNode))
      .sort((a, b) => ORG.findIndex((n) => n.key === a.key) - ORG.findIndex((n) => n.key === b.key)) : ORG;
    const missionId = sp.mission ?? missions[0]?.id ?? null;
    const view = missionId ? await repo.missionView(missionId) : null;
    return (
      <Boardroom
        org={org}
        markets={INTEL_POLICY.plan.defaultMarkets}
        missions={missions.map((m) => ({ id: m.id, query: m.query, status: m.status, mode: m.mode, createdAt: m.createdAt.toISOString() }))}
        projects={projects.map((p) => ({ id: p.id, name: p.name }))}
        mission={view ? {
          id: view.mission.id, plan: view.mission.plan, status: view.mission.status, mode: view.mode, runner: view.runner,
          createdAt: view.mission.createdAt, error: view.mission.error, project: view.project, events: view.events,
          reports: view.reports.map((r) => ({ agentKey: r.agentKey, kind: r.kind, itemCount: r.itemCount, findingCount: r.findingCount, inputHash: r.inputHash })),
        } : null}
      />
    );
  } catch (e) {
    return (
      <Card className="mx-auto max-w-3xl">
        <CardHeader>
          <CardTitle>Sala de Juntas sin conexión</CardTitle>
          <CardDescription>No se pudo leer el estado del enjambre en la base de datos.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-ink-2">
          <p className="font-mono text-xs text-critical">{e instanceof Error ? e.message : String(e)}</p>
          <p className="mt-2">Arranca Postgres (<code>docker compose up -d</code>), aplica las migraciones (<code>pnpm db:migrate</code>) y siembra (<code>pnpm db:seed</code>).</p>
        </CardContent>
      </Card>
    );
  }
}
