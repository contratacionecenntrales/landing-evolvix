import { INTEL_POLICY, type IntelPolicy } from "./policy.js";
import type { JarvisProposal, JarvisReview, ManagerBrief } from "./types.js";

/**
 * Level 3: Jarvis reads only the Executive Brief and proposes, per opportunity (the CEO decides):
 *  - DISCARD   score < discardBelow, or the Manager discarded it (margin kill);
 *  - VALIDATE  score ≥ validateMin, confidence not LOW and a factory offer to cost it → 12-point validation;
 *  - MORE_DATA anything in between (what is missing is said explicitly).
 */
export function jarvisReview(briefs: ManagerBrief[], now: Date, policy: IntelPolicy = INTEL_POLICY): JarvisReview {
  const proposals: JarvisProposal[] = [];
  for (const b of briefs) {
    const discarded = new Set(b.conflicts.filter((c) => c.effect === "DISCARDED").map((c) => c.opportunityKey));
    const urgent = new Set(b.conflicts.filter((c) => c.effect === "BOOSTED_URGENCY").map((c) => c.opportunityKey));
    for (const o of b.opportunities) {
      const missing: string[] = [];
      if (!o.factory) missing.push("oferta de fábrica (coste y MOQ)");
      if (o.confidence === "LOW") missing.push(`más fuentes (cobertura ${(o.coverage * 100).toFixed(0)} %)`);
      if (o.components.margin === null) missing.push("precio y tarifas en Amazon para el margen");
      let action: JarvisProposal["action"];
      let reason: string;
      if (discarded.has(o.key)) {
        action = "DISCARD";
        reason = b.conflicts.find((c) => c.opportunityKey === o.key && c.effect === "DISCARDED")!.resolution;
      } else if (o.score < policy.jarvis.discardBelow) {
        action = "DISCARD";
        reason = `Puntuación ${(o.score * 100).toFixed(0)}/100 por debajo de ${policy.jarvis.discardBelow * 100}: no compensa el esfuerzo de validación.`;
      } else if (o.score >= policy.jarvis.validateMin && o.confidence !== "LOW" && o.factory) {
        action = "VALIDATE";
        reason = `${(o.score * 100).toFixed(0)}/100 con confianza ${o.confidence}: pasar a la validación de 12 puntos con el coste de fábrica ($${o.factory.unitCostUsd.toFixed(2)}).` +
          (urgent.has(o.key) ? " Urgente: la ventana en Europa se está cerrando." : "");
      } else {
        action = "MORE_DATA";
        reason = missing.length ? `Falta: ${missing.join("; ")}.` : `${(o.score * 100).toFixed(0)}/100: señal intermedia, pedir otra lectura al enjambre en 1-2 semanas.`;
      }
      proposals.push({ opportunityKey: o.key, name: o.name, action, score: o.score, reason });
    }
  }
  const n = (a: JarvisProposal["action"]) => proposals.filter((p) => p.action === a).length;
  return {
    generatedAt: now.toISOString(), policyVersion: policy.version,
    headline: proposals.length ? `Propongo validar ${n("VALIDATE")}, pedir más datos de ${n("MORE_DATA")} y descartar ${n("DISCARD")}. La decisión es tuya.` : "El enjambre no encontró oportunidades que proponer.",
    proposals,
  };
}
