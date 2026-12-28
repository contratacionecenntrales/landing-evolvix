import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";

/** Status = icon + label + reserved status color (never color alone). */
const MAP = {
  PASS: { label: "PASS", Icon: CheckCircle2, color: "var(--good)" },
  REVIEW: { label: "REVIEW", Icon: AlertTriangle, color: "var(--warning)" },
  REJECT: { label: "REJECT", Icon: XCircle, color: "var(--critical)" },
} as const;

export function VerdictBadge({ verdict }: { verdict: keyof typeof MAP }) {
  const { label, Icon, color } = MAP[verdict];
  return (
    <Badge>
      <Icon aria-hidden className="size-3.5" style={{ color }} />
      {label}
    </Badge>
  );
}
