import { Landmark } from "lucide-react";
import type { DeskReport } from "@evolvix/ops";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";

const eur = (x: number) => x.toLocaleString("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const DESK = {
  OK: { label: "En orden", cls: "border-good text-good-text" },
  ATENCION: { label: "A vigilar", cls: "border-warning" },
  BLOQUEA: { label: "Bloquea", cls: "border-critical text-critical" },
} as const;

/** The launch desk: its departments (import & customs, logistics, quality, brand & legal, tax, sectors) working on the Director's plan. */
export function DeskCard({ desk, currency }: { desk: DeskReport; currency: string }) {
  const t = desk.tariff;
  return (
    <Card data-testid="launch-desk" id="mesa">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Landmark aria-hidden className="size-4" />Mesa de lanzamiento · {desk.departments.length} departamentos
          <Badge className={DESK[desk.status].cls}>{DESK[desk.status].label}</Badge></CardTitle>
        <CardDescription data-testid="launch-desk-headline">{desk.headline} Calculan, comprueban y preparan; los trámites los firma una persona
          (agente de aduanas, transitario, inspector, abogado de marcas, asesor fiscal) y cada agente dice qué tiene que confirmar.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {desk.blockers.length ? (
          <ul className="list-disc space-y-1 pl-5 text-sm text-critical" data-testid="launch-desk-blockers">{desk.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
        ) : null}
        <div className="grid gap-4 lg:grid-cols-2">
          {desk.departments.map((dep) => (
            <div key={dep.key} className="rounded-md border border-line p-3" data-testid={`desk-${dep.key}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <div><div className="font-medium">{dep.name}</div><div className="text-xs text-ink-2">{dep.headName} · {dep.agents.length} agente(s)</div></div>
                <Badge className={DESK[dep.status].cls}>{DESK[dep.status].label}</Badge>
              </div>
              <ul className="flex flex-col gap-2">
                {dep.agents.map((a) => (
                  <li key={a.key} data-testid="desk-agent">
                    <details>
                      <summary className="cursor-pointer text-sm"><span className="font-medium">{a.name}</span>{" "}
                        <Badge className={DESK[a.status].cls}>{DESK[a.status].label}</Badge>
                        <div className="text-xs text-ink-2">{a.summary}</div></summary>
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">{a.findings.map((f) => <li key={f}>{f}</li>)}</ul>
                      {a.confirmWith ? <p className="mt-1 text-xs text-ink-2">Confirma: {a.confirmWith}</p> : null}
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* plans saved before the logistics and quality departments have neither block */}
        {desk.logistics && desk.quality ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <div data-testid="desk-logistics">
              <div className="mb-1 text-sm font-medium">Envío del lote</div>
              <p className="text-xs text-ink-2">{desk.logistics.cbm.toLocaleString("es-ES")} m³ · {desk.logistics.weightKg.toLocaleString("es-ES")} kg · {desk.logistics.chargeable} ·
                flete con seguro {eur(desk.logistics.freightEur)}{desk.logistics.suggestFcl ? " · pide también precio de contenedor completo" : ""}.</p>
            </div>
            <div data-testid="desk-quality">
              <div className="mb-1 text-sm font-medium">Calidad: muestra e inspección</div>
              <p className="text-xs text-ink-2">Inspección de {desk.quality.sample} de {desk.quality.lot} uds: críticos 0, graves ≤ {desk.quality.acceptMajor}, leves ≤ {desk.quality.acceptMinor} (ANSI/ASQ Z1.4, referencia).</p>
              {desk.quality.mustFix.length ? (
                <ul className="mt-1 list-disc pl-5 text-xs">{desk.quality.mustFix.map((m) => (
                  <li key={m.theme}>{m.theme} · {pct(m.share)} de las quejas de la competencia · {m.solvable ? "exigir el arreglo en la muestra" : "sin arreglo de fábrica: no prometerlo"}</li>
                ))}</ul>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-2">
          <div data-testid="desk-tariff">
            <div className="mb-1 text-sm font-medium">Aranceles bajo estrés (lote completo)</div>
            <p className="mb-2 text-xs text-ink-2">Valor en aduana {t.customsValuePerUnit.toLocaleString("es-ES")} {currency}/ud · arancel {pct(t.dutyRate)} + adicional {pct(t.additionalTariffRate)} ·
              {t.cushionPoints === null ? " aguanta cualquier subida razonable" : ` colchón ${Math.round(t.cushionPoints * 100)} pp antes de perder dinero en el caso malo`}.</p>
            <Table>
              <thead><tr><Th>Arancel extra</Th><Th className="text-right">Coste/ud</Th><Th className="text-right">Margen</Th><Th className="text-right">Base</Th><Th className="text-right">Conservador</Th></tr></thead>
              <tbody>{t.stress.map((s) => (
                <tr key={s.extraPoints}><Td>+{Math.round(s.extraPoints * 100)} pp</Td><Td className="text-right">{s.landedPerUnit.toLocaleString("es-ES")} {currency}</Td>
                  <Td className="text-right">{pct(s.netMargin)}</Td><Td className="text-right">{eur(s.baseProfitEur)}</Td>
                  <Td className={`text-right ${s.conservativeProfitEur < 0 ? "text-critical" : ""}`}>{eur(s.conservativeProfitEur)}</Td></tr>
              ))}</tbody>
            </Table>
          </div>
          <div data-testid="desk-tax">
            <div className="mb-1 text-sm font-medium">Beneficio después de impuestos</div>
            <p className="mb-2 text-xs text-ink-2">{desk.tax.label}: {Math.round(desk.tax.rate * 100)} % (lo confirma el asesor fiscal).</p>
            <Table>
              <thead><tr><Th>Escenario</Th><Th className="text-right">Antes</Th><Th className="text-right">Impuesto</Th><Th className="text-right">Después</Th></tr></thead>
              <tbody>{desk.tax.afterTax.map((a) => (
                <tr key={a.key} data-testid={`after-tax-${a.key}`}><Td>{a.label}</Td><Td className="text-right">{eur(a.profitEur)}</Td><Td className="text-right">{eur(a.taxEur)}</Td>
                  <Td className="text-right font-medium">{eur(a.afterTaxEur)}</Td></tr>
              ))}</tbody>
            </Table>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
