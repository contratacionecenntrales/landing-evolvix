import Link from "next/link";
import { AGENT_DEFINITIONS, type AgentReport, type DepartmentAgent } from "@evolvix/agents";
import { RecommendationBadge, RunStatusBadge } from "@/components/agent-badges";
import { Table, Td, Th } from "@/components/ui/table";
import { dateTime } from "@/lib/format";

export interface RunRow {
  id: string; agent: string; status: string; task: string; mode: string; startedAt: Date; error: string | null; output: unknown;
  project?: { name: string } | null; product?: { name: string } | null; _count: { children: number };
}

export function AgentRunsTable({ runs, showProduct = false }: { runs: RunRow[]; showProduct?: boolean }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>Agente</Th>{showProduct ? <Th>Producto</Th> : null}<Th>Tarea</Th><Th>Estado</Th><Th>Recomendación</Th><Th>Consultas</Th><Th>Inicio</Th>
        </tr>
      </thead>
      <tbody>
        {runs.map((r) => {
          const report = r.agent === "JARVIS" ? null : (r.output as AgentReport | null);
          return (
            <tr key={r.id}>
              <Td><Link className="font-medium underline-offset-2 hover:underline" href={`/agentes/${r.id}`}>{AGENT_DEFINITIONS[r.agent as DepartmentAgent]?.name ?? (r.agent === "JARVIS" ? "Jarvis" : r.agent)}</Link>
                <div className="text-xs text-ink-2">{r.mode}</div></Td>
              {showProduct ? <Td>{r.product?.name ?? "—"}<div className="text-xs text-ink-2">{r.project?.name ?? ""}</div></Td> : null}
              <Td className="max-w-md"><span className="line-clamp-2">{r.task}</span></Td>
              <Td><RunStatusBadge status={r.status} /></Td>
              <Td>{report?.recommendation ? <RecommendationBadge value={report.recommendation} /> : <span className="text-xs text-ink-2">{r.error ? "—" : ""}</span>}</Td>
              <Td className="tabular-nums">{r._count.children}</Td>
              <Td className="whitespace-nowrap text-xs">{dateTime(r.startedAt)}</Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
