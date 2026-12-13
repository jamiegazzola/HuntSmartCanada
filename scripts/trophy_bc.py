"""Normalize the provincial Old CI and WILD hunter-kill inspection worksheets.

Each yielded object is one inspection, across all residencies and animal classes.
The workbook and its definitions are version-pinned. Registration identifiers are
used only to reconcile duplicate records inside each inspection system.
"""
from collections import Counter
from datetime import date, datetime
from hashlib import sha256
import json
from pathlib import Path
import re

import openpyxl


SOURCE_URL = "https://catalogue.data.gov.bc.ca/dataset/compulsory-inspection-data-1900-to-2023-24"
SOURCE_SHA256 = "7b2c0eda9da6ac11baeda2989852d4746703ca85893fd320f2e07b9ddbc20514"
DEFINITIONS_SHA256 = "297eded547364d6f738676d2cee801f210dd4ba39f3142a7116f609875cc75d6"
ROOT = Path(__file__).resolve().parents[1]
METRICS = {
    "ageYears": ["Age", "years"],
    "combinedAntlerPoints": ["Combined antler points", "points"],
    "combinedBrowTines": ["Combined brow tines", "tines"],
    "combinedSkullMm": ["Combined skull length and width", "mm"],
    "tipSpreadIn": ["Antler tip spread", "in"],
    "skullLengthMm": ["Skull length", "mm"],
    "skullWidthMm": ["Skull width", "mm"],
    "leftAntlerPoints": ["Left antler points", "points"],
    "rightAntlerPoints": ["Right antler points", "points"],
    "leftBrowTines": ["Left brow tines", "tines"],
    "rightBrowTines": ["Right brow tines", "tines"],
}
SPECIES = {
    "GOAT": "Mountain Goat", "CARI": "Caribou", "MOOS": "Moose",
    "ELK": "Elk", "BEAB": "Black Bear", "BEAG": "Grizzly Bear",
    "COUG": "Cougar", "WOLF": "Wolf", "BOBC": "Bobcat", "LYNX": "Lynx",
    "WOLV": "Wolverine", "BISO": "Bison", "DEMU": "Mule Deer", "TURK": "Turkey",
    "SHEE": "Mountain Sheep", "SHES": "Thinhorn Sheep", "SHED": "Thinhorn Sheep",
    "SHER": "Bighorn Sheep", "SHEC": "Bighorn Sheep",
}
SHEEP_SUBTYPES = {"SHES": "Stone Sheep", "SHED": "Dall Sheep", "SHEC": "California Bighorn Sheep", "SHER": "Rocky Mountain Bighorn Sheep"}
WILD_SUBTYPES = {"Stone Sheep": "Stone Sheep", "Dall Sheep": "Dall Sheep", "California Bighorn": "California Bighorn Sheep", "Rocky Mtn Bighorn": "Rocky Mountain Bighorn Sheep"}
WILD_SHEEP = {
    "California Bighorn": "Bighorn Sheep", "Rocky Mtn Bighorn": "Bighorn Sheep",
    "Stone Sheep": "Thinhorn Sheep", "Dall Sheep": "Thinhorn Sheep",
}
ZONE_TAXON = {
    "Roosevelt Elk": "ELK", "Rocky Mountain Elk": "ELK",
    "Bighorn Sheep": "MOUNTAIN SHEEP", "Thinhorn Sheep": "MOUNTAIN SHEEP",
}
CARNIVORES = {"BEAB", "BEAG", "COUG", "WOLF", "BOBC", "LYNX", "WOLV"}
SHEEP_INFERENCE = json.loads((ROOT / "source-data/bc-harvest/sheep-inference.json").read_text())["units"]


