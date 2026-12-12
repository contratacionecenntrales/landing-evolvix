import { piecewise, weightedMean } from "../math/interpolate.js";
import { finalize, pct, type MetricFn } from "./common.js";

/** 5 · Viral & UGC potential: engagement, 3-second demoability, margin headroom for affiliates. */
export const m05Virality: MetricFn = (ctx) => {
  const p = ctx.policy.virality;
  const social = ctx.input.social;
  // Prefer TikTok US economics if evaluated; otherwise the primary marketplace.
  const ue = ctx.economics.find((e) => e.marketplace === "TIKTOK_US") ?? ctx.primary;
  // Remove modelled affiliate cost, then charge the target commission on 100 % of orders.
  const headroomValue = ue.netRevenue > 0
    ? (ue.netProfit + ue.affiliateCost - p.targetAffiliateRate * ue.netRevenue) / ue.netRevenue
    : 0;
  const headroom = piecewise(headroomValue, p.affiliateHeadroom);
  const engagement = social ? piecewise(social.avgEngagementRate, p.engagement) : undefined;
  const demo = social ? piecewise(social.demoability3s, p.demoability) : undefined;
  return finalize("M05_VIRALITY", "Potencial viral y UGC (TikTok)", ctx, {
    score: weightedMean([
      { value: engagement, weight: p.mix.engagement },
      { value: demo, weight: p.mix.demo },
      { value: headroom, weight: p.mix.headroom },
    ]),
    missing: social ? [] : ["social"],
    components: { engagement, demo, headroom },
    observed: {
      avgEngagementRate: social?.avgEngagementRate ?? null, demoability3s: social?.demoability3s ?? null,
      marginAfterTargetAffiliate: headroomValue, economicsMarketplace: ue.marketplace,
    },
    explanation: (social ? `Engagement ${pct(social.avgEngagementRate)}, demo 3s ${social.demoability3s}/5; ` : "Sin señales sociales; ") +
      `margen tras ${pct(p.targetAffiliateRate, 0)} afiliados = ${pct(headroomValue)}.`,
  });
};
