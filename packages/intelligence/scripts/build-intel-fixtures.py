#!/usr/bin/env python3
"""
Builds the SANDBOX datasets of the market-intelligence swarm (deterministic, no randomness):

  packages/intelligence/fixtures/intel.json   recorded provider responses, in each provider's own shape:
      Apify actors (TikTok Shop, Meta Ad Library US/UK, 1688, Temu, AliExpress) · Meta Graph `ads_archive`
      (EU, 2 pages) · Bright Data (Alibaba: trigger → progress → snapshot) · SP-API searchCatalogItems,
      getCatalogItem (404 = not sold), getItemOffers and getMyFeesEstimateForASIN in the 6 Amazon ·
      Walmart search. Every recording carries the latency measured for that kind of call.
  packages/connectors/fixtures/helium10/{xray,cerebro}-pet-accessories.csv   Helium 10 exports of the pets niche.
  apps/web/public/sandbox/intel/<slug>.svg · <slug>-ad.svg   product photos and ad creatives (vector drawings).

Two niches: «pet accessories» (12 products) and «kitchen gadgets» (6). Each product is one story told
coherently by every source (same product in TikTok, Meta, Alibaba, Amazon US/EU, Walmart, Temu), with
titles in the language of each marketplace, plus noise the Manager must discard.

Usage: python3 packages/intelligence/scripts/build-intel-fixtures.py
"""
import hashlib
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "packages/intelligence/fixtures/intel.json"
H10 = ROOT / "packages/connectors/fixtures/helium10"
IMG = ROOT / "apps/web/public/sandbox/intel"
D0 = "2026-12-01T00:00:00Z"
TODAY = datetime(2026, 12, 6, tzinfo=timezone.utc)
NA = "sellingpartnerapi-na.amazon.com"
EU = "sellingpartnerapi-eu.amazon.com"
APIFY = "api.apify.com"

MP = {
    "US": ("ATVPDKIKX0DER", NA, "USD", "ATVPDKIKX0DER", "com"),
    "UK": ("A1F83G8C2ARO7P", EU, "GBP", "A3P5ROKL5A1OLE", "co.uk"),
    "DE": ("A1PA6795UKMFR9", EU, "EUR", "A3JWKAKR8XB7XF", "de"),
    "FR": ("A13V1IB3VIYZZH", EU, "EUR", "A1X6FK5RDHNB96", "fr"),
    "IT": ("APJ6JRA9NG5V4", EU, "EUR", "A11IL2PNWYJU7H", "it"),
    "ES": ("A1RKKUPIHCS9HS", EU, "EUR", "A1AT7YVPFBWXBL", "es"),
}
CAT = {"pets": {"US": "Pet Supplies", "UK": "Pet Supplies", "DE": "Haustier", "FR": "Animalerie", "IT": "Prodotti per animali domestici", "ES": "Productos para mascotas"},
       "kitchen": {"US": "Home & Kitchen", "UK": "Home & Kitchen", "DE": "Küche, Haushalt & Wohnen", "FR": "Cuisine et Maison", "IT": "Casa e cucina", "ES": "Hogar y cocina"}}
CUR = {"US": "USD", "UK": "GBP", "DE": "EUR", "FR": "EUR", "IT": "EUR", "ES": "EUR"}


def h(*parts, n=13):
    """Deterministic numeric id."""
    return str(int(hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest(), 16))[:n]


def asin(key):
    alphabet = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ"
    v = int(hashlib.sha256(key.encode()).hexdigest(), 16)
    s = ""
    for _ in range(7):
        s += alphabet[v % len(alphabet)]
        v //= len(alphabet)
    return "B0F" + s


def day(n):
    """ISO date n days before today."""
    return (TODAY - timedelta(days=n)).strftime("%Y-%m-%d")


