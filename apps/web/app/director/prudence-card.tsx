import { Dices } from "lucide-react";
import type { PrudenceReport } from "@evolvix/ops";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const eur = (x: number) => `${x < 0 ? "−" : ""}${String(Math.round(Math.abs(x))).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} €`;
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const STATUS = {
  OK: { label: "Cabe en el riesgo aceptado", cls: "border-good text-good-text" },
  ATENCION: { label: "Con avisos", cls: "border-warning" },
  BLOQUEA: { label: "Bloquea", cls: "border-critical text-critical" },
} as const;

/** Probability of success, tail risk and staged investment of the Director's plan (Monte Carlo). */
export function PrudenceCard({ prudence: p }: { prudence: PrudenceReport }) {
  const st = STATUS[p.status];
  const f = p.full;
  const maxBin = Math.max(1, ...f.histogram.map((b) => b.count));
  const atRisk = p.test ?? f;
  return (
    <Card data-testid="director-prudence">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2"><Dices aria-hidden className="size-4" />Prudencia · probabilidad de éxito y dinero en riesgo <Badge className={st.cls}>{st.label}</Badge></CardTitle>
        <CardDescription>
          El plan se recalcula en {f.simulations} futuros posibles. Riesgo aceptado: {p.appetite.label.toLowerCase()} — como mucho {eur(p.appetite.maxLossEur)} de pérdida
          media en el 5 % de futuros peores ({p.appetite.source === "CEO" ? "cifra del CEO" : "20 % del presupuesto de producto; ponla tú arriba"}). {p.policyVersion}.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm font-medium" data-testid="director-prudence-headline">{p.headline}</p>
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-md border border-line p-3"><p className="text-xs text-ink-2">Probabilidad de perder dinero</p><p className="text-lg font-semibold tabular-nums">{pct(f.lossProbability)}</p><p className="text-xs text-ink-2">de {f.simulations} futuros</p></div>
          <div className="rounded-md border border-line p-3"><p className="text-xs text-ink-2">ROI ≥ 30 % tras publicidad</p><p className="text-lg font-semibold tabular-nums">{pct(f.targetProbability)}</p><p className="text-xs text-ink-2">caja de vuelta a tiempo en el {pct(f.paybackProbability)}</p></div>
          <div className="rounded-md border border-line p-3"><p className="text-xs text-ink-2">Dinero en riesgo (5 % peor)</p><p className="text-lg font-semibold tabular-nums">{eur(atRisk.cvarEur)}</p><p className="text-xs text-ink-2">aceptable {eur(p.appetite.maxLossEur)}{p.test ? " · lote de prueba" : ""}</p></div>
          <div className="rounded-md border border-line p-3"><p className="text-xs text-ink-2">Beneficio más probable</p><p className="text-lg font-semibold tabular-nums">{eur(f.p50Eur)}</p><p className="text-xs text-ink-2">90 % de los futuros entre {eur(f.p5Eur)} y {eur(f.p95Eur)}</p></div>
        </div>

        <figure className="flex flex-col gap-2" aria-label="Distribución del beneficio en los futuros simulados">
          <figcaption className="text-xs font-medium">Beneficio del lote completo en {f.simulations} futuros (cada barra, un tramo de beneficio)</figcaption>
          <div className="flex h-28 items-end gap-[2px]" data-testid="director-prudence-histogram">
            {f.histogram.map((b) => {
              const loss = b.toEur <= 0;
              return (
                <div key={b.fromEur} className="group relative flex h-full flex-1 items-end">
                  <div className={`w-full rounded-t-[4px] ${loss ? "bg-critical" : "bg-series-1"}`} style={{ height: `${Math.max(b.count ? 3 : 0, (b.count / maxBin) * 100)}%` }} />
                  <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded border border-line bg-surface px-2 py-1 text-xs shadow-sm group-hover:block">
                    {eur(b.fromEur)} … {eur(b.toEur)}: {b.count} futuros
                  </span>
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-xs text-ink-2 tabular-nums"><span>{eur(f.histogram[0]?.fromEur ?? 0)}</span><span>{eur(f.histogram.at(-1)?.toEur ?? 0)}</span></div>
          <p className="flex gap-4 text-xs text-ink-2"><span className="flex items-center gap-1"><span aria-hidden className="inline-block size-2.5 rounded-sm bg-critical" />Tramos con pérdida</span><span className="flex items-center gap-1"><span aria-hidden className="inline-block size-2.5 rounded-sm bg-series-1" />Tramos con beneficio</span></p>
          <details className="text-xs"><summary className="cursor-pointer text-ink-2">Ver como tabla</summary>
            <table className="mt-1 w-full text-left"><thead className="text-ink-2"><tr><th className="font-medium">Tramo</th><th className="text-right font-medium">Futuros</th></tr></thead>
              <tbody>{f.histogram.map((b) => <tr key={b.fromEur} className="border-t border-line"><td>{eur(b.fromEur)} … {eur(b.toEur)}</td><td className="text-right tabular-nums">{b.count}</td></tr>)}</tbody></table>
          </details>
        </figure>

        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium">Cómo se invierte</p>
          <ol className="flex flex-col gap-2" data-testid="director-prudence-stages">
            {p.stages.map((s) => (
              <li key={s.stage} className="rounded-md border border-line p-3 text-sm">
                <span className="font-medium">Etapa {s.stage} · {s.label}</span> — {s.units} uds, {eur(s.investmentEur)}{s.stage === 1 ? ` · en riesgo ${eur(s.capitalAtRiskEur)}` : ""}
                <p className="text-xs text-ink-2">{s.release}</p>
              </li>
            ))}
          </ol>
          {p.notes.map((n) => <p key={n} className="text-xs text-ink-2">{n}</p>)}
        </div>

        {p.blockers.length || p.warnings.length ? (
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {p.blockers.map((x) => <li key={x} className="text-critical">Bloquea: {x}</li>)}
            {p.warnings.map((x) => <li key={x}>Aviso: {x}</li>)}
          </ul>
        ) : null}

        <p className="text-xs text-ink-2">Lo que más mueve el beneficio: {f.sensitivity.slice(0, 3).map((s) => `${s.label.toLowerCase()} (${s.correlation > 0 ? "+" : "−"}${Math.abs(s.correlation).toFixed(2).replace(".", ",")})`).join(", ")}.</p>
        <details className="text-xs text-ink-2"><summary className="cursor-pointer">Método</summary><ul className="mt-1 list-disc space-y-1 pl-5">{p.method.map((m) => <li key={m}>{m}</li>)}</ul></details>
      </CardContent>
    </Card>
  );
}
