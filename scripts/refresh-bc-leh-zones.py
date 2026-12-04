"""Refresh current BC LEH geometry from the official WFS, retaining unchanged assets.

Inputs: complete attribute snapshot and EPSG:4326 geometry for new/changed IDs.
Only matching official hunt area identifiers may anchor lettered draw zones.
Run with shapely installed; see source-data/bc-harvest/leh-zone-provenance.json.
"""
import collections
import hashlib
import json
import re
import sys
from pathlib import Path

from shapely.geometry import shape, mapping

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "leh_zones.json"
ATTR, GEOM = map(Path, sys.argv[1:3])
attributes = json.loads(ATTR.read_text())
features = attributes["features"]
assert attributes["numberMatched"] == len(features)
old = json.loads(SOURCE.read_text())["zones"]
new_geometry = {f["properties"]["LIMITED_ENTRY_HUNTING_ZONE"]: f for f in json.loads(GEOM.read_text())["features"]}
zones, index = {}, collections.defaultdict(list)
for feature in features:
    p = feature["properties"]
    key, area = p["LIMITED_ENTRY_HUNTING_ZONE"], str(p["LEH_HUNT_AREA_ID"])
    assert key not in zones and re.fullmatch(r"[1-8]\d{2}[A-Z]?", area), (key, area)
    mu = area[0] + "-" + area[1:3]
    mus = re.findall(r"[1-8]-\d{1,2}", p["MANAGEMENT_UNITS"])
    assert any(int(m.split("-")[0]) == int(mu[0]) and int(m.split("-")[1]) == int(mu[2:]) for m in mus), (key, mu, mus)
    if key in new_geometry:
        f = new_geometry[key]
        assert f["properties"]["LEHZ_SYSID"] == p["LEHZ_SYSID"]
        g = shape(f["geometry"])
        assert not g.is_empty and g.geom_type in ("Polygon", "MultiPolygon")
        assert -140 < g.bounds[0] < g.bounds[2] < -110 and 47 < g.bounds[1] < g.bounds[3] < 62
        simplified = g.simplify(0.0005, preserve_topology=True)
        if not simplified.is_valid or simplified.is_empty or abs(simplified.area - g.area) > g.area * 0.01:
            simplified = g
        geometry = mapping(simplified)
    else:
        assert key in old, key
        geometry = old[key]["g"]
    zones[key] = dict(mu=mu, mus=mus, zt=p["LTD_ENTRY_HUNTING_ZONE_TYPE"], lb=p["LTD_ENTRY_HUNTING_ZONE_LABEL"], hunt_area_id=area, g=geometry)
    for unit in set(mus + [mu]):
        region, number = unit.split("-")
        for variant in {f"{region}-{int(number)}", f"{region}-{int(number):02}"}:
            index[variant].append(key)
SOURCE.write_text(json.dumps(dict(zones=zones, mu_index=dict(index)), separators=(",", ":"))+"\n")
provenance = dict(source="https://openmaps.gov.bc.ca/geo/pub/WHSE_WILDLIFE_MANAGEMENT.WAA_LTD_HNT_ZONE_CURR_YEAR_SVW/ows",
    layer="pub:WHSE_WILDLIFE_MANAGEMENT.WAA_LTD_HNT_ZONE_CURR_YEAR_SVW", retrieved="2026-12-03",
    current_features=len(zones), new_features=sorted(set(zones)-set(old)), retired_features=sorted(set(old)-set(zones)),
    refreshed_geometry=sorted(new_geometry), attributes_sha256=hashlib.sha256(ATTR.read_bytes()).hexdigest(),
    geometry_sha256=hashlib.sha256(GEOM.read_bytes()).hexdigest(), geometry_crs="EPSG:4326",
    simplification="0.0005 degrees topology preserving, with full geometry fallback if area differs by more than 1% or simplified geometry invalid. Unchanged geometry retained. Map illustration, not a legal boundary determination.")
(ROOT / "source-data/bc-harvest/leh-zone-provenance.json").write_text(json.dumps(provenance,indent=2)+"\n")
print(len(zones), "zones;",len(new_geometry),"refreshed geometries")