def geography():
    prefix = "const BC_WMU_GEOJSON = "
    asset = (ROOT / "bc-wmu-geojson.js").read_text().strip()
    if not asset.startswith(prefix):
        raise ValueError("BC WMU geometry declaration changed")
    geom = json.loads(asset[len(prefix):].removesuffix(";"))
    wmus = {f["properties"]["WMUNIT_NUM"] for f in geom["features"]}
    zones = set()
    for filename in ("source-data/bc-harvest/historical-leh-reporting-registry.json", "leh_sheep_zones.json"):
        data = json.loads((ROOT / filename).read_text())
        for key, feature in data.get("zones", data).items():
            parsed = re.fullmatch(r"[A-Z]+_(\d)-(\d+)([A-Z])", key)
            if parsed:
                region, unit, suffix = parsed.groups()
                zones.add((feature["zt"], f"{region}-{int(unit)}{suffix}"))
    return wmus, zones


def numeric_age(value):
    # 66, 77, 88 and 99 are class/unknown codes, not individual ages.
    if isinstance(value, (int, float)) and 0 <= value < 66:
        return value
    return None


def measured_age(r, old):
    fields = ("Tooth Age",) if old else ("Tooth - I1", "Tooth - I2", "Tooth - I3", "Tooth PM")
    # Discordant teeth do not establish a single age for this animal.
    teeth = {value for field in fields if (value := numeric_age(r.get(field))) is not None}
    if teeth:
        return teeth.pop() if len(teeth) == 1 else None
    fallback = ("Wear/Stain Age", "Other Age") if old else ("Wear - Staining - Eruption",)
    return next((value for field in fallback if (value := numeric_age(r.get(field))) is not None), None)


def measurements(r, old):
    values = {"ageYears": measured_age(r, old)}
    if old and r["Species"] in CARNIVORES:
        # Old CI defines skull dimensions in mm. Some historical ungulate rows
        # contain unrelated single-digit entries under the same headings.
        for field, key in (("Skull Length", "skullLengthMm"), ("Skull Width", "skullWidthMm")):
            value = r[field]
            if isinstance(value, (float, int)) and value >= 50:
                values[key] = value
    if not old and r["Species"] in ("CARI", "ELK", "MOOS"):
        for side, label in (("Left", "left"), ("Right", "right")):
            total, brow = r[f"Total Tine Points {side}"], r[f"Brow Tines {side}"]
            if isinstance(total, int) and total >= 0:
                values[f"{label}AntlerPoints"] = total
            if isinstance(brow, int) and brow >= 0 and (total is None or brow <= total):
                values[f"{label}BrowTines"] = brow
    for first, second, combined in (("leftAntlerPoints", "rightAntlerPoints", "combinedAntlerPoints"), ("leftBrowTines", "rightBrowTines", "combinedBrowTines"), ("skullLengthMm", "skullWidthMm", "combinedSkullMm")):
        if first in values and second in values:
            values[combined] = values[first] + values[second]
    if not old and r["Species"] in ("CARI", "ELK", "MOOS"):
        spread = r.get("Tip Spread")
        if isinstance(spread, (int, float)) and spread > 0:
            # Display in inches using the working assumption that source values are mm.
            # The pinned original workbook remains unchanged; do not round before aggregation.
            values["tipSpreadIn"] = spread / 25.4
    return {key: value for key, value in values.items() if value is not None}


def reporting_region(r, wmu):
    raw = str(r.get("Region") or "").upper()
    if re.fullmatch(r"[1-8]", raw) and raw == "7":
        sub = str(r.get("Sub Region") or "").upper()
        if sub in ("A", "B"):
            raw += sub
    if not re.fullmatch(r"(?:[1-8]|7[AB])", raw):
        return wmu[0] if wmu else None
    if wmu and wmu[0] != raw[0]:
        # Conflicting geographic fields cannot establish a reporting region.
        return None
    return raw


def animal_sex(r, old):
    if old:
        return {"M": "male", "F": "female"}.get(r.get("Sex"), "unknown")
    cls = str(r.get("Animal Class") or "").lower()
    if re.search(r"\b(female|nanny|cow|ewe)\b", cls):
        return "female"
    if re.search(r"\b(male|billy|bull|ram)\b", cls):
        return "male"
    return "unknown"


