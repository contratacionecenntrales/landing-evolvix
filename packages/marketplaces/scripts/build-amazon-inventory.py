#!/usr/bin/env python3
"""
Mejora 6 · SANDBOX recordings of the FBA Inventory API (getInventorySummaries, details=true) for the seller of the
SANDBOX launches: two pages (nextToken), the containers split in two SKUs, the neck fan and an unrelated ASIN that the
gateway must ignore. Shape of the API, not real data. Deterministic: fixed figures.

  python3 packages/marketplaces/scripts/build-amazon-inventory.py
"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, "..", "fixtures")
REC = "2026-12-01T00:00:00Z"
MP = "ATVPDKIKX0DER"
HOST = "sellingpartnerapi-na.amazon.com"

def summary(asin, sku, fnsku, fulfillable, working=0, shipped=0, receiving=0, reserved=0, unfulfillable=0):
    return {
        "asin": asin, "fnSku": fnsku, "sellerSku": sku, "condition": "NewItem",
        "inventoryDetails": {
            "fulfillableQuantity": fulfillable, "inboundWorkingQuantity": working, "inboundShippedQuantity": shipped,
            "inboundReceivingQuantity": receiving,
            "reservedQuantity": {"totalReservedQuantity": reserved, "pendingCustomerOrderQuantity": reserved, "pendingTransshipmentQuantity": 0, "fcProcessingQuantity": 0},
            "unfulfillableQuantity": {"totalUnfulfillableQuantity": unfulfillable},
        },
        "lastUpdatedTime": REC, "productName": "SANDBOX", "totalQuantity": fulfillable + working + shipped + receiving + reserved + unfulfillable,
    }

PAGES = [
    [summary("B0SANDBOX01", "EVX-OTHER-01", "X00SANDB01", 75), summary("B0C7K2M4QX", "EVX-CONT-4P", "X00CONT4P1", 380, reserved=14, unfulfillable=3)],
    [summary("B0C7K2M4QX", "EVX-CONT-4P-B", "X00CONT4P2", 100, shipped=240), summary("B0CN7T5VXD", "EVX-FAN-01", "X00FAN0001", 470, reserved=6, unfulfillable=2)],
]
TOKEN = "SANDBOX-INVENTORY-PAGE-2"

recordings = []
for i, page in enumerate(PAGES):
    q = {"details": "true", "granularityType": "Marketplace", "granularityId": MP, "marketplaceIds": MP, "nextToken": None if i == 0 else TOKEN}
    body = {"payload": {"granularity": {"granularityType": "Marketplace", "granularityId": MP}, "inventorySummaries": page}}
    if i < len(PAGES) - 1:
        body["pagination"] = {"nextToken": TOKEN}
    recordings.append({"recordedAt": REC, "method": "GET", "host": HOST, "path": "/fba/inventory/v1/summaries", "query": q, "status": 200, "latencyMs": 520, "body": body})

out = {"description": "Mejora 6 SANDBOX: FBA Inventory API getInventorySummaries del vendedor de los lanzamientos SANDBOX (forma de la API, no son datos reales). Generado por scripts/build-amazon-inventory.py", "recordings": recordings}
with open(os.path.join(FIX, "amazon-inventory.json"), "w") as fh:
    json.dump(out, fh, indent=2, ensure_ascii=False)
    fh.write("\n")
print(f"{len(recordings)} grabaciones → fixtures/amazon-inventory.json")
