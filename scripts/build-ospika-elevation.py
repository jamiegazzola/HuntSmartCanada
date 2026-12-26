"""Ospika River mountain goat closure below 1 200 m (Hunting Regulation Schedule 7 Part 2, the Ospika River clause).

Boundary = Freshwater Atlas named watershed "Ospika River" (FWA_NAMED_WATERSHEDS_POLY) where the ground is below
1 200 m in the federal Medium Resolution Digital Elevation Model (NRCan MRDEM-30, CGVD2013 heights, EPSG:3979),
read at 60 m (overview 2). Output: source-data/bc-harvest/gos-zone-pilot/ospika-goat-closure.json (+ audit).
"""
import json, hashlib, subprocess, urllib.parse
from pathlib import Path
import numpy as np
import rasterio
from rasterio.features import shapes
from rasterio.windows import from_bounds
from shapely.geometry import shape, mapping
from shapely.ops import unary_union, transform
from shapely.validation import make_valid
from pyproj import Transformer

root = Path(__file__).resolve().parent.parent
base = root / 'source-data/bc-harvest/gos-zone-pilot'
cache = Path.home() / 'Library/Caches/HuntSmart/gos-sources'
DEM = 'https://canelevation-dem.s3.ca-central-1.amazonaws.com/mrdem-30/mrdem-30-dtm.tif'
LIMIT = 1200.0

# 1. Watershed (FWA, BC Albers)
q = urllib.parse.urlencode(dict(service='WFS', version='1.0.0', request='GetFeature',
    typeName='pub:WHSE_BASEMAPPING.FWA_NAMED_WATERSHEDS_POLY', outputFormat='json', srsName='EPSG:3005',
    CQL_FILTER="GNIS_NAME='Ospika River'", propertyName='GNIS_NAME,NAMED_WATERSHED_ID,AREA_HA,GEOMETRY'))
f = cache / 'ospika-watershed.json'
if not f.exists():
    b = subprocess.check_output(['curl', '-fsSL', '--retry', '3', '--max-time', '300', 'https://openmaps.gov.bc.ca/geo/pub/ows?' + q])
    json.loads(b)
    f.write_bytes(b)
ws = json.loads(f.read_bytes())['features']
assert len(ws) == 1, len(ws)
shed = make_valid(shape(ws[0]['geometry']))
to3979 = Transformer.from_crs(3005, 3979, always_xy=True).transform
back = Transformer.from_crs(3979, 3005, always_xy=True).transform
shed79 = transform(to3979, shed)

# 2. DEM window over the watershed, decimated to 60 m
with rasterio.open('/vsicurl/' + DEM) as d:
    assert d.crs.to_epsg() == 3979
    b = shed79.buffer(500).bounds
    win = from_bounds(*b, transform=d.transform).round_offsets().round_lengths()
    h, w = int(win.height // 2), int(win.width // 2)
    z = d.read(1, window=win, out_shape=(h, w))
    wt = d.window_transform(win)
    tr = rasterio.Affine(wt.a * win.width / w, 0, wt.c, 0, wt.e * win.height / h, wt.f)  # 2x decimated grid
    nodata = d.nodata
valid = z != nodata
low = (z < LIMIT) & valid
polys = [shape(g) for g, v in shapes(low.astype('uint8'), mask=low, transform=tr) if v == 1]
below79 = unary_union(polys).intersection(shed79)
below = make_valid(transform(back, below79)).simplify(30)
src = open(root / 'site/bc-wmu-geojson.js').read()
F = Transformer.from_crs(4326, 3005, always_xy=True).transform
W = {x['properties']['wmu_id']: make_valid(transform(F, shape(x['geometry'])))
     for x in json.loads(src[src.index('{'):src.rindex('}') + 1])['features']}
to4326 = Transformer.from_crs(3005, 4326, always_xy=True).transform
zs = z[valid & np.isfinite(z)]
audit = dict(watershedKm2=round(shed.area / 1e6, 1), belowKm2=round(below.area / 1e6, 1),
             demMin=float(zs.min()), demMax=float(zs.max()), cellM=round(tr.a, 1),
             source=DEM, watershedId=ws[0]['properties']['NAMED_WATERSHED_ID'],
             errorNote='Contour from a 60 m grid of NRCan MRDEM-30 (stated vertical accuracy a few metres); on typical valley slopes the 1 200 m line is within about 100-200 m of the drawn edge.')
out = []
for u, g in W.items():
    part = below.intersection(g)
    if part.is_empty or part.area < 0.005 * below.area:
        continue
    part = make_valid(part)
    if part.geom_type == 'GeometryCollection':
        part = unary_union([p for p in part.geoms if p.geom_type in ('Polygon', 'MultiPolygon')])
    out.append(dict(type='Feature', geometry=mapping(transform(to4326, part)), properties=dict(
        wmu=u, id='Ospika goat <1200 m', title='Ospika River watershed below 1 200 m · mountain goat',
        label='Mountain goat closure · elevation-derived', category='species', dates='No open season',
        description='No open season for mountain goat in the Ospika River watershed below 1 200 m elevation. '
                    'Watershed: Freshwater Atlas named watershed. Elevation: NRCan MRDEM-30 at 60 m. ' + audit['errorNote'],
        reference='Hunting Regulation Schedule 7 (Ospika River clause) · synopsis Map G21',
        regulation='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/190_84_04',
        source=DEM, sourceData='https://openmaps.gov.bc.ca/geo/pub/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=pub:WHSE_BASEMAPPING.FWA_NAMED_WATERSHEDS_POLY&outputFormat=json&CQL_FILTER=NAMED_WATERSHED_ID=' + str(audit['watershedId']),
        status='government-spatial-preview', featureId='ospika-1200', areaKm2=round(part.area / 1e6, 3))))
    audit.setdefault('units', {})[u] = round(part.area / 1e6, 1)
(base / 'ospika-goat-closure.json').write_text(json.dumps(out, separators=(',', ':')))
(base / 'ospika-goat-audit.json').write_text(json.dumps(audit, indent=1))
print(audit)
