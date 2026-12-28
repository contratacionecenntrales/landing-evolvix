"use client";

import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/**
 * Cumulative cash of the project per scenario (EUR, day 0 = start of the plan). Categorical slots 1-3 in fixed order
 * (validated palette), 2px lines, zero line as the payback reference, crosshair tooltip, legend + end labels.
 * The page always shows the same numbers in the scenarios table.
 */
export interface CashSeries { key: string; label: string; curve: Array<{ day: number; cumulativeEur: number }> }

const COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];
const eur = (n: number) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);

export function CashCurve({ series, startDate, ariaLabel }: { series: CashSeries[]; startDate: string; ariaLabel: string }) {
  const days = [...new Set(series.flatMap((s) => s.curve.map((p) => p.day)))].sort((a, b) => a - b);
  // carry the last value forward so every line reaches the right edge (cash stays where it ended)
  const last = new Map<string, number>();
  const data = days.map((day) => {
    const row: Record<string, number> = { day };
    for (const s of series) {
      const p = s.curve.find((x) => x.day === day);
      if (p) last.set(s.key, p.cumulativeEur);
      if (last.has(s.key)) row[s.key] = last.get(s.key)!;
    }
    return row;
  });
  const dateOf = (day: number) => {
    const d = new Date(`${startDate}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + day);
    return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
  };
  return (
    <div role="img" aria-label={ariaLabel} className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 92, bottom: 4, left: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
          <XAxis dataKey="day" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(d: number) => dateOf(d)}
            tick={{ fill: "var(--text-2)", fontSize: 11 }} axisLine={{ stroke: "var(--axis)" }} tickLine={false} minTickGap={40} />
          <YAxis tickFormatter={(n: number) => eur(n)} tick={{ fill: "var(--text-2)", fontSize: 11 }} axisLine={false} tickLine={false} width={72} />
          <ReferenceLine y={0} stroke="var(--axis)" strokeWidth={1} label={{ value: "Inversión recuperada", position: "insideTopLeft", fill: "var(--text-2)", fontSize: 10 }} />
          <Tooltip
            cursor={{ stroke: "var(--axis)", strokeWidth: 1 }}
            labelFormatter={(d) => `Día ${d} · ${dateOf(Number(d))}`}
            formatter={(v, name) => [eur(Number(v)), series.find((s) => s.key === name)?.label ?? String(name)]}
            contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12, color: "var(--text)" }}
          />
          <Legend verticalAlign="top" height={24} formatter={(k: string) => <span style={{ color: "var(--text)", fontSize: 12 }}>{series.find((s) => s.key === k)?.label ?? k}</span>} />
          {series.map((s, i) => (
            <Line key={s.key} dataKey={s.key} name={s.key} type="stepAfter" stroke={COLORS[i]} strokeWidth={2} dot={false} isAnimationActive={false}
              activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