# ─── Product stories ─────────────────────────────────────────────────────────
# tiktok: market → (avg daily sales last 7 d, avg previous 7 d, creators, videos, commission, engagement, price)
# ads: (countries, page, days running, stopped days ago or None, body, title, display link, variants)
# factory: (platform, tiers [(minQty, price)], moq, production days, supplier years, verified, trade assurance,
#           rating, oem, odm, private label, new arrival, orders 30 d)
# amazon: marketplace → (bsr, buy box, offers, FBA fee, Amazon Retail) — missing marketplace = not sold (404)
P = [
    {
        "key": "selfclean-brush", "niche": "pets", "color": "#e8833a", "shape": "brush",
        "titles": {"en": "Self-Cleaning Slicker Brush for Dogs and Cats, One-Click Hair Release",
                   "es": "Cepillo autolimpiable para perros y gatos, quita pelo con un clic",
                   "de": "Selbstreinigende Zupfbürste für Hunde und Katzen, Haare per Knopfdruck lösen",
                   "fr": "Brosse autonettoyante pour chiens et chats, libération des poils en un clic",
                   "it": "Spazzola autopulente per cani e gatti, rilascio del pelo con un clic"},
        "dims": (22, 11, 6, 0.21), "attrs": [],
        "tiktok": {"US": (1180, 620, 210, 640, 0.20, 0.084, 15.99), "UK": (240, 150, 46, 120, 0.18, 0.071, 13.99),
                   "ES": (64, 40, 12, 30, 0.20, 0.066, 15.99), "DE": (52, 38, 9, 22, 0.18, 0.058, 16.99)},
        "hooks": [("Watch how the fur just slides off with one click", "satisfying grooming #dogsoftiktok"),
                  ("POV: you finally found a brush that cleans itself", "game changer for shedding season"),
                  ("Tired of hair everywhere? Before and after one session", "before vs after golden retriever")],
        "ads": [(["US"], "Pawfect Grooming", 74, None, "Tired of fur on your couch? Our self-cleaning brush removes 95% of loose hair. 30-day money back guarantee.", "Self-Cleaning Slicker Brush", "PAWFECTGROOM.SHOP", 4),
                (["UK"], "Pawfect Grooming", 41, None, "Say goodbye to shedding. Buy 2, save 15% today only.", "The brush vets recommend", "PAWFECTGROOM.SHOP", 2),
                (["DE", "FR"], "Fellfrei", 23, None, "Schluss mit Haaren auf dem Sofa! Selbstreinigende Bürste – jetzt 20% Rabatt.", "Selbstreinigende Zupfbürste", "FELLFREI.DE", 2)],
        "factory": [("ALIBABA", [(100, 1.85), (500, 1.62), (2000, 1.41)], 100, 12, 9, True, True, 4.8, True, True, True, True, 1840),
                    ("1688", [(50, 11.2), (500, 9.8)], 50, 7, 6, True, False, 4.7, True, False, True, True, 6200)],
        "amazon": {"US": (850, 15.99, 6, 3.86, False), "UK": (2900, 13.99, 11, 3.10, False), "DE": (4200, 16.99, 3, 3.42, False)},
        "walmart": (12.88, 640, 4), "temu": 6.49, "aliexpress": 4.18,
    },
    {
        "key": "hair-roller", "niche": "pets", "color": "#7c5cbf", "shape": "roller",
        "titles": {"en": "Reusable Pet Hair Remover Roller for Couch and Clothes",
                   "es": "Rodillo quitapelos reutilizable para sofá y ropa",
                   "de": "Wiederverwendbare Tierhaar-Entferner Rolle für Sofa und Kleidung",
                   "fr": "Rouleau anti-poils réutilisable pour canapé et vêtements",
                   "it": "Rullo levapelucchi riutilizzabile per divano e vestiti"},
        "dims": (28, 12, 8, 0.32), "attrs": [],
        "tiktok": {"US": (410, 395, 88, 300, 0.12, 0.052, 24.99), "UK": (120, 118, 21, 60, 0.12, 0.047, 21.99)},
        "hooks": [("Watch this pick up every single hair in seconds", "no batteries, no refills"),
                  ("Everyone has this roller now and here's why", "viral pet hair hack")],
        "ads": [(["US"], "ChomChom Club", 210, None, "Over 100,000 5-star reviews. The original reusable pet hair remover.", "Reusable Pet Hair Remover", "AMAZON.COM", 6),
                (["DE", "FR", "IT", "ES"], "Hairbye EU", 96, None, "Tierhaare weg in Sekunden. Kostenloser Versand.", "Tierhaar-Entferner", "HAIRBYE.EU", 3)],
        "factory": [("ALIBABA", [(500, 2.35), (2000, 2.05)], 500, 18, 11, True, True, 4.7, True, False, True, False, 950)],
        "amazon": {"US": (120, 24.99, 14, 5.12, False), "UK": (310, 21.99, 12, 3.95, False), "DE": (180, 24.99, 15, 4.21, True),
                   "FR": (410, 24.99, 10, 4.21, False), "IT": (520, 24.99, 9, 4.21, False), "ES": (380, 23.99, 11, 4.10, False)},
        "walmart": (19.97, 2840, 9), "temu": 5.99, "aliexpress": 3.75,
    },
    {
        "key": "lick-mat", "niche": "pets", "color": "#2fa37a", "shape": "mat",
        "titles": {"en": "Silicone Lick Mat for Dogs, Slow Feeder with Suction Cups",
                   "es": "Alfombrilla para lamer de silicona para perros, comedero lento con ventosas",
                   "de": "Silikon Leckmatte für Hunde, langsamer Napf mit Saugnäpfen",
                   "fr": "Tapis de léchage en silicone pour chiens, gamelle lente avec ventouses",
                   "it": "Tappetino da leccare in silicone per cani, ciotola lenta con ventose"},
        "dims": (21, 21, 3, 0.18), "attrs": ["foodContact"],
        "tiktok": {"US": (690, 430, 140, 380, 0.22, 0.091, 12.99), "UK": (150, 110, 30, 70, 0.20, 0.079, 9.99),
                   "ES": (88, 52, 15, 34, 0.22, 0.074, 11.99), "DE": (96, 70, 18, 40, 0.20, 0.069, 12.49)},
        "hooks": [("Did you know a lick mat calms anxious dogs during storms?", "vet tip #anxiousdog"),
                  ("POV: bath time without the drama", "lick mat + peanut butter"),
                  ("Watch how long this keeps him busy", "boredom buster")],
        "ads": [(["US"], "Calm Paws Co", 52, None, "Turn bath time into treat time. Buy 2 lick mats, get 1 free.", "Calming Lick Mat", "CALMPAWS.CO", 3),
                (["UK"], "Calm Paws Co", 18, None, "Anxious dog? Try our lick mat — free shipping.", "Calming Lick Mat", "CALMPAWS.CO", 1)],
        "factory": [("ALIBABA", [(200, 0.92), (1000, 0.78)], 200, 10, 7, True, True, 4.8, True, True, True, False, 2650),
                    ("1688", [(100, 5.6), (1000, 4.9)], 100, 6, 5, False, False, 4.6, True, False, True, False, 8800)],
        "amazon": {"US": (2100, 12.99, 9, 3.22, False), "UK": (5200, 9.99, 7, 2.85, False), "DE": (3900, 12.49, 6, 3.05, False),
                   "FR": (8800, 12.99, 3, 3.05, False)},
        "walmart": (9.84, 410, 5), "temu": 2.89, "aliexpress": 2.15,
    },
    {
        "key": "cat-fountain", "niche": "pets", "color": "#2b7bd6", "shape": "fountain",
        "titles": {"en": "Wireless Cat Water Fountain, Rechargeable Battery Pump, 2.5L Stainless Steel",
                   "es": "Fuente de agua para gatos inalámbrica, bomba recargable, 2,5 L acero inoxidable",
                   "de": "Kabelloser Katzen Trinkbrunnen, wiederaufladbare Akku-Pumpe, 2,5 L Edelstahl",
                   "fr": "Fontaine à eau sans fil pour chat, pompe rechargeable, 2,5 L inox",
                   "it": "Fontana per gatti senza fili, pompa ricaricabile, 2,5 L acciaio inox"},
        "dims": (20, 20, 16, 0.95), "attrs": ["isElectrical", "lithiumBattery", "containsBattery", "foodContact"],
        "tiktok": {"US": (520, 340, 96, 260, 0.18, 0.076, 32.99), "DE": (210, 120, 38, 90, 0.17, 0.081, 34.99),
                   "UK": (160, 105, 28, 64, 0.17, 0.069, 29.99)},
        "hooks": [("My cat drinks 3x more water since this — no cable, no noise", "kidney health #catsoftiktok"),
                  ("Watch how quiet this wireless fountain is", "satisfying water flow"),
                  ("Kein Kabel mehr! So einfach trinkt meine Katze mehr", "katzenbrunnen ohne kabel")],
        "ads": [(["US"], "Purrflow", 88, None, "Cats drink more from running water. Wireless, whisper-quiet, 30-day guarantee.", "Wireless Cat Fountain", "PURRFLOW.COM", 5),
                (["DE", "IT", "ES"], "Purrflow EU", 47, None, "Kabelloser Trinkbrunnen – 20% Rabatt nur heute.", "Kabelloser Katzenbrunnen", "PURRFLOW.EU", 3),
                (["UK"], "Purrflow", 33, None, "Finally, a fountain with no cable. Free shipping.", "Wireless Cat Fountain", "PURRFLOW.COM", 2)],
        "factory": [("ALIBABA", [(100, 7.90), (500, 6.95), (2000, 6.10)], 100, 20, 8, True, True, 4.7, True, True, True, True, 760),
                    ("1688", [(50, 46.0), (500, 41.5)], 50, 15, 4, True, False, 4.5, True, False, False, True, 2100)],
        "amazon": {"US": (600, 32.99, 7, 6.42, False), "DE": (2600, 34.99, 4, 4.85, False), "UK": (7100, 29.99, 5, 4.40, False)},
        "walmart": (27.99, 520, 3), "temu": 16.80, "aliexpress": 14.90,
    },
    {
        "key": "paw-cleaner", "niche": "pets", "color": "#d6457a", "shape": "cup",
        "titles": {"en": "Portable Dog Paw Cleaner Cup with Soft Silicone Bristles",
                   "es": "Limpiador de patas portátil para perros con cerdas de silicona",
                   "de": "Tragbarer Pfotenreiniger für Hunde mit weichen Silikonborsten",
                   "fr": "Nettoyeur de pattes portable pour chiens, poils en silicone",
                   "it": "Pulitore per zampe portatile per cani con setole in silicone"},
        "dims": (16, 11, 11, 0.24), "attrs": [],
        "tiktok": {"US": (980, 410, 180, 520, 0.21, 0.097, 14.99), "UK": (170, 90, 34, 80, 0.20, 0.083, 12.99)},
        "hooks": [("Muddy paws? Watch this in seconds", "before and after the walk"),
                  ("I can't believe how dirty the water got", "insane paw hack"),
                  ("POV: no more muddy floors", "rainy day must have")],
        "ads": [(["US"], "MudBuster", 6, None, "Muddy paws? Not anymore. 40% off launch sale.", "Paw Cleaner Cup", "MUDBUSTER.STORE", 1)],
        "factory": [("ALIBABA", [(300, 1.35), (1000, 1.18)], 300, 14, 5, True, False, 4.6, True, False, True, True, 1320)],
        "amazon": {"US": (3400, 14.99, 12, 3.64, False), "UK": (9800, 12.99, 6, 3.02, False)},
        "walmart": (11.49, 230, 6), "temu": 3.99, "aliexpress": 3.10,
    },
    {
        "key": "gps-collar", "niche": "pets", "color": "#334155", "shape": "collar",
        "titles": {"en": "GPS Dog Tracker Collar, Real-Time Location, 4G LTE, Waterproof",
                   "es": "Collar rastreador GPS para perros, localización en tiempo real, 4G",
                   "de": "GPS Tracker Halsband für Hunde, Echtzeit-Ortung, 4G, wasserdicht",
                   "fr": "Collier traceur GPS pour chien, localisation en temps réel, 4G",
                   "it": "Collare localizzatore GPS per cani, posizione in tempo reale, 4G"},
        "dims": (18, 12, 6, 0.28), "attrs": ["isElectrical", "isWireless", "lithiumBattery", "containsBattery"],
        "tiktok": {"US": (140, 120, 26, 60, 0.10, 0.044, 49.99)},
        "hooks": [("Never lose your dog again", "gps tracker review")],
        "ads": [(["US"], "TrackTail", 39, None, "Know where your dog is, always. Free shipping + 1 month subscription free.", "GPS Dog Collar", "TRACKTAIL.COM", 2)],
        "factory": [("ALIBABA", [(200, 26.50), (1000, 24.10)], 200, 30, 6, True, True, 4.5, True, True, True, False, 310)],
        "amazon": {"US": (5200, 49.99, 8, 5.96, False)},
        "walmart": None, "temu": 21.90, "aliexpress": 19.40,
    },
    {
        "key": "feather-toy", "niche": "pets", "color": "#c9a227", "shape": "feather",
        "titles": {"en": "Interactive Cat Feather Toy, Rechargeable Automatic Teaser",
                   "es": "Juguete interactivo de plumas para gatos, recargable y automático",
                   "de": "Interaktives Katzenspielzeug mit Feder, wiederaufladbar, automatisch",
                   "fr": "Jouet interactif à plume pour chat, rechargeable et automatique",
                   "it": "Gioco interattivo con piuma per gatti, ricaricabile e automatico"},
        "dims": (14, 14, 9, 0.22), "attrs": ["isElectrical", "lithiumBattery", "containsBattery"],
        "tiktok": {"UK": (130, 70, 24, 50, 0.19, 0.088, 14.99), "ES": (110, 55, 20, 44, 0.20, 0.085, 16.99), "US": (90, 85, 14, 30, 0.15, 0.06, 17.99)},
        "hooks": [("My cat has never been this obsessed", "indoor cat boredom"),
                  ("Sabías que los gatos de interior necesitan 20 minutos de caza al día?", "juguete interactivo gato")],
        "ads": [(["ES", "IT"], "Gatolandia", 9, None, "Tu gato, entretenido todo el día. Envío gratis.", "Juguete interactivo", "GATOLANDIA.ES", 1)],
        "factory": [("1688", [(100, 18.5), (1000, 15.2)], 100, 12, 3, False, False, 4.4, True, False, True, True, 1400)],
        "amazon": {"US": (9000, 17.99, 5, 3.48, False)},
        "walmart": None, "temu": 5.20, "aliexpress": 4.60,
    },
    {
        "key": "cooling-mat", "niche": "pets", "color": "#5bc0de", "shape": "mat",
        "titles": {"en": "Pet Cooling Mat for Dogs and Cats, Self-Cooling Gel Pad",
                   "es": "Alfombrilla refrescante para perros y gatos, gel autorefrigerante",
                   "de": "Kühlmatte für Hunde und Katzen, selbstkühlendes Gel",
                   "fr": "Tapis rafraîchissant pour chiens et chats, gel auto-refroidissant",
                   "it": "Tappetino rinfrescante per cani e gatti, gel autorefrigerante"},
        "dims": (50, 40, 4, 1.1), "attrs": [],
        "tiktok": {"US": (22, 35, 5, 12, 0.10, 0.03, 19.99)},
        "hooks": [("Summer must have for dogs", "cooling mat")],
        "ads": [],
        "factory": [("ALIBABA", [(500, 3.10)], 500, 25, 4, False, False, 4.3, False, False, True, False, 120)],
        "amazon": {"US": (25000, 19.99, 4, 6.10, False)},
        "walmart": None, "temu": None, "aliexpress": None,
    },
    {
        "key": "no-pull-harness", "niche": "pets", "color": "#e04f3a", "shape": "harness",
        "titles": {"en": "No Pull Dog Harness, Adjustable Reflective Vest with Handle",
                   "es": "Arnés antitirones para perros, chaleco reflectante ajustable con asa",
                   "de": "Anti-Zug Hundegeschirr, verstellbar und reflektierend mit Griff",
                   "fr": "Harnais anti-traction pour chien, gilet réfléchissant réglable",
                   "it": "Pettorina antitiro per cani, regolabile e riflettente con maniglia"},
        "dims": (30, 22, 5, 0.35), "attrs": ["isTextile"],
        "tiktok": {},
        "hooks": [],
        "ads": [(["US"], "WalkEasy", 120, None, "No more pulling on walks. Vets recommend. 2 for $39.", "No Pull Harness", "WALKEASY.COM", 4),
                (["DE", "FR"], "WalkEasy EU", 64, None, "Nie wieder ziehen beim Gassi gehen. 30 Tage Geld-zurück-Garantie.", "Anti-Zug Geschirr", "WALKEASY.EU", 2)],
        "factory": [("ALIBABA", [(300, 3.20), (1000, 2.75)], 300, 15, 12, True, True, 4.8, True, True, True, False, 2100)],
        "amazon": {"US": (310, 25.99, 18, 5.40, True), "UK": (850, 22.99, 14, 4.20, False), "DE": (640, 26.99, 16, 4.50, True),
                   "FR": (1200, 25.99, 9, 4.50, False), "IT": (1500, 25.99, 8, 4.50, False), "ES": (990, 24.99, 10, 4.40, False)},
        "walmart": (21.97, 3900, 11), "temu": 7.90, "aliexpress": 6.40,
    },
    {
        "key": "snuffle-mat", "niche": "pets", "color": "#6b8e23", "shape": "mat",
        "titles": {"en": "Snuffle Mat for Dogs, Interactive Feeding and Nose Work Puzzle",
                   "es": "Alfombra olfativa para perros, comedero interactivo y juego de olfato",
                   "de": "Schnüffelteppich für Hunde, interaktives Futter- und Suchspiel",
                   "fr": "Tapis de fouille pour chien, jeu de flair et gamelle interactive",
                   "it": "Tappeto olfattivo per cani, gioco di ricerca e ciotola interattiva"},
        "dims": (40, 30, 6, 0.42), "attrs": ["isTextile"],
        "tiktok": {"DE": (180, 130, 30, 70, 0.18, 0.072, 22.99), "UK": (95, 70, 16, 36, 0.17, 0.064, 18.99)},
        "hooks": [("Schau wie konzentriert er sucht", "Schnüffelteppich Beschäftigung"),
                  ("Did you know 10 minutes of sniffing tires a dog like a 1 hour walk?", "nose work")],
        "ads": [(["DE", "FR", "IT"], "Schnüffelglück", 58, None, "10 Minuten Schnüffeln = 1 Stunde Gassi. Jetzt mit Geschenk.", "Schnüffelteppich", "SCHNUEFFELGLUECK.DE", 3)],
        "factory": [("ALIBABA", [(200, 2.40), (1000, 2.05)], 200, 16, 6, True, True, 4.7, True, False, True, True, 880)],
        "amazon": {"DE": (700, 22.99, 4, 4.60, False), "UK": (1900, 18.99, 5, 3.80, False), "FR": (2400, 22.99, 3, 4.60, False)},
        "walmart": None, "temu": 8.40, "aliexpress": None,
    },
    # ─── kitchen gadgets ───
    {
        "key": "oil-sprayer", "niche": "kitchen", "color": "#b8862b", "shape": "bottle",
        "titles": {"en": "Glass Oil Sprayer Mister for Cooking, Air Fryer and Salad, 200ml",
                   "es": "Pulverizador de aceite de cristal para cocinar, freidora de aire y ensalada, 200 ml",
                   "de": "Glas Öl Sprüher für Küche, Heißluftfritteuse und Salat, 200 ml",
                   "fr": "Pulvérisateur d'huile en verre pour cuisine, friteuse à air et salade, 200 ml",
                   "it": "Spruzzatore d'olio in vetro per cucina, friggitrice ad aria e insalata, 200 ml"},
        "dims": (24, 7, 7, 0.26), "attrs": ["foodContact"],
        "tiktok": {"US": (860, 470, 150, 420, 0.19, 0.082, 13.99), "UK": (280, 160, 52, 130, 0.18, 0.077, 11.99),
                   "ES": (120, 70, 22, 50, 0.19, 0.071, 12.99), "DE": (75, 60, 12, 28, 0.17, 0.06, 13.99)},
        "hooks": [("Stop pouring oil — watch this mist", "air fryer hack #kitchentok"),
                  ("Before vs after: same fries, half the oil", "healthy air fryer"),
                  ("Everyone is buying this oil sprayer and here's why", "viral kitchen gadget")],
        "ads": [(["US"], "Mistly Kitchen", 66, None, "Use 80% less oil. Fine mist for your air fryer. Buy 2, save 20%.", "Glass Oil Sprayer", "MISTLY.SHOP", 4),
                (["UK", "DE"], "Mistly Kitchen", 31, None, "Finally, an oil sprayer that doesn't clog. Free shipping.", "Glass Oil Sprayer", "MISTLY.SHOP", 2)],
        "factory": [("ALIBABA", [(200, 1.25), (1000, 1.05)], 200, 12, 10, True, True, 4.8, True, True, True, True, 3100),
                    ("1688", [(100, 7.4), (1000, 6.3)], 100, 7, 7, True, False, 4.7, True, False, True, True, 9600)],
        "amazon": {"US": (400, 13.99, 8, 3.58, False), "UK": (2300, 11.99, 6, 2.95, False), "DE": (3100, 13.99, 4, 3.20, False)},
        "walmart": (10.97, 880, 5), "temu": 4.29, "aliexpress": 3.20,
    },
    {
        "key": "veg-chopper", "niche": "kitchen", "color": "#3fa34d", "shape": "box",
        "titles": {"en": "Vegetable Chopper Mandoline Slicer, 12 Blades with Container",
                   "es": "Cortador de verduras y mandolina, 12 cuchillas con recipiente",
                   "de": "Gemüseschneider Mandoline, 12 Klingen mit Auffangbehälter",
                   "fr": "Coupe-légumes mandoline, 12 lames avec récipient",
                   "it": "Tagliaverdure mandolina, 12 lame con contenitore"},
        "dims": (28, 13, 12, 0.98), "attrs": ["foodContact"],
        "tiktok": {"US": (520, 500, 95, 280, 0.14, 0.06, 29.99), "UK": (140, 138, 25, 60, 0.13, 0.055, 24.99)},
        "hooks": [("Meal prep in 5 minutes, watch this", "veggie chopper")],
        "ads": [(["US"], "PrepPro", 180, None, "Over 50,000 reviews. Chop, dice and slice in seconds.", "Vegetable Chopper", "AMAZON.COM", 5),
                (["DE", "FR", "IT", "ES"], "PrepPro EU", 140, None, "Gemüse schneiden in Sekunden. 25% Rabatt.", "Gemüseschneider", "AMAZON.DE", 4)],
        "factory": [("ALIBABA", [(500, 3.90), (2000, 3.40)], 500, 20, 12, True, True, 4.7, True, True, True, False, 1400)],
        "amazon": {"US": (90, 29.99, 21, 6.20, True), "UK": (260, 24.99, 16, 4.70, False), "DE": (150, 29.99, 18, 5.10, True),
                   "FR": (330, 29.99, 14, 5.10, False), "IT": (410, 29.99, 12, 5.10, False), "ES": (290, 28.99, 15, 5.00, False)},
        "walmart": (22.99, 4600, 12), "temu": 9.80, "aliexpress": 8.20,
    },
    {
        "key": "silicone-bags", "niche": "kitchen", "color": "#14a3a3", "shape": "bag",
        "titles": {"en": "Reusable Silicone Food Storage Bags, Leakproof, 6 Pack",
                   "es": "Bolsas de silicona reutilizables para alimentos, herméticas, pack de 6",
                   "de": "Wiederverwendbare Silikon Gefrierbeutel, auslaufsicher, 6er Set",
                   "fr": "Sacs de conservation réutilisables en silicone, étanches, lot de 6",
                   "it": "Sacchetti riutilizzabili in silicone per alimenti, ermetici, set da 6"},
        "dims": (25, 18, 5, 0.52), "attrs": ["foodContact"],
        "tiktok": {"US": (230, 190, 40, 90, 0.16, 0.058, 19.99), "DE": (70, 55, 11, 25, 0.15, 0.05, 19.99)},
        "hooks": [("Stop buying plastic bags", "zero waste kitchen")],
        "ads": [(["DE", "FR"], "Grünbeutel", 44, None, "Nie wieder Plastikbeutel. Set mit Geschenk.", "Silikonbeutel 6er Set", "GRUENBEUTEL.DE", 2)],
        "factory": [("ALIBABA", [(500, 2.10), (2000, 1.80)], 500, 18, 8, True, True, 4.6, True, False, True, False, 700)],
        "amazon": {"US": (1800, 19.99, 10, 4.30, False), "DE": (2100, 19.99, 7, 3.90, False), "UK": (4300, 17.99, 6, 3.40, False)},
        "walmart": (14.97, 760, 6), "temu": 6.99, "aliexpress": 5.10,
    },
    {
        "key": "knife-sharpener", "niche": "kitchen", "color": "#6d6875", "shape": "box",
        "titles": {"en": "Electric Knife Sharpener, 3-Stage, USB Rechargeable",
                   "es": "Afilador de cuchillos eléctrico, 3 fases, recargable por USB",
                   "de": "Elektrischer Messerschärfer, 3 Stufen, per USB wiederaufladbar",
                   "fr": "Aiguiseur de couteaux électrique, 3 niveaux, rechargeable USB",
                   "it": "Affilacoltelli elettrico, 3 stadi, ricaricabile USB"},
        "dims": (20, 8, 8, 0.48), "attrs": ["isElectrical", "lithiumBattery", "containsBattery"],
        "tiktok": {"US": (310, 210, 60, 150, 0.17, 0.07, 34.99)},
        "hooks": [("Watch this tomato test after 10 seconds of sharpening", "satisfying knife sharpening")],
        "ads": [(["US"], "EdgeMaster", 28, None, "Razor sharp in 10 seconds. 30-day money back guarantee.", "Electric Knife Sharpener", "EDGEMASTER.CO", 2)],
        "factory": [("ALIBABA", [(200, 6.80), (1000, 5.90)], 200, 22, 7, True, True, 4.6, True, True, True, True, 540)],
        "amazon": {"US": (2600, 34.99, 7, 4.90, False), "DE": (5400, 36.99, 3, 4.30, False)},
        "walmart": (29.99, 310, 4), "temu": 12.50, "aliexpress": 10.90,
    },
    {
        "key": "kitchen-scale", "niche": "kitchen", "color": "#9aa5b1", "shape": "scale",
        "titles": {"en": "Digital Kitchen Scale, 5kg, Stainless Steel",
                   "es": "Báscula de cocina digital, 5 kg, acero inoxidable",
                   "de": "Digitale Küchenwaage, 5 kg, Edelstahl",
                   "fr": "Balance de cuisine numérique, 5 kg, inox",
                   "it": "Bilancia da cucina digitale, 5 kg, acciaio inox"},
        "dims": (22, 18, 4, 0.62), "attrs": ["isElectrical", "containsBattery"],
        "tiktok": {"US": (25, 30, 4, 10, 0.08, 0.025, 12.99)},
        "hooks": [("Baking tip", "kitchen scale")],
        "ads": [],
        "factory": [("ALIBABA", [(1000, 2.60)], 1000, 25, 3, False, False, 4.2, False, False, False, False, 90)],
        "amazon": {"US": (14000, 12.99, 25, 3.40, True)},
        "walmart": None, "temu": 3.80, "aliexpress": None,
    },
]

