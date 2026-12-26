#!/usr/bin/env bash
# Packages the Alberta layers from scripts/build_alberta_layers.py into vector tilesets (MBTiles) for Mapbox GL JS v3.
#   ab_wmus.mbtiles          source-layer "ab_wmus"          (feature_type boundary | label)
#   ab_distribution.mbtiles  source-layer "ab_distribution"  (species, suitability_score, density_tier, unit_id)
# Local only: uploading to Mapbox Studio publishes the data, so that is a separate, deliberate step.
# Needs tippecanoe >= 2 (built from https://github.com/felt/tippecanoe into ~/.local/bin on this Mac).
# Prints each tileset's zoom range: pass it to AB_TILE_ZOOMS / albertaSources() when serving {z}/{x}/{y} templates.
# Usage: scripts/generate_ab_tiles.sh [input_dir] [output_dir]
set -euo pipefail
cd "$(dirname "$0")/.."
IN="${1:-data/processed/alberta}"
OUT="${2:-$IN/tiles}"
TC="$(command -v tippecanoe || echo "$HOME/.local/bin/tippecanoe")"
[ -x "$TC" ] || { echo "tippecanoe not found (see header)"; exit 1; }
mkdir -p "$OUT"

[ -f "$IN/ab_wmus.geojson" ] || { echo "missing $IN/ab_wmus.geojson: run scripts/build_alberta_layers.py first"; exit 1; }
"$TC" --force --quiet -o "$OUT/ab_wmus.mbtiles" -l ab_wmus -n "Alberta WMUs" \
  -A "Wildlife Management Units: Government of Alberta" \
  -zg --drop-densest-as-needed --coalesce-densest-as-needed \
  "$IN/ab_wmus.geojson"
zr() { command -v sqlite3 >/dev/null && echo " zoom $(sqlite3 "$1" "select value from metadata where name='minzoom'")-$(sqlite3 "$1" "select value from metadata where name='maxzoom'")"; }
echo "wrote $OUT/ab_wmus.mbtiles ($(du -h "$OUT/ab_wmus.mbtiles" | cut -f1))$(zr "$OUT/ab_wmus.mbtiles")"

if [ -f "$IN/ab_species_distribution.geojson" ]; then
  # no feature dropping: every habitat polygon is kept at every zoom (accuracy over tile size)
  "$TC" --force --quiet -o "$OUT/ab_distribution.mbtiles" -l ab_distribution -n "Alberta species distribution (ABMI relative abundance)" \
    -A "Species models: Alberta Biodiversity Monitoring Institute (abmi.ca)" \
    --minimum-zoom=4 --maximum-zoom=12 --simplification=4 --detect-shared-borders \
    "$IN/ab_species_distribution.geojson"
  echo "wrote $OUT/ab_distribution.mbtiles ($(du -h "$OUT/ab_distribution.mbtiles" | cut -f1))$(zr "$OUT/ab_distribution.mbtiles")"
else
  echo "no ab_species_distribution.geojson yet (add ABMI rasters to data/raw/abmi/): distribution tiles skipped"
fi
