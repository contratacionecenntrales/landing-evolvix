#!/usr/bin/env python3
"""Mejora 3 · SANDBOX recordings of the Apify Amazon-reviews actor (fixtures/reviews.json).

For each SANDBOX niche Xray (Helium 10 fixtures), the top competitors by revenue (organic) get a fixed batch of reviews in
the actor's raw shape. Deterministic: the texts are fixed and distributed by position (no randomness), so the same run
gives the same file. Run: python3 packages/intelligence/scripts/build-review-fixtures.py
"""
import csv, json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
H10 = os.path.join(ROOT, "..", "connectors", "fixtures", "helium10")
TOP = 5  # = INTEL_POLICY.reviews.competitors

KITCHEN = [
    (1, "Leaks everywhere", "The lids leak every time I put soup in them. Ruined my work bag."),
    (2, "Not airtight", "Great idea but the seal is not airtight, sauce spilled in the fridge."),
    (1, "Cracked", "Cracked along the fold after a month in the dishwasher."),
    (2, "Plastic smell", "Smells like plastic even after washing three times. Food tastes weird."),
    (3, "Hard to pop up", "Collapsing them is fine but popping them back up takes some effort."),
    (1, "Clasp broke", "Lid clasp broke off on the second use. Cheap plastic latch."),
    (2, "Smaller than pictured", "Smaller than pictured, the large one barely fits a sandwich."),
    (3, "Leaks sideways", "Good containers, but the lids leak if you lay them on their side."),
    (1, "Missing lid", "Arrived with a missing lid and one container damaged."),
    (2, "Warped", "Warped in the microwave even though it says microwave safe."),
    (3, "Stains", "Stains from tomato sauce never come off. Otherwise ok."),
    (2, "Torn rim", "The silicone tore near the rim after a few weeks."),
    (1, "Not leak proof", "Leaked all over my car. Not leak proof at all."),
    (3, "Lid hard to close", "Handy for camping, but the lid is hard to close."),
    (2, "Strong odor", "Strong odor out of the box, had to bake them to get rid of the smell."),
    (1, "Melted", "It melted a bit in the dishwasher bottom rack."),
    (4, "Space saver", "Saves a lot of space in my drawers, lids fit well."),
    (5, "Meal prep", "Perfect for meal prep, collapsible and easy to clean."),
    (5, "Hiking", "Love these, I take them hiking and they fold flat."),
    (4, "Good value", "Good value for a set of four, sturdy enough for daily lunches."),
    (5, "Freezer", "Freezer to microwave without problems, no smell at all."),
    (4, "Nice colors", "Nice colors and the seal holds for dry snacks."),
]
PET = [
    (1, "Broke in a week", "The handle broke after a week of brushing my golden retriever."),
    (2, "Too small", "Much smaller than it looks, useless for a large dog."),
    (2, "Flimsy", "Flimsy plastic, the button cracked on the third use."),
    (3, "Hair stays", "Removes hair but the release button gets stuck, the size is too small for my hand."),
    (1, "Arrived damaged", "Arrived damaged with a missing cover."),
    (2, "Strange odor", "Strong chemical odor out of the box, my cat avoids it."),
    (3, "Ok for cats", "Works for cats, not for thick coats. Bristles bend and break."),
    (1, "Stopped charging", "The battery stopped charging after two weeks."),
    (4, "Good brush", "Good brush, my dog likes it and the hair comes off easily."),
    (5, "Great", "Great for shedding season, one click and the hair is gone."),
    (5, "Love it", "Love it, sturdy and easy to clean."),
    (4, "Works", "Works as described, decent value."),
]
NICHES = [("xray-silicone-containers.csv", KITCHEN), ("xray-pet-accessories.csv", PET)]


def money(v):
    return float(str(v).replace("$", "").replace(",", "") or 0)


def top_asins(path):
    with open(path, newline="", encoding="utf-8-sig") as f:
        rows = [r for r in csv.DictReader(f) if "sponsored" not in (r.get("Product Details") or "").lower()]
    rows.sort(key=lambda r: -money(r.get("Revenue", 0)))
    return [r["ASIN"] for r in rows[:TOP]]


recordings = []
for file, texts in NICHES:
    for k, asin in enumerate(top_asins(os.path.join(H10, file))):
        # every competitor gets the full set in a fixed rotation (offset k), so each batch differs but is reproducible
        batch = [texts[(i + k) % len(texts)] for i in range(len(texts))]
        body = [{
            "productAsin": asin, "ratingScore": stars, "reviewTitle": title, "reviewDescription": text,
            "date": f"2026-11-{(i % 28) + 1:02d}", "reviewedIn": "Reviewed in the United States", "isVerified": True,
        } for i, (stars, title, text) in enumerate(batch)]
        recordings.append({
            "recordedAt": "2026-12-01T00:00:00Z", "method": "POST", "host": "api.apify.com",
            "path": "/v2/acts/sandbox~amazon-reviews/run-sync-get-dataset-items",
            "bodyIncludes": f'"asins":["{asin}"]', "status": 200, "latencyMs": 2400, "body": body,
        })

out = os.path.join(ROOT, "fixtures", "reviews.json")
with open(out, "w", encoding="utf-8") as f:
    json.dump({"generatedBy": "scripts/build-review-fixtures.py", "recordings": recordings}, f, ensure_ascii=False, indent=1)
print(f"{len(recordings)} grabaciones → {out}")
