import Link from "next/link";
import { RankedBars } from "@/components/charts/ranked-bars";
import { StatTile } from "@/components/stat-tile";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { VerdictBadge } from "@/components/verdict-badge";
import { dateTime, MARKETPLACE_LABEL } from "@/lib/format";
import { getRepos } from "@/lib/niche";
import { activePolicy } from "@/lib/learning";
import { getLive } from "@/lib/live";
import { LiveBoard } from "@/components/live-board";
import { sessionUser } from "@/lib/guard";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { evaluations, projects } = getRepos();
  const [all, niches, policy, live, who] = await Promise.all([evaluations.list(200), projects.list(), activePolicy(), getLive().snapshot(), sessionUser()]);
  // personal greeting by the Madrid hour of the snapshot (server-rendered with an explicit zone: same text on both sides)
  const hour = Number(new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", hour12: false }).format(new Date(live.now)));
  const first = who?.name && !who.name.startsWith("Acceso abierto") ? who.name.split(/\s+/)[0] : "CEO";
  const greeting = `${hour < 6 ? "Buenas noches" : hour < 14 ? "Buenos días" : hour < 21 ? "Buenas tardes" : "Buenas noches"}, ${first}`;

  // Latest evaluation per product.
  const latest = [...new Map(all.map((e) => [e.product.id, e])).values()];
  const count = (v: string) => latest.filter((e) => e.verdict === v).length;
  const { passMinScore, reviewMinScore } = policy.verdict;
  const ranked = [...latest].sort((a, b) => Number(b.totalScore) - Number(a.totalScore));
  // one bar per product name (test runs leave many products with the same name): the best of each, top 12
  const top = [...new Map(ranked.map((e) => [e.product.name, e])).values()].sort((a, b) => Number(b.totalScore) - Number(a.totalScore)).slice(0, 12);
  const recent = [...latest].sort((a, b) => +new Date(b.evaluatedAt) - +new Date(a.evaluatedAt)).slice(0, 10);

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-6">
      <LiveBoard initial={live} greeting={greeting} />

      <header className="mt-4">
        <h2 className="text-lg font-semibold">Panel de evaluación de productos</h2>
        <p className="text-sm text-ink-2">12-Point Gatekeeper · política <Link href="/aprendizaje" className="underline">{policy.version}</Link></p>
      </header>

      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatTile label="Productos evaluados" value={String(latest.length)} hint={`${niches.length} nichos en investigación`} />
        <StatTile label="PASS" value={String(count("PASS"))} hint={`≥ ${passMinScore} puntos, sin alertas`} />
        <StatTile label="REVIEW" value={String(count("REVIEW"))} hint="Requieren decisión" />
        <StatTile label="REJECT" value={String(count("REJECT"))} hint="Knockout o < 55 puntos" />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Puntuación Gatekeeper por producto</CardTitle>
          <CardDescription>Los 12 mejores (uno por nombre de producto) de {latest.length}, sobre 100. Líneas de referencia: revisión ({reviewMinScore}) y aprobación ({passMinScore}).</CardDescription>
        </CardHeader>
        <CardContent>
          {ranked.length === 0 ? (
            <p className="text-sm text-ink-2">Aún no hay evaluaciones. Crea un nicho y sube las exportaciones de Helium 10.</p>
          ) : (
            <RankedBars
              ariaLabel="Puntuación Gatekeeper por producto"
              format="score" domainMax={100}
              references={[{ x: reviewMinScore, label: `Revisión ${reviewMinScore}` }, { x: passMinScore, label: `PASS ${passMinScore}` }]}
              data={top.map((e) => ({ label: e.product.name, value: Number(e.totalScore), detail: `Veredicto: ${e.verdict}` }))}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Últimas evaluaciones</CardTitle><CardDescription>Las 10 más recientes de {latest.length} productos evaluados · el resto en <Link className="underline" href="/nichos">Nichos</Link> y <Link className="underline" href="/productos">Productos</Link>.</CardDescription></CardHeader>
        <CardContent>
          <Table>
            <thead>
              <tr><Th>Producto</Th><Th>Marketplace</Th><Th className="text-right">Puntuación</Th><Th>Veredicto</Th><Th>Evaluado</Th></tr>
            </thead>
            <tbody>
              {recent.map((e) => (
                <tr key={e.id} className="hover:bg-surface-2">
                  <Td><Link className="font-medium underline-offset-2 hover:underline" href={`/evaluaciones/${e.id}`}>{e.product.name}</Link>
                    <div className="text-xs text-ink-2">{e.product.category}</div></Td>
                  <Td>{MARKETPLACE_LABEL[e.product.primaryMarketplace]}</Td>
                  <Td className="tabular text-right">{Number(e.totalScore).toFixed(2)}</Td>
                  <Td><VerdictBadge verdict={e.verdict} /></Td>
                  <Td className="text-ink-2">{dateTime(e.evaluatedAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
