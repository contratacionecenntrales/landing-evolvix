#!/usr/bin/env python3
"""
Builds the SANDBOX recordings of the catalog scanner for eBay and Etsy (deterministic, no randomness):

  packages/intelligence/fixtures/catalog.json   eBay Browse API (OAuth client-credentials token + item_summary/search)
      and Etsy Open API v3 (listings/active), in each API's own response shape, for the two SANDBOX niches
      («pet accessories», «kitchen gadgets»).

Every product of build-intel-fixtures.py tells the same story here: on eBay a Chinese reseller (ships from CN,
priced near AliExpress/Temu) and a US reseller (just under the Amazon Buy Box); on Etsy only the products a
maker can personalise, at a premium. Plus listings that exist only on eBay or only on Etsy, and noise.
Prices are arithmetic on the recorded prices of the other marketplaces: nothing random.

Usage: python3 packages/intelligence/scripts/build-catalog-fixtures.py
"""
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "packages/intelligence/fixtures/catalog.json"
spec = importlib.util.spec_from_file_location("intel", Path(__file__).with_name("build-intel-fixtures.py"))
intel = importlib.util.module_from_spec(spec)
spec.loader.exec_module(intel)
P, D0 = intel.P, intel.D0
EBAY, ETSY = "api.ebay.com", "openapi.etsy.com"

def h(*parts, n=12):
    return str(int(hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest(), 16))[:n]

def r2(x):
    return round(x + 1e-9, 2)

# Products a maker can personalise (name tags, engraving): only these appear on Etsy.
ETSY_FIT = {"no-pull-harness": 1.42, "feather-toy": 1.55, "snuffle-mat": 1.6, "lick-mat": 1.35, "silicone-bags": 1.3, "oil-sprayer": 1.38}
ONLY_EBAY = {
    "pets": [("Vintage Brass Dog ID Tag Engraved Bone Shape", 11.95, "US", 99.6, 1840), ("Dog Grooming Clippers Cordless Low Noise Kit", 27.49, "CN", 97.9, 12600)],
    "kitchen": [("Cast Iron Skillet Restoration Kit Chainmail Scrubber", 14.99, "US", 99.2, 3200)],
}
ONLY_ETSY = {
    "pets": [("Personalized Pet Memorial Frame Custom Paw Print", 34.0, 2310, True), ("Custom Embroidered Dog Bandana With Name", 16.5, 4120, True),
             ("Handmade Macrame Cat Hammock Window Perch", 42.0, 1880, False)],
    "kitchen": [("Personalized Engraved Cutting Board Family Recipe", 48.0, 5240, True), ("Handmade Ceramic Olive Oil Cruet", 36.0, 960, False)],
}
NOISE_EBAY = {"pets": [("Pet Supplies Lot Mixed Bundle Wholesale Clearance", 59.99, "US", 96.1, 210)],
              "kitchen": [("Kitchen Gadgets Lot 25 Pieces Assorted Used", 19.99, "US", 95.0, 88)]}

recs = []

def rec(method, host, path, body, latency, query=None):
    r = {"recordedAt": D0, "method": method, "host": host, "path": path}
    if query is not None:
        r["query"] = query
    r.update({"status": 200, "body": body, "latencyMs": latency})
    recs.append(r)

def ebay_item(key, title, price, country, feedback, score, shipping, img):
    iid = f"v1|{h('ebay', key, n=12)}|0"
    return {"itemId": iid, "title": title, "price": {"value": f"{price:.2f}", "currency": "USD"},
            "image": {"imageUrl": img}, "itemWebUrl": f"https://www.ebay.com/itm/{iid.split('|')[1]}",
            "condition": "New", "buyingOptions": ["FIXED_PRICE"],
            "seller": {"username": f"seller_{h('seller', key, n=6)}", "feedbackPercentage": f"{feedback:.1f}", "feedbackScore": score},
            "shippingOptions": [{"shippingCost": {"value": f"{shipping:.2f}", "currency": "USD"}}],
            "itemLocation": {"country": country}}

def build():
    rec("POST", EBAY, "/identity/v1/oauth2/token", {"access_token": "REDACTED", "expires_in": 7200, "token_type": "Application Access Token"}, 240)
    for niche, cfg in intel.NICHES.items():
        kw = cfg["keyword"]
        prods = [p for p in P if p["niche"] == niche]
        ebay, etsy = [], []
        for p in prods:
            title, img = p["titles"]["en"], f"/sandbox/intel/{p['key']}.svg"
            us = p["amazon"].get("US")
            ref = us[1] if us else (p["walmart"][0] if p["walmart"] else None)
            floor = min([x for x in (p["temu"], p["aliexpress"]) if x is not None], default=None)
            if floor is not None:  # Chinese reseller: AliExpress/Temu price + 45 %, free shipping
                ebay.append(ebay_item(f"{p['key']}-cn", title, r2(floor * 1.45), "CN", 97.4, 8800 + int(floor * 310), 0.0, img))
            if ref is not None:  # US reseller just under the Buy Box (or Walmart), paid shipping
                ebay.append(ebay_item(f"{p['key']}-us", title, r2(ref * 0.93), "US", 99.1, 1200 + int(ref * 41), 4.99 if ref < 25 else 0.0, img))
            if p["key"] in ETSY_FIT and ref is not None:
                lid = int(h("etsy", p["key"], n=10))
                etsy.append({"listing_id": lid, "title": f"Personalized {title}", "url": f"https://www.etsy.com/listing/{lid}",
                             "price": {"amount": int(round(ref * ETSY_FIT[p['key']] * 100)), "divisor": 100, "currency_code": "USD"},
                             "num_favorers": 400 + int(ref * 53), "quantity": 25, "is_customizable": True, "is_personalizable": True,
                             "who_made": "i_did", "images": [{"url_570xN": img}]})
        for i, (t, price, country, fb, score) in enumerate(ONLY_EBAY[niche] + NOISE_EBAY[niche]):
            ebay.append(ebay_item(f"only-{niche}-{i}", t, price, country, fb, score, 0.0 if country == "CN" else 5.49, ""))
        for i, (t, price, fav, custom) in enumerate(ONLY_ETSY[niche]):
            lid = int(h("etsy-only", niche, i, n=10))
            etsy.append({"listing_id": lid, "title": t, "url": f"https://www.etsy.com/listing/{lid}",
                         "price": {"amount": int(round(price * 100)), "divisor": 100, "currency_code": "USD"},
                         "num_favorers": fav, "quantity": 12, "is_customizable": custom, "is_personalizable": custom, "who_made": "i_did", "images": []})
        for x in ebay:
            if not x["image"]["imageUrl"]:
                del x["image"]
        rec("GET", EBAY, "/buy/browse/v1/item_summary/search", {"href": "…", "total": len(ebay), "limit": 50, "offset": 0, "itemSummaries": ebay}, 520,
            query={"q": kw, "offset": "0"})
        rec("GET", ETSY, "/v3/application/listings/active", {"count": len(etsy), "results": etsy}, 610, query={"keywords": kw, "offset": "0"})
    OUT.write_text(json.dumps({"generatedBy": "packages/intelligence/scripts/build-catalog-fixtures.py", "recordings": recs}, ensure_ascii=False, indent=1) + "\n")
    print(f"{OUT.relative_to(ROOT)}: {len(recs)} recordings")

if __name__ == "__main__":
    build()
