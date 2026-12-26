#!/usr/bin/env python3
"""Yukon mapped key-area coverage grid (Model B) for the Hunt Map and Species Map.

Input (no new estimation here):
  source-data/yukon/yt-coverage-grid.json  precomputed 10 km grid from the heatmap prototype
                                           (~/Developer/HuntSmart-Yukon-heatmap-prototype, build_wka_heatmaps.py)
  source-data/yukon/yt-species/*.json      Government of Yukon Wildlife Key Areas 250k (scripts/build-yt-species.py)
  source-data/yukon/yt-zones.json          GMS zone mask used to clip boundary cells (same as the prototype)
  source-data/yukon/yt-subzones.json       GMS subzones, to tag each cell with the subzones it falls in

Metric: Model B, mapped key-area coverage = 100 x (union of eligible key-area polygons inside the cell) / (clipped cell area).
Mineral-lick records are excluded. It is a share of each cell covered by mapped key areas, not animal abundance,
density or habitat suitability. Cells with no mapped key area are left out (shown unshaded), never treated as "no animals".

Checks before writing:
  * each species file's SHA-256 equals the hash the grid was built from (otherwise the grid is stale: stop);
  * every cell is re-derived from (col,row) and clipped to the mask; the clipped-cell count must match the grid's;
  * an independent recomputation of coverage (all seasons + 4 seasons) for a sample of cells per species must match.

Output: source-data/yukon/yt-coverage.json (GeoJSON, WGS84). scripts/refresh-local-gos.cjs hashes it into site/yt-gos/.
Run: python -I scripts/build-yt-coverage.py  (needs shapely 2, pyproj)
"""
import json, hashlib, random, sys
from pathlib import Path
import shapely
from shapely.geometry import shape, box, mapping
from shapely.ops import transform
from shapely.strtree import STRtree
from pyproj import Transformer

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'source-data' / 'yukon'
grid = json.loads((SRC / 'yt-coverage-grid.json').read_text())
G = grid['grid']
STEP = G['km'] * 1000
assert G['crs'] == 'EPSG:3578'
to_alb = Transformer.from_crs(4326, 3578, always_xy=True).transform
to_ll = Transformer.from_crs(3578, 4326, always_xy=True).transform
geo = lambda f: shapely.make_valid(transform(to_alb, shape(f['geometry'])))

KEYS = {'sheep': 's', 'moose': 'm', 'caribou': 'c'}
SEASONS = ['winter', 'spring', 'summer', 'fall']

# 1. the grid must have been built from the exact files we ship
for k in KEYS:
    h = hashlib.sha256((SRC / 'yt-species' / (k + '.json')).read_bytes()).hexdigest()
    if h != grid['species'][k]['stats']['sha256']:
        sys.exit(f'{k}: yt-species/{k}.json changed since the coverage grid was built; rebuild the grid first')

# 2. cells, clipped to the zone mask exactly like the prototype
territory = shapely.union_all([geo(f) for f in json.loads((SRC / 'yt-zones.json').read_text())['features']])
subs = [(f['properties']['gms'], geo(f)) for f in json.loads((SRC / 'yt-subzones.json').read_text())['features']]
stree = STRtree([g for _, g in subs])
cell_geom = {}
def cell(c, r):
    key = (c, r)
    if key not in cell_geom:
        g = box(G['x0'] + c * STEP, G['y0'] + r * STEP, G['x0'] + (c + 1) * STEP, G['y0'] + (r + 1) * STEP)
        cell_geom[key] = territory.intersection(g)
    return cell_geom[key]

n_cells = 0
for r in range(G['ny']):
    for c in range(G['nx']):
        b = box(G['x0'] + c * STEP, G['y0'] + r * STEP, G['x0'] + (c + 1) * STEP, G['y0'] + (r + 1) * STEP)
        if territory.intersects(b) and territory.intersection(b).area > 1e-4: n_cells += 1
assert n_cells == G['cells'], f'clipped cell count {n_cells} != grid {G["cells"]}'

# 3. independent recomputation for a sample of cells per species (union of lick-free polygons / clipped cell area)
random.seed(3578)
for k in KEYS:
    feats = [f for f in json.loads((SRC / 'yt-species' / (k + '.json')).read_text())['features']
             if not f['properties'].get('lick') and 'lick' not in f['properties'].get('uses', []) and f['properties'].get('use') != 'lick']
    gs = [geo(f) for f in feats]; ss = [set(f['properties']['seasons']) for f in feats]
    t = STRtree(gs)
    rows = grid['species'][k]['rows']
    sample = random.sample(rows, min(80, len(rows))) + sorted(rows, key=lambda x: -x[3])[:10]
    worst = 0
    for row in sample:
        cg = cell(row[0], row[1]); parts = []
        for i in t.query(cg, predicate='intersects'):
            ig = cg.intersection(gs[i])
            if ig.area > 1.: parts.append((ig, ss[i]))
        cov = lambda xs: min(100, round(100 * shapely.union_all([x[0] for x in xs]).area / cg.area, 2)) if xs else 0
        mine = [cov(parts)] + [cov([p for p in parts if s in p[1] or 'year' in p[1]]) for s in SEASONS]
        theirs = [row[3], row[6], row[8], row[10], row[12]]
        worst = max(worst, max(abs(a - b) for a, b in zip(mine, theirs)))
    assert worst <= 0.02, f'{k}: recomputed coverage differs from the grid by {worst} points'
    print(f'{k:8} {len(rows):5} cells  sample of {len(sample)} re-derived, max difference {worst:.2f} points')

# 4. GeoJSON: one feature per cell with any coverage for any species; s0..s4 / m0..m4 / c0..c4 = all, winter, spring, summer, fall (%)
vals = {}
for k, p in KEYS.items():
    for row in grid['species'][k]['rows']:
        v = [row[3], row[6], row[8], row[10], row[12]]
        if any(x > 0 for x in v):
            d = vals.setdefault((row[0], row[1]), {})
            for i, x in enumerate(v):
                if x > 0: d[p + str(i)] = x
def rnd(geom):
    return json.loads(json.dumps(mapping(geom)), parse_float=lambda s: round(float(s), 4))
features = []
for (c, r), props in sorted(vals.items()):
    cg = cell(c, r)
    full = abs(cg.area - STEP * STEP) < 1
    # subzones holding a real part of the cell (edge slivers under 2% of the cell ignored)
    gms = sorted(subs[i][0] for i in stree.query(cg, predicate='intersects') if cg.intersection(subs[i][1]).area > 0.02 * cg.area)
    ll = transform(to_ll, cg if full else cg.simplify(400, preserve_topology=True))
    features.append({'type': 'Feature', 'id': c * 1000 + r, 'geometry': rnd(ll),
                     'properties': {'cell': f'{c},{r}', 'g': ',' + ','.join(gms) + ',', **props}})
out = {'type': 'FeatureCollection',
       'metric': 'Mapped key-area coverage (%) of each 10 km grid cell (EPSG:3578), mineral licks excluded. Not abundance, density or habitat suitability.',
       'bins': {'low': [0, 25], 'mid': [25, 60], 'high': [60, 100]},
       'species': {k: {'prefix': p, **{x: grid['species'][k]['stats'][x] for x in ('eligibleRecords', 'excludedLicks', 'modifiedRange', 'mappedCells', 'seasonalCells', 'unionAreaKm2', 'sha256')}} for k, p in KEYS.items()},
       'source': grid['source'], 'features': features}
(SRC / 'yt-coverage.json').write_text(json.dumps(out, separators=(',', ':')))
print('cells', len(features), 'bytes', (SRC / 'yt-coverage.json').stat().st_size)
