export function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="panel rounded-[10px] px-4 py-3.5">
      <div className="text-[12px] text-ink-2">{label}</div>
      <div className="mt-1.5 text-[22px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{value}</div>
      {hint ? <div className="mt-1.5 text-[12px] text-ink-2">{hint}</div> : null}
    </div>
  );
}
