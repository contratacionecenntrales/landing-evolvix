#!/usr/bin/env python3
"""
F11 · SANDBOX recordings of the Sales API (getOrderMetrics) for the launched SANDBOX products, plus the fee
estimate at each real average price (SP-API shape, not real data). Deterministic: fixed figures, no randomness.

  python3 packages/marketplaces/scripts/build-amazon-sales.py

The fee responses copy the recorded estimate of the same ASIN and marketplace and re-price the referral fee
(15 % of the new price, the category rate of the template); the FBA fee does not depend on the price band here.
"""
import copy, json, os

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, "..", "fixtures")
REC = "2026-12-01T00:00:00Z"

# asin, marketplace id, host, currency, units, orders, average unit price (what buyers paid)
LAUNCHES = [
    ("B0C7K2M4QX", "ATVPDKIKX0DER", "sellingpartnerapi-na.amazon.com", "USD", 1164, 1071, 22.49),
    ("B0CN7T5VXD", "ATVPDKIKX0DER", "sellingpartnerapi-na.amazon.com", "USD", 210, 203, 26.99),
]

def template(asin, mp):
    g = json.load(open(os.path.join(FIX, "amazon-global.json")))
    for r in g["recordings"]:
        if r["path"].endswith(f"{asin}/feesEstimate") and f'"MarketplaceId":"{mp}"' in r.get("bodyIncludes", ""):
            return r
    raise SystemExit(f"no fee template for {asin} {mp}")

recordings = []
for asin, mp, host, cur, units, orders, price in LAUNCHES:
    total = round(units * price, 2)
    recordings.append({
        "recordedAt": REC, "method": "GET", "host": host, "path": "/sales/v1/orderMetrics",
        "query": {"marketplaceIds": mp, "asin": asin, "granularity": "Total"},
        "status": 200, "latencyMs": 640,
        "body": {"payload": [{
            "interval": "SANDBOX", "unitCount": units, "orderItemCount": orders, "orderCount": orders,
            "averageUnitPrice": {"amount": f"{price:.2f}", "currencyCode": cur},
            "totalSales": {"amount": f"{total:.2f}", "currencyCode": cur},
        }]},
    })
    t = copy.deepcopy(template(asin, mp))
    t["recordedAt"] = REC
    t["bodyIncludes"] = f'"MarketplaceId":"{mp}","IsAmazonFulfilled":true,"PriceToEstimateFees":{{"ListingPrice":{{"CurrencyCode":"{cur}","Amount":{price}}}'
    est = t["body"]["payload"]["FeesEstimateResult"]
    est["FeesEstimateIdentifier"]["SellerInputIdentifier"] = f"sales-{asin}"
    ref = round(price * 0.15, 2)
    total_fees = 0.0
    for f in est["FeesEstimate"]["FeeDetailList"]:
        if f["FeeType"] == "ReferralFee":
            f["FeeAmount"]["Amount"] = ref
            f["FinalFee"]["Amount"] = ref
        total_fees += f["FinalFee"]["Amount"]
    est["FeesEstimate"]["TotalFeesEstimate"]["Amount"] = round(total_fees, 2)
    recordings.append(t)

# keep the daily series written by build-amazon-ads.py (F11·E2)
prev = os.path.join(FIX, "amazon-sales.json")
if os.path.exists(prev):
    recordings += [r for r in json.load(open(prev))["recordings"] if (r.get("query") or {}).get("granularity") == "Day"]

out = {"description": "F11 SANDBOX: Sales API getOrderMetrics de los productos lanzados + tarifas al precio medio real (forma de la API, no son datos reales). Generado por scripts/build-amazon-sales.py", "recordings": recordings}
with open(os.path.join(FIX, "amazon-sales.json"), "w") as fh:
    json.dump(out, fh, indent=2, ensure_ascii=False)
    fh.write("\n")
print(f"{len(recordings)} grabaciones → fixtures/amazon-sales.json")