NICHES = {
    "pets": {"keyword": "pet accessories"},
    "kitchen": {"keyword": "kitchen gadgets"},
}

# Noise each source returns (the scouts / Manager must discard it, with the reason).
NOISE = {
    "pets": {
        "tiktok": [("Dog Bandana Set 4 Pack", 12, 14, 3, 6, 0.10, 0.02, 9.99), ("Pet Hair Lint Brush Mini", 18, 25, 2, 4, 0.08, 0.018, 4.99)],
        "ads": [("Pet Boutique Outlet", 3, "Huge pet sale this weekend only!", "Pet Sale", "PETBOUTIQUE.STORE"),
                ("Doggo Merch", 5, "New dog hoodies are here.", "Dog Hoodies", "DOGGOMERCH.SHOP")],
        "factory": [("Wholesale Orthopedic Dog Bed Memory Foam", 5000, 6.90)],
    },
    "kitchen": {
        "tiktok": [("Cute Fridge Magnets Set", 15, 16, 2, 5, 0.10, 0.02, 7.99)],
        "ads": [("Kitchen Deals Daily", 2, "Flash sale on cookware!", "Cookware Sale", "KITCHENDEALS.STORE")],
        "factory": [("Commercial Stainless Steel Pot Set Wholesale", 3000, 14.50)],
    },
}

