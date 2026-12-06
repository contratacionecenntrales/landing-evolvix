"use client";

import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/**
 * Ranked horizontal bars — one series (slot 1), thin marks with a 4px rounded data-end,
 * hairline grid, per-bar hover tooltip. The page always renders the same data as a table.
 */
export type ValueFormat = "money" | "int" | "score";

export interface RankedDatum {
  label: string;
  value: number;
  /** Extra line for the tooltip (e.g. verdict, ASIN). */
  detail?: string;
}

const fmt = (f: ValueFormat, n: number) =>
  f === "money" ? new Intl.NumberFormat("es-ES", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n)
    : f === "score" ? n.toLocaleString("es-ES", { maximumFractionDigits: 1 })
    : Math.round(n).toLocaleString("es-ES");

const tick = (f: ValueFormat, n: number) =>
  f === "score" ? String(n) : new Intl.NumberFormat("es-ES", { notation: n >= 10_000 ? "compact" : "standard", maximumFractionDigits: 0 }).format(n);

export function RankedBars({
  data, format, domainMax, references = [], ariaLabel,
}: {
  data: RankedDatum[];
  format: ValueFormat;
  domainMax?: number;
  references?: Array<{ x: number; label: string }>;
  ariaLabel: string;
}) {
  const rowHeight = 32;
  const height = Math.max(120, data.length * rowHeight + 40);
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 16, right: 56, bottom: 4, left: 8 }} barCategoryGap={8}>
          <CartesianGrid horizontal={false} stroke="var(--grid)" strokeWidth={1} />
          <XAxis
            type="number" domain={[0, domainMax ?? "auto"]} tickFormatter={(n: number) => tick(format, n)}
            tick={{ fill: "var(--text-2)", fontSize: 11 }} axisLine={{ stroke: "var(--axis)" }} tickLine={false}
          />
          <YAxis
            type="category" dataKey="label" width={200} interval={0} axisLine={false} tickLine={false}
            tick={(props) => {
              const s = String(props.payload?.value ?? "");
              // Single-line label, truncated (full text is in the tooltip and the table).
              return (
                <text x={Number(props.x) - 6} y={Number(props.y)} dy={4} textAnchor="end" fill="var(--text-2)" fontSize={11}>
                  <title>{s}</title>{s.length > 30 ? `${s.slice(0, 29)}…` : s}
                </text>
              );
            }}
          />
          {references.map((r) => (
            <ReferenceLine key={r.label} x={r.x} stroke="var(--axis)" strokeWidth={1}
              label={{ value: r.label, position: "top", fill: "var(--text-2)", fontSize: 10 }} />
          ))}
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as RankedDatum | undefined;
              if (!active || !d) return null;
              return (
                <div className="rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-sm">
                  <div className="font-medium">{d.label}</div>
                  <div className="tabular">{fmt(format, d.value)}</div>
                  {d.detail ? <div className="text-ink-2">{d.detail}</div> : null}
                </div>
              );
            }}
          />
          <Bar dataKey="value" fill="var(--series-1)" barSize={20} radius={[0, 4, 4, 0]} isAnimationActive={false}
            label={{ position: "right", fill: "var(--text-2)", fontSize: 11, formatter: (n: unknown) => fmt(format, Number(n)) }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
