/**
 * El Cerebro, drawn: the core (progress towards the objective) wired to its eight key results. Perception flows in from
 * each key result; every order given this cycle fires out to the key result it serves. Geometry is fixed (no randomness);
 * all motion is SVG/CSS and stops with prefers-reduced-motion.
 */
interface VizKr { key: string; label: string; progress: number; value: string }
interface VizOrder { kr: string; status: string; title: string; department: string }

const W = 920;
const H = 470;
const CX = W / 2;
const CY = H / 2;
const SHORT: Record<string, string> = {
  CANDIDATE: "Producto listo", PROFIT: "Beneficio", DOWNSIDE: "Caso malo", RISK: "Riesgo",
  DATA: "Calidad del dato", QUOTES: "Cotizaciones", BENCH: "Reserva", REVIEWS: "Reseñas",
};

function arc(cx: number, cy: number, r: number, frac: number) {
  const f = Math.max(0, Math.min(0.9999, frac));
  const a0 = -Math.PI / 2;
  const a1 = a0 + f * 2 * Math.PI;
  const large = f > 0.5 ? 1 : 0;
  return `M ${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)} A ${r} ${r} 0 ${large} 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)}`;
}

export function BrainViz({ progress, krs, orders, constraint, paused }: { progress: number; krs: VizKr[]; orders: VizOrder[]; constraint: string | null; paused: boolean }) {
  const n = krs.length;
  const nodes = krs.map((k, i) => {
    const a = -Math.PI / 2 + (i / n) * 2 * Math.PI;
    return { ...k, x: CX + 330 * Math.cos(a), y: CY + 175 * Math.sin(a), i };
  });
  const path = (x: number, y: number, bend: number) => {
    const mx = (CX + x) / 2 + (y - CY) * bend;
    const my = (CY + y) / 2 - (x - CX) * bend;
    return `M ${x} ${y} Q ${mx} ${my} ${CX} ${CY}`;
  };
  const fired = new Map<string, VizOrder[]>();
  for (const o of orders.filter((x) => x.status === "ORDENADA")) fired.set(o.kr, [...(fired.get(o.kr) ?? []), o]);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`El Cerebro: ${progress.toFixed(1)} de 100 hacia el objetivo`} data-testid="brain-viz">
      <defs>
        <radialGradient id="brain-core" cx="50%" cy="45%" r="60%">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.95" />
          <stop offset="70%" stopColor="var(--accent-strong)" stopOpacity="0.95" />
          <stop offset="100%" stopColor="var(--series-3)" stopOpacity="0.9" />
        </radialGradient>
        <radialGradient id="brain-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* the mesh between neighbouring key results */}
      {nodes.map((a, i) => {
        const b = nodes[(i + 1) % n]!;
        const c = nodes[(i + 3) % n]!;
        return (
          <g key={`mesh-${a.key}`} opacity="0.55">
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="2 5" />
            <line x1={a.x} y1={a.y} x2={c.x} y2={c.y} stroke="var(--grid)" strokeWidth="1" />
          </g>
        );
      })}

      {/* synapses: perception in (every key result), orders out (only where the brain commanded) */}
      {nodes.map((k) => {
        const d = path(k.x, k.y, 0.12);
        const hot = fired.get(k.key) ?? [];
        const isC = constraint === k.key;
        return (
          <g key={`syn-${k.key}`}>
            <path id={`syn-${k.key}`} d={d} fill="none" stroke={isC ? "var(--warning)" : hot.length ? "var(--accent)" : "var(--border-strong)"} strokeWidth={hot.length || isC ? 2 : 1.2} strokeOpacity={hot.length || isC ? 0.75 : 0.6} className="draw" style={{ ["--len" as string]: 700, animationDelay: `${k.i * 80}ms` }} />
            {/* perception: a dot travelling from the key result into the core */}
            <circle r="2.6" fill="var(--series-3)" className="motion-safe-only">
              <animateMotion dur={`${3.2 + (k.i % 3) * 0.6}s`} begin={`${k.i * 0.37}s`} repeatCount="indefinite" path={d} />
            </circle>
            {/* command: pulses from the core out to the key result */}
            {!paused && hot.map((o, j) => (
              <circle key={`cmd-${k.key}-${j}`} r="4" fill="var(--accent)" className="motion-safe-only">
                <title>{`${o.department} → ${o.title}`}</title>
                <animateMotion dur="1.6s" begin={`${j * 0.5 + k.i * 0.15}s`} repeatCount="indefinite" keyPoints="1;0" keyTimes="0;1" calcMode="linear" path={d} />
              </circle>
            ))}
          </g>
        );
      })}

      {/* the core */}
      <circle cx={CX} cy={CY} r="118" fill="url(#brain-halo)" />
      <circle cx={CX} cy={CY} r="92" fill="none" stroke="var(--accent)" strokeWidth="2" className="motion-safe-only">
        <animate attributeName="r" values="90;130" dur="3s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.5;0" dur="3s" repeatCount="indefinite" />
      </circle>
      <circle cx={CX} cy={CY} r="84" fill="none" stroke="var(--series-1-track)" strokeWidth="8" />
      <path d={arc(CX, CY, 84, progress / 100)} fill="none" stroke="var(--accent-strong)" strokeWidth="8" strokeLinecap="round" />
      <circle cx={CX} cy={CY} r="66" fill="url(#brain-core)" />
      <text x={CX} y={CY - 14} textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="700" letterSpacing="3">CEREBRO</text>
      <text x={CX} y={CY + 16} textAnchor="middle" fill="#ffffff" fontSize="28" fontWeight="800">{progress.toFixed(1).replace(".", ",")}</text>
      <text x={CX} y={CY + 34} textAnchor="middle" fill="#ffffff" fillOpacity="0.9" fontSize="11">de 100</text>

      {/* key results */}
      {nodes.map((k) => {
        const isC = constraint === k.key;
        const hot = (fired.get(k.key) ?? []).length > 0;
        const below = k.y >= CY;
        return (
          <g key={`kr-${k.key}`} data-testid="brain-kr">
            <title>{`${k.label}: ${k.value} (${Math.round(k.progress * 100)} %)`}</title>
            {isC && (
              <circle cx={k.x} cy={k.y} r="30" fill="none" stroke="var(--warning)" strokeWidth="2" className="motion-safe-only">
                <animate attributeName="r" values="28;44" dur="2.2s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.8;0" dur="2.2s" repeatCount="indefinite" />
              </circle>
            )}
            <circle cx={k.x} cy={k.y} r="27" fill="var(--surface)" stroke={isC ? "var(--warning)" : "var(--border-strong)"} strokeWidth={isC ? 2 : 1} />
            <circle cx={k.x} cy={k.y} r="22" fill="none" stroke="var(--series-1-track)" strokeWidth="5" />
            <path d={arc(k.x, k.y, 22, k.progress)} fill="none" stroke={isC ? "var(--warning)" : k.progress >= 1 ? "var(--good)" : "var(--accent)"} strokeWidth="5" strokeLinecap="round" />
            <text x={k.x} y={k.y + 4} textAnchor="middle" fill="var(--text)" fontSize="11" fontWeight="700">{Math.round(k.progress * 100)}%</text>
            <text x={k.x} y={below ? k.y + 44 : k.y - 36} textAnchor="middle" fill="var(--text)" fontSize="12" fontWeight="600">{SHORT[k.key] ?? k.label}</text>
            {(isC || hot) && (
              <text x={k.x} y={below ? k.y + 59 : k.y - 51} textAnchor="middle" fill={isC ? "var(--text)" : "var(--text-2)"} fontSize="10" fontWeight={isC ? 700 : 500}>
                {isC ? "▲ cuello de botella" : "recibe órdenes"}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