FILLERS = {  # generic search results per Amazon marketplace: (title, bsr)
    "pets": {
        "US": [("Pet Waste Bags 360 Count", 40000), ("Cat Scratching Post 32 inch", 52000)],
        "UK": [("Dog Poo Bags 300", 15000), ("Cat Scratcher Cardboard", 18000), ("Dog Lead Retractable 5m", 31000)],
        "DE": [("Kotbeutel für Hunde 300 Stück", 12000), ("Katzen Kratzbaum klein", 16000), ("Hundeleine 5 m", 26000)],
        "FR": [("Sacs à crottes 300", 21000), ("Griffoir chat carton", 34000)],
        "IT": [("Sacchetti igienici cani 300", 24000), ("Tiragraffi gatto", 41000)],
        "ES": [("Bolsas para excrementos 300", 19000), ("Rascador para gatos", 38000)],
    },
    "kitchen": {
        "US": [("Silicone Spatula Set 5 Pieces", 35000), ("Measuring Cups and Spoons Set", 47000)],
        "UK": [("Silicone Spatula Set", 14000), ("Measuring Jug 1L", 22000)],
        "DE": [("Silikon Teigschaber Set", 11000), ("Messbecher 1 L", 17000), ("Knoblauchpresse Edelstahl", 19000)],
        "FR": [("Spatules en silicone lot de 5", 23000), ("Verre doseur 1 L", 36000)],
        "IT": [("Spatole in silicone set da 5", 27000), ("Caraffa graduata 1 L", 39000)],
        "ES": [("Espátulas de silicona set de 5", 20000), ("Jarra medidora 1 L", 33000)],
    },
}

