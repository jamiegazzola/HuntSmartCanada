#!/usr/bin/env python3
"""Saskatchewan closed areas and parks for the Hunt Map, from the Government of Saskatchewan GIS (gis.saskatchewan.ca).
Rules: 2026-27 Hunters Guide p.13 —
  * National parks, wildlife refuges, migratory bird sanctuaries, Cold Lake Air Weapons Range, game preserves,
    road corridor game preserves: closed to all hunting.
  * Provincial parks, regional parks and recreation sites: closed to all hunting unless otherwise specified in the
    open season tables. The ParksAsLegislated layer flags each provincial park and recreation site HUNTING = 1/0;
    the 18 flagged 1 are the ones the season tables can open ("open only for the seasons the guide lists").
  * Canadian Forces Base Dundurn is closed too but has no layer on the provincial GIS: named in the rules text only.
National historic sites in the national park layer (Batoche, Fort Walsh, ...) are federal land, also closed.
Writes source-data/saskatchewan/sk-closed-areas.json (features: title, kind, label, detail, source, page, wmus, open)."""
import json, os, sys, urllib.request, urllib.parse
from shapely.geometry import shape, mapping
from shapely.ops import unary_union

ROOT = os.path.join(os.path.dirname(__file__), '..')
OUT = os.path.join(ROOT, 'source-data', 'saskatchewan')
CACHE = os.path.expanduser('~/Library/Caches/HuntSmart/gos-sources/saskatchewan/closed')
os.makedirs(CACHE, exist_ok=True)
GIS = 'https://gis.saskatchewan.ca/arcgis/rest/services/'
UA = 'Mozilla/5.0 (compatible; park-audit)'
LAYERS = [  # (service/layer, kind, name field)
    ('ParksAsLegislated/MapServer/0', 'provincial-park', 'PARKNM'),
    ('ParksAsLegislated/MapServer/1', 'recreation-site', 'PARKNM'),
    ('ParksAsTitled/MapServer/0', 'national-park', 'PARKNM'),
    ('ParksAsTitled/MapServer/6', 'regional-park', 'PARK_NAME'),
    ('AirWeaponsRange/MapServer/0', 'air-weapons-range', 'LABEL'),
    ('Planning/MapServer/1', 'game-preserve', 'PUBLICNM'),
    ('Planning/MapServer/3', 'bird-sanctuary', 'PUBLICNM'),
    ('Planning/MapServer/15', 'wildlife-refuge', 'PUBLICNM'),
]
TEXT = {
    'national-park': ('National park', 'Closed to all hunting (federal land).'),
    'air-weapons-range': ('Air weapons range', 'Closed to all hunting.'),
    'game-preserve': ('Game preserve', 'Closed to all hunting.'),
    'bird-sanctuary': ('Migratory bird sanctuary', 'Closed to all hunting.'),
    'wildlife-refuge': ('Wildlife refuge', 'Closed to all hunting.'),
    'regional-park': ('Regional park', 'Closed to all hunting unless the season tables say otherwise.'),
    'provincial-park': ('Provincial park', 'Closed to all hunting: the season tables do not open this park.'),
    'recreation-site': ('Recreation site', 'Closed to all hunting: the season tables do not open this site.'),
}
OPEN_TEXT = 'Hunting allowed only for the seasons the guide lists for this park (check the zone\'s season rows); park vehicle rules apply.'

def fetch(layer):
    path = os.path.join(CACHE, layer.replace('/', '_') + '.geojson')
    if not os.path.exists(path):
        q = urllib.parse.urlencode({'where': '1=1', 'outFields': '*', 'outSR': 4326, 'f': 'geojson', 'returnGeometry': 'true'})
        req = urllib.request.Request(GIS + layer + '/query?' + q, headers={'User-Agent': UA})
        data = urllib.request.urlopen(req, timeout=120).read()
        json.loads(data)
        open(path, 'wb').write(data)
    return json.load(open(path))

def title_case(s):
    s = (s or '').strip()
    if s.isupper():
        s = ' '.join(w.capitalize() if w not in ('OF', 'AND') else w.lower() for w in s.split())
    return s

zones = json.load(open(os.path.join(OUT, 'sk-zones.json')))
zshapes = [(f['properties']['gms'], shape(f['geometry']).buffer(0)) for f in zones['features']]
feats, counts = [], {}
for layer, kind, nf in LAYERS:
    gj = fetch(layer)
    for f in gj['features']:
        if not f.get('geometry'): continue
        p = f['properties']
        g = shape(f['geometry']).buffer(0)
        if g.is_empty: continue
        name = title_case(p.get(nf))
        label, detail = TEXT[kind]
        is_open = kind in ('provincial-park', 'recreation-site') and str(p.get('HUNTING')) == '1'
        suffix = {'game-preserve': ' Game Preserve', 'bird-sanctuary': '', 'wildlife-refuge': ''}.get(kind, '')
        title = name + (suffix if suffix and suffix.strip().lower() not in name.lower() else '')
        if kind == 'regional-park' and 'regional park' not in title.lower(): title += ' Regional Park'
        if kind in ('bird-sanctuary', 'wildlife-refuge') and label.lower().split()[-1] not in title.lower(): title += ' ' + label.title()
        wmus = [z for z, zg in zshapes if zg.intersects(g) and zg.intersection(g).area > 1e-7] or [z for z, zg in zshapes if zg.intersects(g)] or [min(zshapes, key=lambda t: t[1].distance(g))[0]]
        gs = g.simplify(0.0003, preserve_topology=True)
        if gs.is_empty: gs = g
        geom = json.loads(json.dumps(mapping(gs)), parse_float=lambda x: round(float(x), 5))
        feats.append({'type': 'Feature', 'geometry': geom, 'properties': {
            'title': title, 'kind': kind, 'label': 'Open for listed seasons' if is_open else 'No hunting',
            'detail': OPEN_TEXT if is_open else detail, 'open': is_open,
            'source': GIS + layer, 'page': 13, 'wmus': wmus}})
        counts[(kind, is_open)] = counts.get((kind, is_open), 0) + 1
json.dump({'type': 'FeatureCollection', 'features': feats}, open(os.path.join(OUT, 'sk-closed-areas.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print({f'{k}{" (open)" if o else ""}': n for (k, o), n in sorted(counts.items())})
print('KB', os.path.getsize(os.path.join(OUT, 'sk-closed-areas.json')) // 1024, '| no zone:', [f['properties']['title'] for f in feats if not f['properties']['wmus']][:10])
