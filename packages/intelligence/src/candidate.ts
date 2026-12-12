import { INTEL_POLICY, type IntelPolicy } from "./policy.js";
import type { FactoryOffer, Opportunity } from "./types.js";

/**
 * Opportunity → prefilled 12-point evaluation form (field names of the niche form). Only what the
 * swarm really knows; freight, duties, returns, BSR history… stay empty for a person to fill, and the
 * Gatekeeper validates everything as usual.
 */
export function evaluationDefaults(o: Opportunity, offer: FactoryOffer | null, policy: IntelPolicy = INTEL_POLICY): Record<string, string> {
  const d: Record<string, string> = { name: o.name };
  const pct = (x: number) => String(Math.round(x * 10000) / 100);
  if (offer?.packageCm) {
    d.lengthCm = String(offer.packageCm.lengthCm);
    d.widthCm = String(offer.packageCm.widthCm);
    d.heightCm = String(offer.packageCm.heightCm);
  }
  if (offer?.packageKg) d.weightKg = String(offer.packageKg);
  for (const a of o.attributes) d[`attr_${a}`] = "on";
  if (o.factory) {
    d.unitCost = o.factory.unitCostUsd.toFixed(2);
    d.moq = String(o.factory.moq);
    d.incoterm = o.factory.incoterm;
    if (o.factory.productionDays !== null) d.manufacturingDays = String(o.factory.productionDays);
    d.unitsPerShipment = String(Math.max(o.factory.moq, 500));
  }
  const us = o.margins.find((m) => m.marketplace === "AMAZON_US");
  if (us) {
    d.sellingPrice = us.price.toFixed(2);
    if (us.assumptions.some((a) => a.startsWith("tarifas SP-API"))) {
      d.referralRate = pct(us.referralFee / us.price);
      if (us.fulfillmentFee !== null) d.fulfillmentFee = us.fulfillmentFee.toFixed(2);
    }
  } else if (o.tiktok && o.tiktok.currency === "USD") {
    d.sellingPrice = o.tiktok.price.toFixed(2);
  }
  if (o.tiktok?.engagementRate != null) d.avgEngagementRate = pct(o.tiktok.engagementRate);
  if (o.tiktok) {
    const visual = policy.demoability.visualHooks.filter((h) => (o.tiktok!.hooks[h] ?? 0) > 0).length;
    d.demoability3s = String(Math.min(5, policy.demoability.base + visual));
  }
  return d;
}
