export function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="panel rounded-2xl px-5 py-4">
      <div className="text-xs text-ink-2">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular tracking-tight">{value}</div>
      {hint ? <div className="mt-1 text-xs text-ink-2">{hint}</div> : null}
    </div>
  );
}