LANG = {"US": "en", "UK": "en", "DE": "de", "FR": "fr", "IT": "it", "ES": "es"}

recs = []


def rec(method, host, path, body, latency, query=None, body_includes=None, status=200):
    r = {"recordedAt": D0, "method": method, "host": host, "path": path}
    if query is not None:
        r["query"] = query
    if body_includes is not None:
        r["bodyIncludes"] = body_includes
    r.update({"status": status, "body": body, "latencyMs": latency})
    recs.append(r)


def apify(actor, keyword, country, items, latency):
    rec("POST", APIFY, f"/v2/acts/{actor}/run-sync-get-dataset-items", items, latency,
        body_includes=f'"keyword":"{keyword}","country":"{country}"')


def img(p, suffix=""):
    return f"/sandbox/intel/{p['key']}{suffix}.svg"


def daily_series(last, prev):
    """14 daily values, oldest first: previous week around `prev`, last week around `last`, deterministic ripple."""
    ripple = [0.94, 1.03, 0.98, 1.06, 0.97, 1.04, 0.98]
    a = [round(prev * r) for r in ripple]
    b = [round(last * r) for r in ripple]
    return a + b


def tiktok_item(p, market, t):
    last, prev, creators, videos, commission, engagement, price = t
    series = daily_series(last, prev)
    vids = []
    for i, (hook, caption) in enumerate(p["hooks"]):
        views = int(last * 900 / (i + 1)) + 15000
        vids.append({"id": h(p["key"], market, "v", i, n=19), "desc": caption, "hook_text": hook, "play_count": views,
                     "digg_count": int(views * engagement * 0.82), "comment_count": int(views * engagement * 0.06),
                     "share_count": int(views * engagement * 0.12), "duration": 14 + 7 * i})
    return {
        "product_id": h(p["key"], market), "title": p["titles"][LANG[market]], "cover": img(p),
        "product_url": f"https://shop.tiktok.com/view/product/{h(p['key'], market)}",
        "shop_name": p["ads"][0][1] if p["ads"] else "Evolvix Sandbox Shop", "category": "Pet Supplies" if p["niche"] == "pets" else "Kitchenware",
        "price": {"amount": price, "currency": CUR[market]}, "daily_sales": series,
        "sold_count_7d": sum(series[7:]), "sold_count_prev_7d": sum(series[:7]),
        "commission_rate": f"{round(commission * 100)}%", "creator_count": creators, "video_count": videos,
        "engagement_rate": engagement, "videos": vids,
    }


def noise_tiktok(niche, market, n):
    title, last, prev, creators, videos, commission, engagement, price = n
    series = daily_series(last, prev)
    return {"product_id": h(title, market), "title": title, "price": {"amount": price, "currency": CUR[market]},
            "daily_sales": series, "sold_count_7d": sum(series[7:]), "sold_count_prev_7d": sum(series[:7]),
            "commission_rate": f"{round(commission * 100)}%", "creator_count": creators, "video_count": videos,
            "engagement_rate": engagement, "videos": []}


def ad_id(p_key, i, c):
    return h("ad", p_key, i, c, n=16)


