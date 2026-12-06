import type { MetricFn } from "./common.js";
import { m01Demand } from "./m01-demand.js";
import { m02Competition } from "./m02-competition.js";
import { m03UnitEconomics } from "./m03-unit-economics.js";
import { m04Seasonality } from "./m04-seasonality.js";
import { m05Virality } from "./m05-virality.js";
import { m06Logistics } from "./m06-logistics.js";
import { m07Legal } from "./m07-legal.js";
import { m08Differentiation } from "./m08-differentiation.js";
import { m09Acquisition } from "./m09-acquisition.js";
import { m10PriceElasticity } from "./m10-price-elasticity.js";
import { m11CrossMarket } from "./m11-cross-market.js";
import { m12LeadTime } from "./m12-lead-time.js";

/** The 12 Gatekeeper metrics, in canonical order. */
export const METRICS: readonly MetricFn[] = [
  m01Demand, m02Competition, m03UnitEconomics, m04Seasonality, m05Virality, m06Logistics,
  m07Legal, m08Differentiation, m09Acquisition, m10PriceElasticity, m11CrossMarket, m12LeadTime,
];

export type { EvalContext, MetricFn } from "./common.js";
