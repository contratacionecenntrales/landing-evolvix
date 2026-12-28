#!/usr/bin/env python3
"""Mejora 5 · A second SANDBOX Xray of the silicone containers niche, one month later (fixtures/helium10/xray-silicone-containers-2.csv).

Fixed, documented changes over the base export (no randomness), so the competitor watch has something real to detect:
- FoldEat (B0B1R8TQ2N) cuts its price 24.99 → 21.24 (-15 %): price drop;
- Lunora (B0CJ4H9W2R) goes from 640 to 870 reviews (+36 %, +230): review surge;
- Trailbox (B0D2PQ7Z8A) improves its BSR 3,980 → 1,850 and its revenue to $29,500: BSR jump;
- a new brand, Plegaly (B0F1N3W7QA), enters with $16,900/month and replaces Foldly at the bottom of the page: new entrant.
Run: python3 packages/connectors/scripts/build-xray-week2.py
"""
import csv, io, os

H10 = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "fixtures", "helium10")
with open(os.path.join(H10, "xray-silicone-containers.csv"), newline="", encoding="utf-8") as f:
    rows = list(csv.reader(f))
head, body = rows[0], rows[1:]
col = {name: i for i, name in enumerate(head)}

def by_asin(asin):
    return next(r for r in body if r[col["ASIN"]] == asin)

by_asin("B0B1R8TQ2N")[col["Price  $"]] = "21.24"
by_asin("B0CJ4H9W2R")[col["Review Count"]] = "870"
t = by_asin("B0D2PQ7Z8A")
t[col["BSR"]] = "1,850"; t[col["Revenue"]] = "$29,500.00"; t[col["Sales"]] = "1,093"
new = list(by_asin("B0D9X2C4UV"))
new[col["Product Details"]] = "Plegaly Collapsible Silicone Meal Prep Containers, 4 Pack"
new[col["ASIN"]] = "B0F1N3W7QA"; new[col["URL"]] = "https://www.amazon.com/dp/B0F1N3W7QA"; new[col["Brand"]] = "Plegaly"
new[col["Price  $"]] = "23.99"; new[col["Sales"]] = "705"; new[col["Revenue"]] = "$16,900.00"; new[col["BSR"]] = "2,950"
new[col["Review Count"]] = "140"; new[col["Review velocity"]] = "35"; new[col["Buy Box"]] = "Plegaly"; new[col["Creation Date"]] = "2026-10-02"; new[col["Seller Age (mo)"]] = "2"
body = [r for r in body if r[col["ASIN"]] != "B0D9X2C4UV"] + [new]

out = io.StringIO()
w = csv.writer(out, lineterminator="\n")
w.writerow(head); w.writerows(body)
with open(os.path.join(H10, "xray-silicone-containers-2.csv"), "w", encoding="utf-8", newline="") as f:
    f.write(out.getvalue())
print("xray-silicone-containers-2.csv:", len(body), "filas")
