import { ShieldCheck } from "lucide-react";
import type { RigorReport } from "@evolvix/ops";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";

const eur = (x: number) => `${x < 0 ? "−" : ""}${String(Math.round(Math.abs(x))).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} €`;
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const STATUS = {
  OK: { label: "Aprobado", cls: "border-good text-good-text" },
  ATENCION: { label: "Con avisos", cls: "border-warning" },
  BLOQUEA: { label: "Bloquea", cls: "border-critical text-critical" },
} as const;
const LEVEL = { MEDIDO: "Medido", DECLARADO: "Declarado", REFERENCIA: "Referencia", FALTA: "Falta" } as const;

/** The Director's strict risk control: tornado, worst case, combinations, data quality and what to lock down. */
export function RigorCard({ rigor }: { rigor: RigorReport }) {
  const st = STATUS[rigor.status];
  const maxDelta = Math.max(1, ...rigor.drivers.map((d) => Math.abs(d.deltaEur)));
  return (
    <Card data-testid="director-rigor">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ShieldCheck aria-hidden className="size-4" />Control de riesgo · todos los números contra el caso malo <Badge className={st.cls}>{st.label}</Badge></CardTitle>
        <CardDescription>
          Cada número del plan se recalcula en su valor adverso (precio −10 %, coste +15 %, flete +50 %, arancel +10 pp, ventas −30 %, CPC +30 %, conversión −25 %),
          todos a la vez (caso pésimo) y en las {rigor.grid?.combos ?? 128} combinaciones posibles. Bloquea si un solo imprevisto hace perder dinero, si el caso pésimo
          pierde más del 25 % de lo invertido o si menos del 60 % de las combinaciones ganan. {rigor.policyVersion}.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm font-medium" data-testid="director-rigor-headline">{rigor.headline}</p>
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-md border border-line p-3"><p className="text-xs text-ink-2">Caso pésimo (todo en contra)</p><p className="text-lg font-semibold">{eur(rigor.worstCase.profitEur)}</p><p className="text-xs text-ink-2">{rigor.worstCase.paybackDay !== null ? `caja de vuelta el día ${rigor.worstCase.paybackDay}` : "la caja no vuelve en el horizonte"}</p></div>
          <div className="rounded-md border border-line p-3"><p className="text-xs text-ink-2">Base del plan</p><p className="text-lg font-semibold">{eur(rigor.baseProfitEur)}</p><p className="text-xs text-ink-2">conservador {eur(rigor.conservativeProfitEur)}</p></div>
          <div className="rounded-md border border-line p-3"><p className="text-xs text-ink-2">Combinaciones con beneficio</p><p className="text-lg font-semibold">{rigor.grid ? `${rigor.grid.profitable} de ${rigor.grid.combos}` : "—"}</p><p className="text-xs text-ink-2">{rigor.grid ? pct(rigor.grid.share) : "no calculado"}</p></div>
          <div className="rounded-md border border-line p-3"><p className="text-xs text-ink-2">Calidad del dato</p><p className="text-lg font-semibold">{Math.round(rigor.data.score * 100)} %</p><p className="text-xs text-ink-2">objetivo 70 %</p></div>
        </div>
        {rigor.blockers.length || rigor.warnings.length ? (
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {rigor.blockers.map((x) => <li key={x} className="text-critical">Bloquea: {x}</li>)}
            {rigor.warnings.map((x) => <li key={x}>Aviso: {x}</li>)}
          </ul>
        ) : null}
        <div>
          <p className="mb-1 text-sm font-medium">Qué cuesta cada imprevisto en el escenario base</p>
          <Table>
            <thead><tr><Th>Imprevisto</Th><Th className="w-1/3">Impacto</Th><Th>Beneficio base</Th><Th>Nota</Th></tr></thead>
            <tbody>{rigor.drivers.map((d) => (
              <tr key={d.key} data-testid="director-rigor-driver">
                <Td>{d.label}</Td>
                <Td>
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 rounded-sm bg-series-1-track" aria-hidden>
                      <div className="h-2 rounded-sm bg-series-1" style={{ width: `${Math.round((Math.abs(d.deltaEur) / maxDelta) * 100)}%` }} />
                    </div>
                    <span className="w-20 text-right tabular-nums">{d.deltaEur > 0 ? "+" : ""}{eur(d.deltaEur)}</span>
                  </div>
                </Td>
                <Td className={d.breaksBase ? "text-critical" : ""}>{d.baseProfitEur !== null ? eur(d.baseProfitEur) : "—"}</Td>
                <Td className="text-xs text-ink-2">{d.note ?? ""}</Td>
              </tr>
            ))}</tbody>
          </Table>
        </div>
        <div>
          <p className="mb-1 text-sm font-medium">De dónde sale cada dato</p>
          <Table>
            <thead><tr><Th>Dato</Th><Th>Nivel</Th><Th>Fuente</Th><Th>Cómo afinarlo</Th></tr></thead>
            <tbody>{rigor.data.items.map((x) => (
              <tr key={x.key}><Td>{x.label}</Td><Td className="whitespace-nowrap"><Badge className={x.level === "MEDIDO" ? "border-good text-good-text" : x.level === "FALTA" ? "border-critical text-critical" : ""}>{LEVEL[x.level]}</Badge></Td><Td className="text-xs">{x.source}</Td><Td className="text-xs text-ink-2">{x.improve ?? "—"}</Td></tr>
            ))}</tbody>
          </Table>
        </div>
        {rigor.ppcAtMarket ? (
          <p className="text-xs text-ink-2">PPC al CPC de mercado: ACOS {pct(rigor.ppcAtMarket.acos)} hoy, {pct(rigor.ppcAtMarket.stressedAcos)} con CPC +30 % y conversión −25 %; equilibrio {pct(rigor.ppcAtMarket.breakEvenAcos)}.</p>
        ) : null}
        {rigor.advice.length ? (
          <div>
            <p className="text-sm font-medium">Qué asegurar primero</p>
            <ul className="list-disc space-y-1 pl-5 text-sm">{rigor.advice.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
