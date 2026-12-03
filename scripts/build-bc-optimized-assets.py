"""Publish validated BC optimizations without modifying source datasets."""
import gzip
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
SPECIES = ['alaskan_moose_nw-harvest-context.geojson', 'burnt-pine-context.geojson', 'dall-tatshenshini-context.geojson', 'harvest-context-elk.geojson', 'harvest-context-moose.geojson', 'harvest-context-mountain_goat.geojson', 'harvest-context-mule_deer.geojson', 'harvest-context-white_tailed_deer.geojson', 'harvest-gap-elk.geojson', 'harvest-gap-mountain_goat.geojson', 'hay-river-bison-context.geojson', 'moose-724-survey-context.geojson', 'moose-revelstoke-2025-context.geojson', 'rocky-elk-excluded-regions.geojson', 'roosevelt-elk-harvest-context.geojson', 'roosevelt-island-range-context.geojson', 'shiras_moose_flathead-harvest-context.geojson', 'sitka-blacktail-haida.geojson', 'wood-bison-herds.geojson']
def read(path):
    return json.loads(path.read_text(encoding="utf-8"))

def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(compact(value))

source = read(ROOT / "leh_zones.json")
assert set(source) == {"zones", "mu_index"}
zones, index = source["zones"], source["mu_index"]
assert all(re.match(r"^[1-8]-", mu) for mu in index)
assert set(zones) == {z for ids in index.values() for z in ids}, "Unindexed zones require review"
merged = {"zones": {}, "mu_index": {}}
for region in range(1, 9):
    regional_index = {mu: ids for mu, ids in index.items() if mu.startswith(f"{region}-")}
    ids = {z for group in regional_index.values() for z in group}
    part = {"zones": {z: value for z, value in zones.items() if z in ids}, "mu_index": regional_index}
    write(SITE / "bc-leh-regions" / f"region-{region}.json", part)
    loaded = read(SITE / "bc-leh-regions" / f"region-{region}.json")
    assert loaded == part
    merged["zones"].update(loaded["zones"])
    merged["mu_index"].update(loaded["mu_index"])
assert merged == source, "LEH reconstruction mismatch"
# Preserve the legacy province-wide file for consumers requiring spatial overlap.
assert read(SITE / "leh_zones.json") == source
for name in ("draws.json", "writeups.json", "species-map/data/bc-sheep-age-ci-2022-2025.json"):
    path = SITE / name
    if not path.exists():
        continue
    old = read(path)
    if len(compact(old)) < path.stat().st_size:
        write(path, old)
    assert read(path) == old

def rounded(value):
    if isinstance(value, list):
        return [rounded(v) for v in value]
    if isinstance(value, float):
        return round(value, 7)
    return value

for name in SPECIES:
    path = SITE / "species-map" / "data" / name
    old = read(path)
    candidate = read(path)
    for feature in candidate["features"]:
        geom = feature["geometry"]
        assert "coordinates" in geom, name
        geom["coordinates"] = rounded(geom["coordinates"])
    # Only coordinates may change, by at most half a 10-millionth of a degree.
    def check(a, b):
        if isinstance(a, list):
            assert len(a) == len(b)
            for x, y in zip(a, b):
                check(x, y)
        else:
            assert abs(a-b) <= 0.000000050001
    for a, b in zip(old["features"], candidate["features"]):
        assert a["properties"] == b["properties"]
        assert a["geometry"]["type"] == b["geometry"]["type"]
        check(a["geometry"]["coordinates"], b["geometry"]["coordinates"])
    raw = compact(candidate)
    if len(gzip.compress(raw)) < len(gzip.compress(path.read_bytes())):
        path.write_bytes(raw)
    assert read(path) in (old, candidate)
print(f"BC optimized assets: {len(zones)} zones, {len(index)} WMUs, {len(SPECIES)} audited species layers; exact LEH reconstruction.")
