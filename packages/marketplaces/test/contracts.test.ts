import { describe, expect, it } from "vitest";
import { settlementSample, SettlementFieldsError } from "../src/index.js";

const statement = (lines: Array<Record<string, unknown>>) => ({ order_id: "o1", currency: "USD", sku_statement_transactions: lines as never });

describe("TikTok Shop settlements: data contract (F10)", () => {
  it("aggregates conforming lines as before", () => {
    const s = settlementSample("p1", [statement([{ product_id: "p1", quantity: 2, revenue_amount: "40.00", referral_fee_amount: "-3.20", transaction_fee_amount: "-0.80" }])]);
    expect(s).toMatchObject({ orders: 1, units: 2, revenue: 40, referral: 3.2, transaction: 0.8 });
  });

  it("renamed Finance fields fail instead of producing a 0 % commission", () => {
    const run = () => settlementSample("p1", [statement([{ product_id: "p1", quantity: 1, gross_revenue: "20.00", platform_commission: "-1.60" }])]);
    expect(run).toThrow(SettlementFieldsError);
    expect(run).toThrow(/1 línea\(s\) del producto sin revenue_amount ni referral_fee_amount/);
  });

  it("other products' lines and empty statements are not a violation", () => {
    expect(settlementSample("p1", [statement([{ product_id: "p2", other: 1 }])])).toMatchObject({ orders: 0, units: 0 });
    expect(settlementSample("p1", [])).toMatchObject({ orders: 0 });
  });
});