def graph_ad(p, i, a):
    countries, page, days, stopped, body, title, link, variants = a
    start = day(days)
    out = {"id": ad_id(p["key"], i, "eu"), "page_id": h("page", page, n=15), "page_name": page,
           "ad_creation_time": start, "ad_delivery_start_time": start,
           "ad_creative_bodies": [body], "ad_creative_link_titles": [title], "ad_creative_link_captions": [link],
           "ad_creative_link_descriptions": [p["titles"][LANG[countries[0]]]],
           "ad_snapshot_url": f"https://www.facebook.com/ads/library/?id={ad_id(p['key'], i, 'eu')}",
           "publisher_platforms": ["facebook", "instagram"], "languages": [LANG[countries[0]]],
           "eu_total_reach": 18000 * days // 7, "target_locations": [{"name": c, "excluded": False} for c in countries]}
    if stopped is not None:
        out["ad_delivery_stop_time"] = day(stopped)
    return out


def scraper_ad(p, i, a, country, variant):
    countries, page, days, stopped, body, title, link, variants = a
    start = int((TODAY - timedelta(days=days)).timestamp())
    aid = ad_id(p["key"], i, f"{country}{variant}")
    return {"adArchiveID": aid, "pageID": h("page", page, n=15), "pageName": page, "startDate": start,
            "endDate": None if stopped is None else int((TODAY - timedelta(days=stopped)).timestamp()),
            "isActive": stopped is None, "publisherPlatform": ["FACEBOOK", "INSTAGRAM"],
            "snapshot": {"body": {"text": body}, "title": title, "caption": link, "link_url": f"https://{link.lower()}/products/{p['key']}",
                         "link_description": p["titles"]["en"], "images": [{"original_image_url": img(p, "-ad")}]},
            "url": f"https://www.facebook.com/ads/library/?id={aid}"}


def factory_item(p, i, f):
    platform, tiers, moq, days, years, verified, ta, rating, oem, odm, pl, new, orders = f
    L, W, H, kg = p["dims"]
    cur = "CNY" if platform == "1688" else "USD"
    services = [s for s, on in (("OEM", oem), ("ODM", odm), ("Private label / custom logo", pl)) if on]
    item = {"product_id": h("fac", p["key"], platform, i, n=12), "title": f"{p['titles']['en']} {'OEM ' if oem else ''}Wholesale",
            "url": f"https://www.{'1688' if platform == '1688' else 'alibaba'}.com/product/{h('fac', p['key'], platform, i, n=12)}.html",
            "image": img(p), "supplier": {"name": f"{'Shenzhen' if i % 2 == 0 else 'Ningbo'} {p['key'].split('-')[0].title()} {'Pet Products' if p['niche'] == 'pets' else 'Housewares'} Co., Ltd.",
                                          "years": years, "verified": verified, "trade_assurance": ta, "rating": rating},
            "currency": cur, "incoterm": "EXW" if platform == "1688" else "FOB",
            "price_tiers": [{"min_qty": q, "price": pr} for q, pr in tiers], "moq": moq, "lead_time_days": days,
            "customization": services, "new_arrival": new, "orders_30d": orders, "origin": "CN",
            "package": {"length_cm": L, "width_cm": W, "height_cm": H, "weight_kg": kg}}
    return item


def catalog(p, m, a):
    mid, host, cur, retail, tld = MP[m]
    bsr = a[0]
    return {"asin": p["asin"], "summaries": [{"marketplaceId": mid, "brand": (p["ads"][0][1] if p["ads"] else "Evolvix Sandbox").split(" ")[0], "itemName": p["titles"][LANG[m]]}],
            "salesRanks": [{"marketplaceId": mid, "displayGroupRanks": [{"websiteDisplayGroup": "pet_products_display_on_website" if p["niche"] == "pets" else "home_display_on_website", "title": CAT[p["niche"]][m], "rank": bsr}]}],
            "images": [{"marketplaceId": mid, "images": [{"variant": "MAIN", "link": img(p), "height": 1000, "width": 1000}]}]}


def offers(p, m, a):
    mid, host, cur, retail, tld = MP[m]
    bsr, price, count, fba, is_retail = a
    money = lambda v: {"CurrencyCode": cur, "Amount": round(v, 2)}
    sellers = [retail] if is_retail else []
    sellers += [f"A{h('seller', p['key'], m, k, n=12)}" for k in range(min(count, 5) - len(sellers))]
    offs = [{"SellerId": s, "SubCondition": "new", "ListingPrice": money(price + 0.5 * k), "Shipping": money(0),
             "IsBuyBoxWinner": k == 0, "IsFulfilledByAmazon": True} for k, s in enumerate(sellers)]
    return {"payload": {"ASIN": p["asin"], "status": "Success", "ItemCondition": "New", "MarketplaceID": mid,
                        "Summary": {"TotalOfferCount": count,
                                    "LowestPrices": [{"condition": "new", "fulfillmentChannel": "Amazon", "LandedPrice": money(price - 0.5), "ListingPrice": money(price - 0.5), "Shipping": money(0)}],
                                    "BuyBoxPrices": [{"condition": "New", "LandedPrice": money(price), "ListingPrice": money(price), "Shipping": money(0)}],
                                    "SalesRankings": [{"ProductCategoryId": "pet_display_on_website", "Rank": bsr}]},
                        "Offers": offs}}


def fees(p, m, a):
    mid, host, cur, retail, tld = MP[m]
    bsr, price, count, fba, is_retail = a
    referral = round(price * 0.15, 2)
    money = lambda v: {"CurrencyCode": cur, "Amount": round(v, 2)}
    detail = lambda t, v: {"FeeType": t, "FeeAmount": money(v), "FeePromotion": money(0), "FinalFee": money(v)}
    return {"payload": {"FeesEstimateResult": {
        "Status": "Success",
        "FeesEstimateIdentifier": {"MarketplaceId": mid, "IdType": "ASIN", "IdValue": p["asin"], "IsAmazonFulfilled": True, "SellerInputIdentifier": f"intel-{p['asin']}"},
        "FeesEstimate": {"TimeOfFeesEstimation": D0, "TotalFeesEstimate": money(referral + fba),
                         "FeeDetailList": [detail("ReferralFee", referral), detail("VariableClosingFee", 0), detail("PerItemFee", 0), detail("FBAFees", fba)]},
        "Error": None}}}


def not_found(p, m):
    return {"errors": [{"code": "NotFound", "message": f"Requested item '{p['asin']}' not found in marketplace '{MP[m][0]}'."}]}


def build():
    for p in P:
        p["asin"] = asin(p["key"])

    for niche, cfg in NICHES.items():
        kw = cfg["keyword"]
        prods = [p for p in P if p["niche"] == niche]
        noise = NOISE[niche]

        # TikTok Shop (Apify) per market
        for k, market in enumerate(["US", "UK", "ES", "DE"]):
            items = [tiktok_item(p, market, p["tiktok"][market]) for p in prods if market in p["tiktok"]]
            items += [noise_tiktok(niche, market, n) for n in noise["tiktok"]] if market in ("US", "UK") else []
            items.sort(key=lambda x: -x["sold_count_7d"])
            apify("sandbox~tiktok-shop-products", kw, market, items, 2600 + 450 * k)

        # Meta Ad Library: EU through the Graph API (2 pages), US/UK through the scraper
        eu_ads = [graph_ad(p, i, a) for p in prods for i, a in enumerate(p["ads"]) if any(c in ("DE", "FR", "IT", "ES") for c in a[0])]
        for j, (page, days, body, title, link) in enumerate(noise["ads"]):
            eu_ads.append({"id": h("noise-ad", niche, j, n=16), "page_id": h("page", page, n=15), "page_name": page,
                           "ad_delivery_start_time": day(days), "ad_creative_bodies": [body], "ad_creative_link_titles": [title],
                           "ad_creative_link_captions": [link], "publisher_platforms": ["facebook"], "target_locations": [{"name": "DE"}]})
        half = (len(eu_ads) + 1) // 2
        cursor = f"QVFIU{h('cursor', niche, n=10)}"
        rec("GET", "graph.facebook.com", "/v21.0/ads_archive",
            {"data": eu_ads[:half], "paging": {"cursors": {"after": cursor}, "next": f"https://graph.facebook.com/v21.0/ads_archive?search_terms={kw.replace(' ', '+')}&ad_type=ALL&after={cursor}"}},
            880, query={"search_terms": kw, "after": None})
        rec("GET", "graph.facebook.com", "/v21.0/ads_archive", {"data": eu_ads[half:], "paging": {"cursors": {"before": cursor}}},
            910, query={"search_terms": kw, "after": cursor})
        for country in ("US", "UK"):
            items = []
            for p in prods:
                for i, a in enumerate(p["ads"]):
                    if country in a[0]:
                        items += [scraper_ad(p, i, a, country, v) for v in range(a[7])]
            if country == "US":
                for j, (page, days, body, title, link) in enumerate(noise["ads"]):
                    items.append({"adArchiveID": h("noise-ad-us", niche, j, n=16), "pageID": h("page", page, n=15), "pageName": page,
                                  "startDate": int((TODAY - timedelta(days=days)).timestamp()), "isActive": True,
                                  "snapshot": {"body": {"text": body}, "title": title, "caption": link}})
            apify("sandbox~facebook-ads-library", kw, country, items, 3700 if country == "US" else 3200)

        # Alibaba (Bright Data) and 1688 (Apify)
        snap = f"s_{niche}_{h('snap', niche, n=8)}"
        ali = [factory_item(p, i, f) for p in prods for i, f in enumerate(p["factory"]) if f[0] == "ALIBABA"]
        ali += [{"product_id": h("noise-fac", niche, j, n=12), "title": t, "supplier": {"name": "Hebei Wholesale Trading Co., Ltd.", "years": 2, "verified": False},
                 "currency": "USD", "price_tiers": [{"min_qty": moq, "price": pr}], "moq": moq, "lead_time_days": 35} for j, (t, moq, pr) in enumerate(noise["factory"])]
        rec("POST", "api.brightdata.com", "/datasets/v3/trigger", {"snapshot_id": snap}, 420,
            query={"dataset_id": "gd_sandbox_alibaba"}, body_includes=f'"keyword":"{kw}"')
        rec("GET", "api.brightdata.com", f"/datasets/v3/progress/{snap}", {"snapshot_id": snap, "dataset_id": "gd_sandbox_alibaba", "status": "ready"}, 2400)
        rec("GET", "api.brightdata.com", f"/datasets/v3/snapshot/{snap}", ali, 950)
        c1688 = [factory_item(p, i, f) for p in prods for i, f in enumerate(p["factory"]) if f[0] == "1688"]
        apify("sandbox~1688-products", kw, "CN", c1688, 3100)

        # Temu / AliExpress (Apify)
        for actor, field, lat in (("sandbox~temu-products", "temu", 2900), ("sandbox~aliexpress-products", "aliexpress", 2500)):
            items = []
            for p in prods:
                if p[field] is not None:
                    items.append({"goods_id": h(field, p["key"], n=15), "title": p["titles"]["en"], "price": {"amount": p[field], "currency": "USD"},
                                  "reviews": 120 + int(p[field] * 37), "rating": 4.4, "sold_30d": 900 + int(1000 / p[field]),
                                  "product_url": f"https://www.{field}.com/item/{h(field, p['key'], n=15)}.html", "image": img(p)})
            apify(actor, kw, "US", items, lat)

        # Walmart search
        wm = [{"itemId": h("wm", p["key"], n=10), "title": p["titles"]["en"], "brand": "Sandbox",
               "price": {"amount": p["walmart"][0], "currencyUnit": "USD"}, "customerRating": "4.4",
               "reviewsCount": p["walmart"][1], "offerCount": p["walmart"][2]} for p in prods if p["walmart"]]
        rec("GET", "marketplace.walmartapis.com", "/v3/items/walmart/search", {"items": wm}, 620, query={"query": kw})

        # SP-API: keyword search in each Amazon, and every product in every Amazon (catalog/offers/fees or 404)
        for m in MP:
            mid, host = MP[m][0], MP[m][1]
            listed = [p for p in prods if m in p["amazon"]]
            items = [catalog(p, m, p["amazon"][m]) for p in listed]
            for t, bsr in FILLERS[niche][m]:
                filler = {"key": f"filler-{niche}-{m}-{t}", "titles": {LANG[m]: t}, "niche": niche, "ads": []}
                filler["asin"] = asin(filler["key"])
                items.append({"asin": filler["asin"], "summaries": [{"marketplaceId": mid, "itemName": t}],
                              "salesRanks": [{"marketplaceId": mid, "displayGroupRanks": [{"websiteDisplayGroup": "display_on_website", "title": CAT[niche][m], "rank": bsr}]}]})
                if m == "US":
                    # US fillers can enter the top by BSR: they get offers and fees, and are not sold in Europe
                    fa = (bsr, 9.99, 6, 3.22, False)
                    rec("GET", host, f"/products/pricing/v0/items/{filler['asin']}/offers", offers(filler, m, fa), 190, query={"MarketplaceId": mid, "ItemCondition": "New"})
                    rec("POST", host, f"/products/fees/v0/items/{filler['asin']}/feesEstimate", fees(filler, m, fa), 210, body_includes=f'"MarketplaceId":"{mid}"')
                    for em in ("UK", "DE", "FR", "IT", "ES"):
                        rec("GET", MP[em][1], f"/catalog/2022-04-01/items/{filler['asin']}", not_found(filler, em), 140, query={"marketplaceIds": MP[em][0]}, status=404)
            rec("GET", host, "/catalog/2022-04-01/items", {"numberOfResults": len(items) * 37 + 113, "items": items}, 330,
                query={"keywords": kw, "marketplaceIds": mid})
            for p in prods:
                if m in p["amazon"]:
                    a = p["amazon"][m]
                    rec("GET", host, f"/catalog/2022-04-01/items/{p['asin']}", catalog(p, m, a), 160, query={"marketplaceIds": mid})
                    rec("GET", host, f"/products/pricing/v0/items/{p['asin']}/offers", offers(p, m, a), 190, query={"MarketplaceId": mid, "ItemCondition": "New"})
                    rec("POST", host, f"/products/fees/v0/items/{p['asin']}/feesEstimate", fees(p, m, a), 210, body_includes=f'"MarketplaceId":"{mid}"')
                else:
                    rec("GET", host, f"/catalog/2022-04-01/items/{p['asin']}", not_found(p, m), 140, query={"marketplaceIds": mid}, status=404)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"generatedBy": "packages/intelligence/scripts/build-intel-fixtures.py", "recordings": recs}, ensure_ascii=False, indent=1) + "\n")
    print(f"{OUT.relative_to(ROOT)}: {len(recs)} recordings")


