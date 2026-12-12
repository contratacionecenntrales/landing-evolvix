#!/usr/bin/env python3
"""
Mejora 7 · SANDBOX recordings of TikTok API for Business (Marketing API v1.3) for the SANDBOX TikTok Shop launch:
advertiser info (currency, time zone) and the integrated BASIC report, campaign × day, in two pages. One campaign carries
the TikTok product id of the containers in its name (attributed); a brand campaign does not (ignored by the gateway).
Rows cover 2026-09-15 → 2027-06-30 so any reading date in that span finds its days; the gateway keeps only the days of
each requested chunk, as the real API returns. Shape of the API, not real data. Deterministic: fixed figures.

  python3 packages/marketplaces/scripts/build-tiktok-ads.py
"""
import datetime as dt, json, os

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, "..", "fixtures")
REC = "2026-12-01T00:00:00Z"
HOST = "business-api.tiktok.com"
ADV = "7300000000000000001"
PRODUCT = "1729587463920817215"
CAMPAIGNS = [
    ("1790000000000000011", f"GMV Max · {PRODUCT} · contenedores plegables", lambda i: 0.80 + 0.05 * (i % 5), 3.1, 90),
    ("1790000000000000012", "Awareness · marca Evolvix (sin producto)", lambda i: 3.50 + 0.10 * (i % 3), 0.0, 0),
]
start, end = dt.date(2026, 9, 15), dt.date(2027, 6, 30)
rows = []
d, i = start, 0
while d <= end:
    for cid, name, spend_of, roas, ctr_base in CAMPAIGNS:
        spend = round(spend_of(i), 2)
        value = round(spend * roas, 2)
        rows.append({
            "dimensions": {"campaign_id": cid, "stat_time_day": f"{d.isoformat()} 00:00:00"},
            "metrics": {"campaign_name": name, "spend": f"{spend:.2f}", "total_onsite_shopping_value": f"{value:.2f}",
                        "onsite_shopping": str(1 if roas and i % 8 == 0 else 0), "clicks": str(3 + i % 4 if roas else 60 + i % 9),
                        "impressions": str(700 + 13 * (i % 11) if roas else 9000 + 37 * (i % 11))},
        })
    d += dt.timedelta(days=1)
    i += 1
half = len(rows) // 2
pages = [rows[:half], rows[half:]]

def report(page_no, list_):
    return {
        "recordedAt": REC, "method": "GET", "host": HOST, "path": "/open_api/v1.3/report/integrated/get/",
        "query": {"advertiser_id": ADV, "report_type": "BASIC", "data_level": "AUCTION_CAMPAIGN", "page": str(page_no)},
        "status": 200, "latencyMs": 480,
        "body": {"code": 0, "message": "OK", "request_id": f"sandbox-report-{page_no}",
                 "data": {"list": list_, "page_info": {"page": page_no, "page_size": 1000, "total_number": len(rows), "total_page": len(pages)}}},
    }

recordings = [{
    "recordedAt": REC, "method": "GET", "host": HOST, "path": "/open_api/v1.3/advertiser/info/", "query": {},
    "status": 200, "latencyMs": 210,
    "body": {"code": 0, "message": "OK", "request_id": "sandbox-advertiser",
             "data": {"list": [{"advertiser_id": ADV, "name": "SANDBOX advertiser", "currency": "USD", "timezone": "America/Los_Angeles"}]}},
}] + [report(n + 1, p) for n, p in enumerate(pages)]

out = {"description": "Mejora 7 SANDBOX: TikTok API for Business (información del anunciante e informe campaña × día) del lanzamiento SANDBOX en TikTok Shop (forma de la API, no son datos reales). Generado por scripts/build-tiktok-ads.py", "recordings": recordings}
with open(os.path.join(FIX, "tiktok-ads.json"), "w") as fh:
    json.dump(out, fh, indent=1, ensure_ascii=False)
    fh.write("\n")
print(f"{len(recordings)} grabaciones ({len(rows)} filas) → fixtures/tiktok-ads.json")
