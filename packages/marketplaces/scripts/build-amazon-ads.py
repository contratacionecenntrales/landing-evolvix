#!/usr/bin/env python3
"""
F11·E2 · SANDBOX recordings of the Amazon Ads API (profiles, Sponsored Products reporting v3) and of the Sales API
by day for the launched SANDBOX products. API shape, not real data. Deterministic: fixed curves, no randomness.

  python3 packages/marketplaces/scripts/build-amazon-ads.py

Each launch's daily units follow a fixed ramp and add up exactly to the recorded Sales API total
(fixtures/amazon-sales.json), at the same average price, so the TACoS base agrees with the sales reading.
Sponsored Products: the share of sales attributed to ads and the ACOS move linearly from launch to today
(heavier advertising at launch, as usual). A third ASIN of the same account checks that rows are filtered by ASIN.
"""
import json, os
from datetime import date, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, "..", "fixtures")
REC = "2026-12-01T00:00:00Z"
LAST_DAY = date(2026, 12, 6)  # recorded through this day (advertiser's time zone)
TZ_OFFSET = {"America/Los_Angeles": lambda d: "-07:00" if date(d.year, 3, 8) <= d < date(d.year, 11, 1) else "-08:00"}

# asin, first day, total units (= Sales API total), price, ad share start→end, ACOS start→end, CPC
LAUNCHES = [
    ("B0C7K2M4QX", date(2026, 8, 31), 1164, 22.49, (0.45, 0.24), (0.34, 0.19), 0.92),
    ("B0CN7T5VXD", date(2026, 10, 5), 210, 26.99, (0.60, 0.42), (0.48, 0.36), 1.18),
]
OTHER = ("B0OTHERSKU1", date(2026, 9, 10), 0.85)  # another advertised ASIN of the account: must be filtered out


def days(first, last):
    d = first
    while d <= last:
        yield d
        d += timedelta(days=1)


def split(total, weights):
    """Largest-remainder rounding: integers proportional to weights that add up exactly to total."""
    s = sum(weights)
    raw = [total * w / s for w in weights]
    out = [int(r) for r in raw]
    for i in sorted(range(len(raw)), key=lambda i: (-(raw[i] - out[i]), i))[: total - sum(out)]:
        out[i] += 1
    return out


def lerp(a, b, t):
    return a + (b - a) * t


rows_na, sales = [], []
for asin, first, total, price, share, acos, cpc in LAUNCHES:
    ds = list(days(first, LAST_DAY))
    n = len(ds)
    units = split(total, [1 + 1.5 * i / (n - 1) for i in range(n)])  # ramp: the last day sells 2.5× the first
    intervals = []
    for i, (d, u) in enumerate(zip(ds, units)):
        t = i / (n - 1)
        rev = round(u * price, 2)
        off = TZ_OFFSET["America/Los_Angeles"](d)
        off_next = TZ_OFFSET["America/Los_Angeles"](d + timedelta(days=1))
        intervals.append({
            "interval": f"{d.isoformat()}T00:00:00{off}--{(d + timedelta(days=1)).isoformat()}T00:00:00{off_next}",
            "unitCount": u, "orderItemCount": u, "orderCount": u,
            "averageUnitPrice": {"amount": f"{price:.2f}", "currencyCode": "USD"},
            "totalSales": {"amount": f"{rev:.2f}", "currencyCode": "USD"},
        })
        ad_sales = round(rev * lerp(*share, t), 2)
        cost = round(ad_sales * lerp(*acos, t), 2)
        clicks = max(1, round(cost / cpc)) if cost > 0 else 0
        rows_na.append({
            "date": d.isoformat(), "advertisedAsin": asin, "cost": cost, "sales7d": ad_sales,
            "purchases7d": round(u * lerp(*share, t)), "unitsSoldClicks7d": round(u * lerp(*share, t)),
            "clicks": clicks, "impressions": clicks * 210,
        })
    sales.append({
        "recordedAt": REC, "method": "GET", "host": "sellingpartnerapi-na.amazon.com", "path": "/sales/v1/orderMetrics",
        "query": {"marketplaceIds": "ATVPDKIKX0DER", "asin": asin, "granularity": "Day"},
        "status": 200, "latencyMs": 820, "body": {"payload": intervals},
    })