# ─── Helium 10 exports of the pets niche ─────────────────────────────────────
def build_h10():
    pets = [p for p in P if p["niche"] == "pets" and "US" in p["amazon"]]
    header = "Display Order,Product Details,ASIN,URL,Brand,Price  $,Sales,Sales Trend (90 days) (%),Revenue,BSR,Seller Country/Region,Fees  $,Active Sellers,Ratings,Review Count,Review velocity,Buy Box,Category,Size Tier,Fulfillment,Dimensions,Weight,Creation Date,Seller Age (mo)"
    rows = [header]
    ranked = sorted(pets, key=lambda p: p["amazon"]["US"][0])
    for i, p in enumerate(ranked, 1):
        bsr, price, count, fba, retail = p["amazon"]["US"]
        sales = max(60, int(90000 / (bsr ** 0.62)))
        reviews = int(sales * 2.6)
        brand = "Amazon Basics" if retail else (p["ads"][0][1].split(" ")[0] if p["ads"] else "Generic")
        L, W, H, kg = p["dims"]
        rows.append(",".join([
            str(i), f"\"{p['titles']['en']}\"", p["asin"], f"https://www.amazon.com/dp/{p['asin']}", brand, f"{price:.2f}",
            f"\"{sales:,}\"", f"{12 - i}%", f"\"${sales * price:,.2f}\"", f"\"{bsr:,}\"", "CN", f"{price * 0.15 + fba:.2f}", str(count),
            "4.5", f"\"{reviews:,}\"", str(int(reviews / 40)), "Amazon.com" if retail else f"{brand} Store", "Pet Supplies", "Large Standard" if kg > 0.4 else "Small Standard", "FBA",
            f"{L / 2.54:.1f} x {W / 2.54:.1f} x {H / 2.54:.1f} inches", f"{kg * 2.2046:.2f} pounds", "2023-05-10", "30",
        ]))
    (H10 / "xray-pet-accessories.csv").write_text("\n".join(rows) + "\n")
    cerebro = ["Keyword Phrase,ABA Total Click Share,ABA Total Conv. Share,Keyword Sales,Cerebro IQ Score,Search Volume,Search Volume Trend,H10 PPC Sugg. Bid,H10 PPC Sugg. Min Bid,H10 PPC Sugg. Max Bid,Sponsored ASINs,Competing Products,CPR,Title Density,Amazon Recommended,Organic,Sponsored Product,Amazon Recommended Rank,Position (Rank),Ranking Competitors (count),Competitor Rank (avg)"]
    for kw, sv, bid, comp in (("self cleaning slicker brush", 41200, 1.12, 2000), ("dog brush for shedding", 68900, 1.38, 5000), ("cat water fountain", 98400, 1.64, 4000),
                              ("wireless cat fountain", 12100, 1.21, 600), ("lick mat for dogs", 52300, 0.96, 3000), ("dog paw cleaner", 33800, 0.88, 1000),
                              ("pet hair remover", 121000, 1.45, 7000), ("no pull dog harness", 89500, 1.72, 9000)):
        cerebro.append(f"{kw},22.4%,25.1%,\"{sv // 40:,}\",\"{sv // comp:,}\",\"{sv:,}\",5%,${bid:.2f},${bid * 0.66:.2f},${bid * 1.5:.2f},40,\"{comp:,}\",16,9,Yes,5,8,3,5,4,6.2")
    (H10 / "cerebro-pet-accessories.csv").write_text("\n".join(cerebro) + "\n")
    print("helium10 pets: xray + cerebro")


