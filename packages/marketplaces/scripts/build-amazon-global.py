#!/usr/bin/env python3
"""
Builds the SANDBOX recordings for the cross-market Amazon study (deterministic, no randomness):

  fixtures/amazon-global.json  catalog (with images) + offers + fees for the 4 reference ASINs in
                               the 6 Amazon marketplaces (US, UK, DE, FR, IT, ES) that amazon.json
                               does not already record, explicit 404s where the ASIN is not sold,
                               and fee estimates at each marketplace's own Buy Box price.
  fixtures/amazon.json         adds the `images` block to the existing catalog recordings.
  apps/web/public/sandbox/amazon/<ASIN>-<VARIANT>.svg   the SANDBOX catalog images.

Fee recordings at a specific price match on `bodyIncludes` (marketplace + price), are recorded at
the same instant as the offers/fees they derive from and come after amazon.json in the replay
list, so they win ties against the generic (any-price) recordings of the sync.

Usage: python3 packages/marketplaces/scripts/build-amazon-global.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
FIX = ROOT / "packages/marketplaces/fixtures"
IMG_DIR = ROOT / "apps/web/public/sandbox/amazon"
D0 = "2026-12-01T00:00:00Z"
NA = "sellingpartnerapi-na.amazon.com"
EU = "sellingpartnerapi-eu.amazon.com"

MP = {
    "US": ("ATVPDKIKX0DER", NA, "USD", "ATVPDKIKX0DER"),
    "UK": ("A1F83G8C2ARO7P", EU, "GBP", "A3P5ROKL5A1OLE"),
    "DE": ("A1PA6795UKMFR9", EU, "EUR", "A3JWKAKR8XB7XF"),
    "FR": ("A13V1IB3VIYZZH", EU, "EUR", "A1X6FK5RDHNB96"),
    "IT": ("APJ6JRA9NG5V4", EU, "EUR", "A11IL2PNWYJU7H"),
    "ES": ("A1RKKUPIHCS9HS", EU, "EUR", "A1AT7YVPFBWXBL"),
}

# Product look for the SANDBOX images (drawn as simple vector illustrations).
PRODUCTS = {
    "B0C7K2M4QX": {"brand": "Kitchtic", "kind": "containers", "color": "#2f9e8f", "claim": ["Plegable a 1/3", "Silicona alimentaria", "Apto lavavajillas"]},
    "B0CN7T5VXD": {"brand": "Coolvane", "kind": "fan", "color": "#3b82c4", "claim": ["Sin aspas", "4000 mAh", "3 velocidades"]},
    "B0BZ3QK8RM": {"brand": "Sitwell", "kind": "chair", "color": "#475569", "claim": ["Malla transpirable", "Soporte lumbar", "Respaldo alto"]},
    "B0D2W4H6PJ": {"brand": "Vitalnest", "kind": "gummies", "color": "#8b5cf6", "claim": ["Glicinato de magnesio", "60 gominolas", "Sin gelatina"]},
}

# New marketplaces: listed → (title, display group, rank, buy box, lowest, offers, FBA fee, Amazon Retail);
# None → the ASIN is not sold there (catalog 404).
NEW = {
    "B0C7K2M4QX": {
        "FR": ("Kitchtic Boîtes de conservation pliables en silicone avec couvercles, lot de 4", "Cuisine et Maison", 6120, 26.99, 25.49, 4, 3.62, False),
        "IT": ("Kitchtic Contenitori per alimenti pieghevoli in silicone con coperchi, set da 4", "Casa e cucina", 4870, 27.49, 26.99, 3, 3.71, False),
        "ES": ("Kitchtic Recipientes plegables de silicona para alimentos con tapa, pack de 4", "Hogar y cocina", 3950, 25.99, 24.49, 5, 3.58, False),
    },
    "B0CN7T5VXD": {
        "UK": ("Coolvane Bladeless Neck Fan, Rechargeable 4000mAh, 3 Speeds", "Home & Kitchen", 1840, 24.99, 23.99, 7, 3.29, False),
        "DE": ("Coolvane Nackenventilator ohne Rotorblätter, 4000 mAh Akku, 3 Stufen", "Küche, Haushalt & Wohnen", 2210, 29.99, 28.49, 9, 3.95, True),
        "FR": ("Coolvane Ventilateur de cou sans pales, batterie 4000 mAh, 3 vitesses", "Cuisine et Maison", 3480, 31.99, 29.99, 6, 3.88, False),
        "IT": ("Coolvane Ventilatore da collo senza pale, batteria 4000 mAh, 3 velocità", "Casa e cucina", 2960, 30.99, 29.49, 5, 3.97, False),
        "ES": ("Coolvane Ventilador de cuello sin aspas, batería 4000 mAh, 3 velocidades", "Hogar y cocina", 2140, 28.99, 27.99, 8, 3.84, False),
    },
    "B0BZ3QK8RM": {
        "UK": None,
        "DE": ("Sitwell Ergonomischer Bürostuhl aus Mesh, hohe Rückenlehne mit Lordosenstütze", "Bürobedarf & Schreibwaren", 980, 189.99, 179.99, 3, 18.40, False),
        "FR": ("Sitwell Chaise de bureau ergonomique en maille, dossier haut avec soutien lombaire", "Fournitures de bureau", 1450, 199.99, 189.99, 2, 19.10, False),
        "IT": None,
        "ES": ("Sitwell Silla de oficina ergonómica de malla, respaldo alto con soporte lumbar", "Oficina y papelería", 1210, 184.99, 179.99, 2, 18.75, False),
    },
    "B0D2W4H6PJ": {
        "UK": ("Vitalnest Magnesium Glycinate Gummies, 60 Count", "Health & Personal Care", 5230, 17.99, 16.99, 3, 2.71, False),
        "DE": None, "FR": None, "IT": None, "ES": None,
    },
}
REFERRAL_RATE = 0.15  # referral of the four categories in every marketplace (kitchen, home, office furniture, health > threshold)

ASIN_CATEGORY_ID = {"B0C7K2M4QX": "3743561", "B0CN7T5VXD": "3737671", "B0BZ3QK8RM": "1069242", "B0D2W4H6PJ": "6939071"}


def money(cur, amount):
    return {"CurrencyCode": cur, "Amount": round(amount, 2)}


def images_block(asin, mp_id):
    return {"marketplaceId": mp_id, "images": [
        {"variant": v, "link": f"/sandbox/amazon/{asin}-{v}.svg", "height": 1000, "width": 1000} for v in ("MAIN", "PT01")
    ]}


def fee_body_includes(mp_id, cur, price):
    return f'"MarketplaceId":"{mp_id}","IsAmazonFulfilled":true,"PriceToEstimateFees":{{"ListingPrice":{{"CurrencyCode":"{cur}","Amount":{json.dumps(round(price, 2))}}}'


def fee_recording(at, asin, code, price, referral, fba):
    mp_id, host, cur, _ = MP[code]
    detail = lambda t, a, inc=None: {**{"FeeType": t, "FeeAmount": money(cur, a), "FeePromotion": money(cur, 0), "FinalFee": money(cur, a)},
                                     **({"IncludedFeeDetailList": inc} if inc else {})}
    return {
        "recordedAt": at, "method": "POST", "host": host, "path": f"/products/fees/v0/items/{asin}/feesEstimate",
        "bodyIncludes": fee_body_includes(mp_id, cur, price), "status": 200,
        "body": {"payload": {"FeesEstimateResult": {
            "Status": "Success",
            "FeesEstimateIdentifier": {"MarketplaceId": mp_id, "IdType": "ASIN", "IdValue": asin, "IsAmazonFulfilled": True, "SellerInputIdentifier": f"study-{asin}"},
            "FeesEstimate": {"TimeOfFeesEstimation": at, "TotalFeesEstimate": money(cur, referral + fba), "FeeDetailList": [
                detail("ReferralFee", referral), detail("VariableClosingFee", 0), detail("PerItemFee", 0),
                detail("FBAFees", fba, [{"FeeType": "FBAPerUnitFulfillmentFee", "FeeAmount": money(cur, fba), "FinalFee": money(cur, fba)}]),
            ]},
            "Error": None,
        }}},
    }


def new_market_recordings(asin, code, spec):
    mp_id, host, cur, retail_id = MP[code]
    catalog_path = f"/catalog/2022-04-01/items/{asin}"
    if spec is None:
        return [{"recordedAt": D0, "method": "GET", "host": host, "path": catalog_path, "query": {"marketplaceIds": mp_id}, "status": 404,
                 "body": {"errors": [{"code": "NotFound", "message": f"Requested item '{asin}' not found in marketplace '{mp_id}'."}]}}]
    title, group, rank, buy_box, lowest, offers, fba, retail = spec
    brand = PRODUCTS[asin]["brand"]
    sellers = ["A2KX8EVX3QW1Q7", "A1M0D8ZK2VN5PB", "A3QW7L9TRB2XUE", "A9T4R2LMQ8ZX1C", "A7B3N6KD2PW0QE", "A4HF9X2KQ7MRT1", "A6PZ3W8NC1VJ5L", "A8DQ1M5TX9KB2R", "A5WN7C3RJ0HY8S"]
    offer_list = [{"SellerId": retail_id if (retail and i == 0) else sellers[i], "SubCondition": "new",
                   "ListingPrice": money(cur, buy_box if i == 0 else (lowest if i == 1 else buy_box + 0.5 * i)),
                   "Shipping": money(cur, 0), "IsBuyBoxWinner": i == 0, "IsFulfilledByAmazon": i < 2}
                  for i in range(min(offers, 3))]
    return [
        {"recordedAt": D0, "method": "GET", "host": host, "path": catalog_path, "query": {"marketplaceIds": mp_id}, "status": 200, "body": {
            "asin": asin,
            "summaries": [{"marketplaceId": mp_id, "brand": brand, "itemName": title}],
            "salesRanks": [{"marketplaceId": mp_id, "displayGroupRanks": [{"websiteDisplayGroup": "display_on_website", "title": group, "rank": rank}]}],
            "images": [images_block(asin, mp_id)],
        }},
        {"recordedAt": D0, "method": "GET", "host": host, "path": f"/products/pricing/v0/items/{asin}/offers",
         "query": {"MarketplaceId": mp_id, "ItemCondition": "New"}, "status": 200, "body": {"payload": {
             "ASIN": asin, "status": "Success", "ItemCondition": "New", "MarketplaceID": mp_id,
             "Summary": {"TotalOfferCount": offers,
                         "LowestPrices": [{"condition": "new", "fulfillmentChannel": "Amazon", "LandedPrice": money(cur, lowest), "ListingPrice": money(cur, lowest), "Shipping": money(cur, 0)}],
                         "BuyBoxPrices": [{"condition": "New", "LandedPrice": money(cur, buy_box), "ListingPrice": money(cur, buy_box), "Shipping": money(cur, 0)}]},
             "Offers": offer_list,
         }}},
        fee_recording(D0, asin, code, buy_box, round(REFERRAL_RATE * buy_box, 2), fba),
    ]


def existing_study_fees(recordings):
    """Fee recordings at the Buy Box price of each existing offers recording (US ×4, DE and UK silicone)."""
    by_mp = {v[0]: k for k, v in MP.items()}
    out = []
    keys = {(r["path"].split("/")[5], r["query"]["MarketplaceId"]) for r in recordings if r["path"].endswith("/offers")}
    for asin, mp_id in sorted(keys):
        code = by_mp[mp_id]
        offers = sorted([r for r in recordings if r["path"].endswith("/offers") and asin in r["path"] and r["query"]["MarketplaceId"] == mp_id], key=lambda r: r["recordedAt"])
        fees = sorted([r for r in recordings if r["path"].endswith("/feesEstimate") and asin in r["path"] and f'"{mp_id}"' in r.get("bodyIncludes", "")], key=lambda r: r["recordedAt"])
        times = sorted({r["recordedAt"] for r in offers + fees})
        for t in times:
            o = [r for r in offers if r["recordedAt"] <= t] or offers[:1]
            f = [r for r in fees if r["recordedAt"] <= t] or fees[:1]
            s = o[-1]["body"]["payload"]["Summary"]
            price = (s.get("BuyBoxPrices") or s["LowestPrices"])[0]["LandedPrice"]["Amount"]
            fl = f[-1]["body"]["payload"]["FeesEstimateResult"]["FeesEstimate"]["FeeDetailList"]
            fba = next(x["FeeAmount"]["Amount"] for x in fl if x["FeeType"] == "FBAFees")
            out.append(fee_recording(t, asin, code, price, round(REFERRAL_RATE * price, 2), fba))
    # one recording per (asin, marketplace, price, instant)
    seen, unique = set(), []
    for r in out:
        k = (r["path"], r["bodyIncludes"], r["recordedAt"])
        if k not in seen:
            seen.add(k)
            unique.append(r)
    return unique


def svg(asin, variant):
    p = PRODUCTS[asin]
    c = p["color"]
    drawings = {
        "containers": f'''<g transform="translate(500 560)">
  <rect x="-300" y="-40" width="600" height="190" rx="36" fill="{c}" opacity=".9"/>
  <rect x="-320" y="-80" width="640" height="56" rx="20" fill="#e2e8f0" stroke="#94a3b8" stroke-width="4"/>
  <path d="M-300 20h600M-300 70h600M-300 120h600" stroke="#ffffff" stroke-width="6" opacity=".45"/>
  <rect x="-210" y="-250" width="420" height="140" rx="30" fill="{c}" opacity=".7"/>
  <rect x="-225" y="-280" width="450" height="44" rx="16" fill="#e2e8f0" stroke="#94a3b8" stroke-width="4"/>
  <path d="M-210 -190h420M-210 -150h420" stroke="#ffffff" stroke-width="6" opacity=".45"/>
</g>''',
        "fan": f'''<g transform="translate(500 520)">
  <path d="M-260 -40 C-260 -260 260 -260 260 -40" fill="none" stroke="{c}" stroke-width="70" stroke-linecap="round"/>
  <path d="M-260 -40 C-260 -260 260 -260 260 -40" fill="none" stroke="#ffffff" stroke-width="10" stroke-dasharray="8 22" opacity=".7"/>
  <rect x="-300" y="-60" width="90" height="230" rx="45" fill="{c}"/><rect x="210" y="-60" width="90" height="230" rx="45" fill="{c}"/>
  <g fill="#ffffff" opacity=".8">{"".join(f'<rect x="-285" y="{-30 + i*40}" width="60" height="14" rx="7"/><rect x="225" y="{-30 + i*40}" width="60" height="14" rx="7"/>' for i in range(5))}</g>
</g>''',
        "chair": f'''<g transform="translate(500 500)" stroke="#334155" stroke-width="14" stroke-linecap="round">
  <rect x="-150" y="-330" width="300" height="330" rx="70" fill="{c}" stroke="none"/>
  <path d="M-120 -290 L120 -40 M120 -290 L-120 -40 M-130 -170 H130" stroke="#94a3b8" stroke-width="6" opacity=".6"/>
  <rect x="-190" y="20" width="380" height="70" rx="30" fill="{c}" stroke="none"/>
  <path d="M-200 -60 V30 M200 -60 V30 M0 90 V240 M0 240 L-170 300 M0 240 L170 300 M0 240 L0 320 M0 240 L-110 330 M0 240 L110 330" fill="none"/>
  <circle cx="-170" cy="310" r="18" fill="#334155"/><circle cx="170" cy="310" r="18" fill="#334155"/><circle cx="0" cy="330" r="18" fill="#334155"/>
</g>''',
        "gummies": f'''<g transform="translate(500 540)">
  <rect x="-170" y="-330" width="340" height="80" rx="18" fill="#1e293b"/>
  <rect x="-200" y="-260" width="400" height="500" rx="60" fill="{c}"/>
  <rect x="-160" y="-150" width="320" height="230" rx="20" fill="#ffffff"/>
  <text x="0" y="-80" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="46" font-weight="700" fill="{c}">MAGNESIUM</text>
  <text x="0" y="-25" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="34" fill="#334155">Glycinate</text>
  <text x="0" y="40" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="30" fill="#64748b">60 gummies</text>
  <g fill="#f59e0b">{"".join(f'<circle cx="{-260 + i*130}" cy="320" r="40" opacity=".85"/>' for i in range(5))}</g>
</g>''',
    }
    head = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000" role="img" aria-label="{p["brand"]} {variant} (SANDBOX)">'
    if variant == "MAIN":
        body = f'<rect width="1000" height="1000" fill="#ffffff"/>{drawings[p["kind"]]}'
    else:
        claims = "".join(
            f'<g transform="translate(110 {640 + i*95})"><circle r="28" fill="{c}"/><path d="M-12 0l8 9 16-18" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round"/>'
            f'<text x="56" y="13" font-family="Helvetica, Arial, sans-serif" font-size="40" fill="#0f172a">{t}</text></g>'
            for i, t in enumerate(p["claim"]))
        body = (f'<rect width="1000" height="1000" fill="#f8fafc"/><rect width="1000" height="140" fill="{c}"/>'
                f'<text x="60" y="92" font-family="Helvetica, Arial, sans-serif" font-size="56" font-weight="700" fill="#ffffff">{p["brand"]}</text>'
                f'<g transform="translate(250 -170) scale(.5)">{drawings[p["kind"]]}</g>{claims}')
    return f'{head}{body}<text x="980" y="985" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="18" fill="#94a3b8">SANDBOX · {asin}</text></svg>\n'


def main():
    amazon_path = FIX / "amazon.json"
    amazon = json.loads(amazon_path.read_text())
    by_mp = {v[0]: k for k, v in MP.items()}
    for r in amazon["recordings"]:
        if r["path"].startswith("/catalog/") and r["status"] == 200:
            asin, mp_id = r["path"].split("/")[-1], r["query"]["marketplaceIds"]
            r["body"]["images"] = [images_block(asin, mp_id)]
            assert by_mp[mp_id]
    amazon_path.write_text(json.dumps(amazon, indent=1, ensure_ascii=False) + "\n")

    recordings = []
    for asin, markets in NEW.items():
        for code, spec in markets.items():
            recordings += new_market_recordings(asin, code, spec)
    recordings += existing_study_fees(amazon["recordings"])
    global_doc = {
        "description": "SANDBOX: cross-market Amazon study — catalog (with images), offers and fee estimates at each marketplace's Buy Box price for the 4 reference ASINs in US/UK/DE/FR/IT/ES. Generated by scripts/build-amazon-global.py.",
        "recordings": recordings,
    }
    (FIX / "amazon-global.json").write_text(json.dumps(global_doc, indent=1, ensure_ascii=False) + "\n")

    IMG_DIR.mkdir(parents=True, exist_ok=True)
    for asin in PRODUCTS:
        for v in ("MAIN", "PT01"):
            (IMG_DIR / f"{asin}-{v}.svg").write_text(svg(asin, v))
    print(f"amazon-global.json: {len(recordings)} recordings · images: {len(PRODUCTS) * 2}")


if __name__ == "__main__":
    main()
