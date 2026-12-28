import { CHANNEL_LABEL, LEVEL_LABEL, OUTCOME_LABEL, STAGE_LABEL, type InvestmentChannel, type SellerInvestment, type SellerOutcome, type SellerStage } from "@evolvix/ops";

const OUTCOME_DOT: Record<SellerOutcome, string> = { FUNCIONA: "bg-good", NO_FUNCIONA: "bg-critical", ESTABLE: "bg-line-strong", SIN_SEÑAL: "bg-surface-2 border border-line-strong" };
export function OutcomeBadge({ outcome }: { outcome: SellerOutcome }) {
  return (
    <span className="inline-flex h-5 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-1.5 text-[11.5px] font-medium whitespace-nowrap text-ink" data-outcome={outcome}>
      <span aria-hidden className={`size-1.5 rounded-full ${OUTCOME_DOT[outcome]}`} />{OUTCOME_LABEL[outcome]}
    </span>
  );
}
export function StageBadge({ stage }: { stage: SellerStage }) {
  return <span className={`inline-flex h-5 items-center rounded-md px-1.5 text-[11.5px] font-medium whitespace-nowrap ${stage === "NUEVO" ? "bg-accent-soft text-accent-strong" : "bg-surface-2 text-ink-2"}`}>{STAGE_LABEL[stage]}</span>;
}

export const CHANNELS: InvestmentChannel[] = ["PPC_AMAZON", "META", "TIKTOK", "PRECIO", "RESEÑAS"];
export const CHANNEL_SHORT: Record<InvestmentChannel, string> = { PPC_AMAZON: "PPC", META: "Meta", TIKTOK: "TikTok", PRECIO: "Precio", RESEÑAS: "Reseñas" };

/** Investment intensity 0-3 as three segments (one series); «sin dato» when the data does not cover the channel. */
export function Level({ inv, compact }: { inv: SellerInvestment | undefined; compact?: boolean }) {
  const level = inv?.level ?? null;
  const label = inv ? `${CHANNEL_LABEL[inv.channel]}: ${level === null ? "sin dato" : LEVEL_LABEL[level]} — ${inv.evidence}` : "";
  if (level === null) return <span className="text-[11.5px] text-ink-2" title={label}>{compact ? "—" : "sin dato"}</span>;
  return (
    <span className="inline-flex items-center gap-1.5" title={label} aria-label={label}>
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3].map((i) => <span key={i} className={`h-2.5 w-1.5 rounded-[2px] ${i <= level ? "bg-series-1" : "bg-series-1-track"}`} />)}
      </span>
      {compact ? null : <span className="text-[12px] text-ink">{LEVEL_LABEL[level]}</span>}
    </span>
  );
}

export const pct = (x: number | null | undefined, signed = false) => (x === null || x === undefined ? "—" : `${signed && x > 0 ? "+" : ""}${(x * 100).toFixed(1).replace(".", ",")} %`);
export const usd = (x: number | null | undefined) => (x === null || x === undefined ? "—" : `${Math.round(x).toLocaleString("es-ES")} $`);
export const n1 = (x: number | null | undefined) => (x === null || x === undefined ? "—" : x.toFixed(1).replace(".", ","));