def read_bc(workbook_path, audit=None):
    """Yield records with current WMU/zone keys when exact source codes match."""
    path = Path(workbook_path)
    if sha256(path.read_bytes()).hexdigest() != SOURCE_SHA256:
        raise ValueError("BC inspection workbook changed; review source schema and field definitions")
    audit = Counter() if audit is None else audit
    units, zones = geography()
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        for sheet_name in ("Old CI System", "WILD CI System"):
            old = sheet_name == "Old CI System"
            rows = iter(wb[sheet_name].values)
            headers = next(rows)
            records = {}
            for row in rows:
                identifier = row[0]
                if identifier in (None, ""):
                    continue
                if identifier in records:
                    if records[identifier] == row:
                        audit["identicalDuplicates"] += 1
                    else:
                        records[identifier] = None
                        audit["conflictingDuplicates"] += 1
                else:
                    records[identifier] = row
            for row in records.values():
                if row is None:
                    continue
                r = dict(zip(headers, row))
                if r["Kill Type" if old else "WILD Kill Code"] != ("hunter kill" if old else "Hunter Kill"):
                    continue
                species = SPECIES.get(r["Species"])
                if not species:
                    audit["missingSpecies"] += 1
                    continue
                if not old and r["Species"] == "SHEE":
                    species = WILD_SHEEP.get(r["Sheep Sub-Species"], species)
                if not old and r["Species"] == "ELK":
                    subtype = r["Elk Sub-Species"]
                    if subtype in ("Roosevelt", "Rocky Mountain"):
                        species = f"{subtype} Elk"
                subspecies = SHEEP_SUBTYPES.get(r["Species"]) if old else WILD_SUBTYPES.get(r.get("Sheep Sub-Species"))
                dt = r["Kill Date"]
                if isinstance(dt, datetime):
                    dt = dt.date()
                year = dt.year if isinstance(dt, date) else None
                if not year:
                    # Preserve the calendar year when the day/month is malformed.
                    # A WILD licence year spans two calendar years and cannot substitute.
                    digits = str(dt)
                    if re.fullmatch(r"(19|20)\d{6}", digits):
                        year = int(digits[:4])
                        try:
                            dt = datetime.strptime(digits, "%Y%m%d").date()
                        except ValueError:
                            dt = None
                if not year:
                    audit["missingHarvestYear"] += 1
                    continue
                unit = str(r["WMU"])
                wmu = f"{unit[0]}-{int(unit[1:])}" if re.fullmatch(r"[1-8]\d\d", unit) else None
                if wmu not in units:
                    wmu = None
                    audit["unmappedWmu"] += 1
                region = reporting_region(r, wmu)
                # Keep the source "Elk" series intact; inferred subspecies
                # are an additional view, not new independent observations.
                # Region 2 includes interior/hybrid herds, so restrict the
                # inference to reviewed coastal Roosevelt hunt WMUs.
                if species == "Elk" and region:
                    if region[0] in "345678":
                        subspecies = "Rocky Mountain Elk"
                    elif (region == "1" and wmu and wmu.startswith("1-")) or (
                        region == "2" and wmu in {"2-5", "2-6", "2-8", "2-12", "2-14", "2-15"}
                    ):
                        subspecies = "Roosevelt Elk"
                inferred_taxa = []
                if species == "Mountain Sheep" and wmu and region and region[0] == wmu[0]:
                    inferred_taxa = SHEEP_INFERENCE.get(wmu, [])
                area = str(r["LEH Hunt Area"] or "").strip().upper()
                zone = None
                if wmu and re.fullmatch(rf"{unit}[A-Z]", area) and (old or r["LEH Flag"] == 1):
                    candidate = wmu + area[-1]
                    if (ZONE_TAXON.get(species, species.upper()), candidate) in zones:
                        zone = candidate
                audit[sheet_name] += 1
                yield {
                    "province": "BC", "species": species, "subspecies": subspecies, "inferred_taxa": inferred_taxa, "wmu": wmu, "zone": zone,
                    "date": dt.isoformat() if isinstance(dt, date) and dt.year != 1900 else None,
                    "region": region, "sex": animal_sex(r, old),
                    "year": year, "metrics": measurements(r, old),
                }
    finally:
        wb.close()