# ─── SVG images ──────────────────────────────────────────────────────────────
SHAPES = {
    "brush": '<rect x="300" y="380" width="400" height="190" rx="60" fill="{c}"/><rect x="470" y="560" width="60" height="260" rx="24" fill="{d}"/>'
             + "".join(f'<line x1="{330 + k * 34}" y1="380" x2="{330 + k * 34}" y2="330" stroke="#555" stroke-width="6"/>' for k in range(11)),
    "roller": '<rect x="250" y="380" width="500" height="200" rx="100" fill="{c}"/><rect x="460" y="570" width="80" height="260" rx="30" fill="{d}"/>',
    "mat": '<rect x="230" y="300" width="540" height="420" rx="70" fill="{c}"/>'
           + "".join(f'<circle cx="{300 + (k % 5) * 100}" cy="{370 + (k // 5) * 100}" r="26" fill="{{d}}"/>' for k in range(15)),
    "fountain": '<ellipse cx="500" cy="700" rx="250" ry="70" fill="{d}"/><rect x="270" y="420" width="460" height="280" rx="40" fill="{c}"/><path d="M500 420 C 480 300 440 260 420 240 M500 420 C 520 300 560 260 580 240" stroke="#7cc4ff" stroke-width="18" fill="none"/>',
    "cup": '<path d="M330 330 L670 330 L630 780 L370 780 Z" fill="{c}"/><rect x="310" y="290" width="380" height="60" rx="20" fill="{d}"/>',
    "collar": '<circle cx="500" cy="520" r="230" fill="none" stroke="{c}" stroke-width="60"/><rect x="430" y="690" width="140" height="110" rx="20" fill="{d}"/>',
    "feather": '<line x1="300" y1="780" x2="640" y2="300" stroke="{d}" stroke-width="16"/><path d="M640 300 C 760 260 760 420 640 470 C 600 400 600 340 640 300 Z" fill="{c}"/>',
    "harness": '<path d="M300 400 Q500 300 700 400 L680 640 Q500 720 320 640 Z" fill="{c}"/><rect x="460" y="340" width="80" height="60" rx="14" fill="{d}"/>',
    "bottle": '<rect x="400" y="380" width="200" height="420" rx="40" fill="{c}" opacity="0.85"/><rect x="440" y="280" width="120" height="110" rx="16" fill="{d}"/>',
    "box": '<rect x="260" y="360" width="480" height="380" rx="40" fill="{c}"/><rect x="300" y="300" width="400" height="70" rx="20" fill="{d}"/>',
    "bag": '<rect x="300" y="330" width="400" height="460" rx="50" fill="{c}" opacity="0.8"/><rect x="300" y="330" width="400" height="50" rx="20" fill="{d}"/>',
    "scale": '<rect x="250" y="560" width="500" height="140" rx="30" fill="{c}"/><rect x="420" y="600" width="160" height="60" rx="10" fill="{d}"/>',
}


def darker(hexc):
    r, g, b = (int(hexc[i:i + 2], 16) for i in (1, 3, 5))
    return "#%02x%02x%02x" % (int(r * 0.6), int(g * 0.6), int(b * 0.6))


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build_images():
    IMG.mkdir(parents=True, exist_ok=True)
    for p in P:
        c, d = p["color"], darker(p["color"])
        shape = SHAPES[p["shape"]].replace("{c}", c).replace("{d}", d)
        name = p["titles"]["en"].split(",")[0]
        photo = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000">'
                 f'<rect width="1000" height="1000" fill="#f8fafc"/><circle cx="500" cy="520" r="380" fill="{c}" opacity="0.12"/>{shape}'
                 f'<text x="500" y="920" font-family="Helvetica, Arial, sans-serif" font-size="38" text-anchor="middle" fill="#334155">{esc(name[:46])}</text>'
                 f'<text x="40" y="60" font-family="Helvetica, Arial, sans-serif" font-size="24" fill="#94a3b8">SANDBOX</text></svg>\n')
        (IMG / f"{p['key']}.svg").write_text(photo)
        headline = p["ads"][0][5] if p["ads"] else name
        hook = p["hooks"][0][0] if p["hooks"] else ""
        ad = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000">'
              f'<rect width="1000" height="1000" fill="{d}"/><g transform="translate(150 140) scale(0.7)">{shape}</g>'
              f'<rect x="0" y="0" width="1000" height="130" fill="#000" opacity="0.35"/>'
              f'<text x="500" y="85" font-family="Helvetica, Arial, sans-serif" font-size="46" font-weight="700" text-anchor="middle" fill="#fff">{esc(headline[:34])}</text>'
              f'<rect x="60" y="820" width="880" height="120" rx="24" fill="#fff"/>'
              f'<text x="500" y="895" font-family="Helvetica, Arial, sans-serif" font-size="32" text-anchor="middle" fill="#111">{esc(hook[:52])}</text></svg>\n')
        (IMG / f"{p['key']}-ad.svg").write_text(ad)
    print(f"{len(P) * 2} SVG en {IMG.relative_to(ROOT)}")


if __name__ == "__main__":
    build()
    build_h10()
    build_images()
