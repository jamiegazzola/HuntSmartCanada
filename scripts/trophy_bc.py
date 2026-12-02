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
import math

import openpyxl


SOURCE_URL = "https://catalogue.data.gov.bc.ca/dataset/compulsory-inspection-data-1900-to-2023-24"
SOURCE_SHA256 = "7b2c0eda9da6ac11baeda2989852d4746703ca85893fd320f2e07b9ddbc20514"
DEFINITIONS_SHA256 = "297eded547364d6f738676d2cee801f210dd4ba39f3142a7116f609875cc75d6"
ROOT = Path(__file__).resolve().parents[1]
METRICS = {
    "ageYears": ["Age", "years"],
    "tipSpreadMm": ["Antler tip spread", "mm"],
    "totalAntlerPoints": ["Total antler points", "points"],
    "totalBrowTines": ["Total brow tines", "tines"],
    "skullCombinedMm": ["Combined skull length and width", "mm"],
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


def geography():
    prefix = "const BC_WMU_GEOJSON = "
    asset = (ROOT / "bc-wmu-geojson.js").read_text().strip()
    if not asset.startswith(prefix):
        raise ValueError("BC WMU geometry declaration changed")
    geom = json.loads(asset[len(prefix):].removesuffix(";"))
    wmus = {f["properties"]["WMUNIT_NUM"] for f in geom["features"]}
    zones = set()
    for filename in ("leh_zones.json", "leh_sheep_zones.json"):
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


def measurements(r, old, audit=None):
    values = {"ageYears": measured_age(r, old)}
    if old and r["Species"] in CARNIVORES:
        # Old CI defines skull dimensions in mm. Some historical ungulate rows
        # contain unrelated single-digit entries under the same headings.
        for field, key in (("Skull Length", "skullLengthMm"), ("Skull Width", "skullWidthMm")):
            value = r[field]
            if isinstance(value, (float, int)) and value >= 50:
                values[key] = value
    if "skullLengthMm" in values and "skullWidthMm" in values:
        values["skullCombinedMm"] = values["skullLengthMm"] + values["skullWidthMm"]
    if not old and r["Species"] == "MOOS":
        # Inferred mm convention; reject suspect observations, never rescale them.
        raw = r.get("Tip Spread")
        if raw is not None and raw != "":
            valid = type(raw) in (int, float) and math.isfinite(raw) and 250 <= raw <= 2000
            if valid:
                values["tipSpreadMm"] = raw
            if audit is not None:
                audit["mooseTipSpreadAccepted" if valid else "mooseTipSpreadExcluded"] += 1
    if not old and r["Species"] in ("CARI", "ELK", "MOOS"):
        for side, label in (("Left", "left"), ("Right", "right")):
            total, brow = r[f"Total Tine Points {side}"], r[f"Brow Tines {side}"]
            if isinstance(total, int) and total >= 0:
                values[f"{label}AntlerPoints"] = total
            if isinstance(brow, int) and brow >= 0 and (total is None or brow <= total):
                values[f"{label}BrowTines"] = brow
    for left, right, total in (("leftAntlerPoints", "rightAntlerPoints", "totalAntlerPoints"), ("leftBrowTines", "rightBrowTines", "totalBrowTines")):
        if left in values and right in values:
            values[total] = values[left] + values[right]
    return {key: value for key, value in values.items() if value is not None}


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
                area = str(r["LEH Hunt Area"] or "").strip().upper()
                zone = None
                if wmu and re.fullmatch(rf"{unit}[A-Z]", area) and (old or r["LEH Flag"] == 1):
                    candidate = wmu + area[-1]
                    if (ZONE_TAXON.get(species, species.upper()), candidate) in zones:
                        zone = candidate
                audit[sheet_name] += 1
                yield {
                    "province": "BC", "species": species, "subspecies": subspecies, "wmu": wmu, "zone": zone,
                    "date": dt.isoformat() if isinstance(dt, date) else None,
                    "year": year, "metrics": measurements(r, old, audit),
                }
    finally:
        wb.close()
