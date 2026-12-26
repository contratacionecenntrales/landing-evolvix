import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";

/** Status = icon + label + reserved status color (never color alone). */
const RECO = {
  GO: { label: "GO", Icon: CheckCircle2, color: "var(--good)" },
  REVIEW: { label: "REVIEW", Icon: AlertTriangle, color: "var(--warning)" },
  NO_GO: { label: "NO GO", Icon: XCircle, color: "var(--critical)" },
  INFO: { label: "INFO", Icon: Info, color: "var(--text-2)" },
} as const;

export function RecommendationBadge({ value }: { value: keyof typeof RECO }) {
  const { label, Icon, color } = RECO[value];
  return <Badge><Icon aria-hidden className="size-3.5" style={{ color }} />{label}</Badge>;
}

const STATUS = {
  SUCCEEDED: { label: "Completada", Icon: CheckCircle2, color: "var(--good)" },
  FAILED: { label: "Fallida", Icon: XCircle, color: "var(--critical)" },
  RUNNING: { label: "En curso", Icon: Loader2, color: "var(--text-2)" },
  QUEUED: { label: "En cola", Icon: Loader2, color: "var(--text-2)" },
  CANCELLED: { label: "Cancelada", Icon: XCircle, color: "var(--text-2)" },
} as const;

export function RunStatusBadge({ status }: { status: string }) {
  const s = STATUS[status as keyof typeof STATUS] ?? STATUS.QUEUED;
  return <Badge><s.Icon aria-hidden className="size-3.5" style={{ color: s.color }} />{s.label}</Badge>;
}

const SEV = {
  CRITICAL: { label: "Crítico", Icon: XCircle, color: "var(--critical)" },
  WARN: { label: "Alerta", Icon: AlertTriangle, color: "var(--warning)" },
  INFO: { label: "Info", Icon: Info, color: "var(--text-2)" },
} as const;

export function SeverityIcon({ severity }: { severity: keyof typeof SEV }) {
  const { label, Icon, color } = SEV[severity];
  return <Icon aria-label={label} className="mt-0.5 size-4 shrink-0" style={{ color }} />;
}
