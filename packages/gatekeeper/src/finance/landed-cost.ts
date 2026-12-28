import type { FreightQuote, FxRates, MarketEconomicsInput, ProductSpec, Region, SourcingInput, Currency } from "../types.js";
import { convert } from "./fx.js";
import { US_CUSTOMS } from "./fee-schedules/marketplaces.js";
import { dimWeightKg, volumeCbm } from "./units.js";

export const AIR_DIM_DIVISOR = 6000; // cm³/kg (IATA)
export const EXPRESS_DIM_DIVISOR = 5000; // cm³/kg (integrators)
export const SEA_KG_PER_CBM = 1000; // W/M rule

export interface FreightPerUnit {
  /** Freight per unit in the freight quote currency. */
  cost: number;
  chargeableBasis: "CBM" | "KG";
  chargeableQuantity: number;
}

/** Per-unit international freight using the chargeable-weight rule of each mode. */
export function freightPerUnit(product: ProductSpec, q: FreightQuote): FreightPerUnit {
  const d = product.dimensions;
  switch (q.mode) {
    case "SEA_LCL":
    case "SEA_FCL": {
      if (q.ratePerCbm === undefined) throw new Error(`freight: ${q.mode} requires ratePerCbm`);
      const chargeable = Math.max(volumeCbm(d), d.weightKg / SEA_KG_PER_CBM);
      return { cost: chargeable * q.ratePerCbm, chargeableBasis: "CBM", chargeableQuantity: chargeable };
    }
    case "AIR":
    case "EXPRESS": {
      if (q.ratePerKg === undefined) throw new Error(`freight: ${q.mode} requires ratePerKg`);
      const divisor = q.mode === "AIR" ? AIR_DIM_DIVISOR : EXPRESS_DIM_DIVISOR;
      const chargeable = Math.max(d.weightKg, dimWeightKg(d, divisor));
      return { cost: chargeable * q.ratePerKg, chargeableBasis: "KG", chargeableQuantity: chargeable };
    }
  }
}

export interface LandedCost {
  currency: Currency;
  goods: number;
  freight: number;
  insurance: number;
  fixedShipmentCosts: number;
  /** Customs value: FOB (US) or CIF (EU/UK). */
  customsValue: number;
  duty: number;
  additionalTariff: number;
  mpf: number;
  hmf: number;
  prep: number;
  inbound: number;
  /** Total cost to have one sellable unit in the fulfilment centre. */
  total: number;
  /** Import VAT paid at the border (recoverable → cash-flow only, excluded from `total`). */
  importVatRecoverable: number;
  transitDays: number;
}

export function computeLandedCost(
  product: ProductSpec,
  sourcing: SourcingInput,
  market: MarketEconomicsInput,
  region: Region,
  currency: Currency,
  vatRate: number,
  fx: FxRates,
): LandedCost {
  const to = (amount: number, from: Currency) => convert(amount, from, currency, fx);
  const goods = to(sourcing.unitCost, sourcing.currency);
  const prep = to(sourcing.prepCostPerUnit, sourcing.currency);
  const inbound = market.inboundFeePerUnit ?? 0;

  if (sourcing.incoterm === "DDP") {
    // Supplier price already includes freight, insurance, duties and clearance.
    const total = goods + prep + inbound;
    return {
      currency, goods, freight: 0, insurance: 0, fixedShipmentCosts: 0, customsValue: 0,
      duty: 0, additionalTariff: 0, mpf: 0, hmf: 0, prep, inbound, total,
      importVatRecoverable: 0, transitDays: sourcing.ddpTransitDays ?? 0,
    };
  }

  const q = sourcing.freight;
  if (!q) throw new Error(`landed cost: incoterm ${sourcing.incoterm} requires a freight quote`);
  const units = Math.max(1, sourcing.unitsPerShipment);
  const freight = to(freightPerUnit(product, q).cost, q.currency);
  const fixedShipmentCosts = to(q.fixedCostPerShipment, q.currency) / units;
  const insurance = q.insuranceRate * (goods + freight);

  let customsValue: number;
  let mpf = 0;
  let hmf = 0;
  if (region === "US") {
    // US: transaction value excludes international freight & insurance.
    customsValue = goods;
    const entryValueUsd = convert(customsValue * units, currency, "USD", fx);
    const mpfEntryUsd = Math.min(
      US_CUSTOMS.mpfMaxPerEntry,
      Math.max(US_CUSTOMS.mpfMinPerEntry, US_CUSTOMS.mpfRate * entryValueUsd),
    );
    mpf = convert(mpfEntryUsd, "USD", currency, fx) / units;
    if (q.mode === "SEA_LCL" || q.mode === "SEA_FCL") hmf = US_CUSTOMS.hmfRate * customsValue;
  } else {
    // EU/UK: CIF value.
    customsValue = goods + freight + insurance;
  }
  const duty = market.dutyRate * customsValue;
  const additionalTariff = market.additionalTariffRate * customsValue;
  const importVatRecoverable = region === "US" ? 0 : vatRate * (customsValue + duty + additionalTariff);

  const total = goods + freight + insurance + fixedShipmentCosts + duty + additionalTariff + mpf + hmf + prep + inbound;
  return {
    currency, goods, freight, insurance, fixedShipmentCosts, customsValue, duty, additionalTariff,
    mpf, hmf, prep, inbound, total, importVatRecoverable, transitDays: q.transitDays,
  };
}

