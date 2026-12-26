/** Points earned out of the metric's weight: fill = series-1, track = lighter step of the same ramp. */
export function MetricMeter({ label, points, weight, title, incomplete }: {
  label: string; points: number; weight: number; title: string; incomplete?: boolean;
}) {
  const share = weight > 0 ? Math.min(1, points / weight) : 0;
  return (
    <div className="grid grid-cols-[minmax(0,220px)_1fr_72px] items-center gap-3 py-1.5" title={title}>
      <span className="truncate text-sm">{label}{incomplete ? <span className="ml-1 text-xs text-ink-2">(datos incompletos)</span> : null}</span>
      <div className="h-2 rounded-full bg-series-1-track" role="meter" aria-valuemin={0} aria-valuemax={weight} aria-valuenow={points} aria-label={label}>
        <div className="h-2 rounded-full bg-series-1" style={{ width: `${share * 100}%` }} />
      </div>
      <span className="tabular text-right text-sm">{points.toFixed(2)} / {weight}</span>
    </div>
  );
}
