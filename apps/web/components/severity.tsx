import { AlertTriangle, Info, XCircle } from "lucide-react";

const STYLE = {
  CRITICAL: { Icon: XCircle, color: "var(--critical)", label: "Crítica" },
  WARNING: { Icon: AlertTriangle, color: "var(--warning)", label: "Aviso" },
  INFO: { Icon: Info, color: "var(--text-2)", label: "Info" },
} as const;

export function SeverityIcon({ severity, withLabel }: { severity: keyof typeof STYLE; withLabel?: boolean }) {
  const s = STYLE[severity];
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <s.Icon aria-hidden className="size-4 shrink-0" style={{ color: s.color }} />
      {withLabel ? s.label : <span className="sr-only">{s.label}</span>}
    </span>
  );
}