asin, first, cost = OTHER
for d in days(first, LAST_DAY):
    rows_na.append({"date": d.isoformat(), "advertisedAsin": asin, "cost": cost * 10, "sales7d": cost * 25,
                    "purchases7d": 1, "unitsSoldClicks7d": 1, "clicks": 9, "impressions": 1900})
rows_na.sort(key=lambda r: (r["date"], r["advertisedAsin"]))

REGIONS = [
    # region host, LWA host, profiles, report id, rows
    ("advertising-api.amazon.com", "api.amazon.com", [
        {"profileId": 3519852316404811, "countryCode": "US", "currencyCode": "USD", "timezone": "America/Los_Angeles",
         "accountInfo": {"marketplaceStringId": "ATVPDKIKX0DER", "id": "A2SANDBOXSELLER", "type": "seller", "name": "Evolvix Global (SANDBOX)"}},
        {"profileId": 2210468833150921, "countryCode": "CA", "currencyCode": "CAD", "timezone": "America/Los_Angeles",
         "accountInfo": {"marketplaceStringId": "A2EUQ1WTGCTBG2", "id": "A2SANDBOXSELLER", "type": "seller", "name": "Evolvix Global (SANDBOX)"}},
    ], "6f2c9a10-4b7e-4d21-9c3a-0e5d8b1f7a01", rows_na),
    ("advertising-api-eu.amazon.com", "api.amazon.co.uk", [
        {"profileId": 4408816392157730, "countryCode": "DE", "currencyCode": "EUR", "timezone": "Europe/Paris",
         "accountInfo": {"marketplaceStringId": "A1PA6795UKMFR9", "id": "A2SANDBOXSELLER", "type": "seller", "name": "Evolvix Global (SANDBOX)"}},
    ], "6f2c9a10-4b7e-4d21-9c3a-0e5d8b1f7a02", []),
]

recordings = []
for host, lwa, profiles, report_id, rows in REGIONS:
    if lwa != "api.amazon.com":  # NA token comes from amazon.json (same host and path)
        recordings.append({"recordedAt": REC, "method": "POST", "host": lwa, "path": "/auth/o2/token", "status": 200,
                           "body": {"access_token": "Atza|SANDBOX-ADS-ACCESS-TOKEN", "token_type": "bearer", "expires_in": 3600}})
    recordings.append({"recordedAt": REC, "method": "GET", "host": host, "path": "/v2/profiles", "status": 200, "latencyMs": 310, "body": profiles})
    recordings.append({"recordedAt": REC, "method": "POST", "host": host, "path": "/reporting/reports", "bodyIncludes": '"reportTypeId":"spAdvertisedProduct"',
                       "status": 200, "latencyMs": 450, "body": {"reportId": report_id, "status": "PENDING", "name": "evolvix-sp-advertised"}})
    file_path = f"/sandbox/reports/{report_id}.json.gz"
    recordings.append({"recordedAt": REC, "method": "GET", "host": host, "path": f"/reporting/reports/{report_id}", "status": 200, "latencyMs": 280,
                       "body": {"reportId": report_id, "status": "COMPLETED", "url": f"https://offline-report-storage-sandbox.s3.amazonaws.com{file_path}", "fileSize": 18421}})
    recordings.append({"recordedAt": REC, "method": "GET", "host": "offline-report-storage-sandbox.s3.amazonaws.com", "path": file_path,
                       "status": 200, "latencyMs": 900, "body": rows})

with open(os.path.join(FIX, "amazon-ads.json"), "w") as fh:
    json.dump({"description": "F11·E2 SANDBOX: Amazon Ads API (perfiles, informe spAdvertisedProduct diario) — forma de la API, no son datos reales. Generado por scripts/build-amazon-ads.py",
               "recordings": recordings}, fh, indent=1, ensure_ascii=False)
    fh.write("\n")

# Sales API by day goes with the other SP-API recordings
path = os.path.join(FIX, "amazon-sales.json")
doc = json.load(open(path))
doc["recordings"] = [r for r in doc["recordings"] if (r.get("query") or {}).get("granularity") != "Day"] + sales
with open(path, "w") as fh:
    json.dump(doc, fh, indent=2, ensure_ascii=False)
    fh.write("\n")
print(f"{len(recordings)} grabaciones → fixtures/amazon-ads.json · {len(sales)} series diarias → fixtures/amazon-sales.json")
