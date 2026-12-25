#!/usr/bin/env python3
"""Build Saskatchewan Hunt Map data (big game seasons per Wildlife Management Zone).

Inputs (official, Government of Saskatchewan):
  source-data/saskatchewan/sk-seasons-raw.json   scripts/parse-sask-seasons.py, from the 2026-27 Saskatchewan Hunters Guide
  ~/Library/Caches/HuntSmart/gos-sources/saskatchewan/layer0.geojson   Wildlife Management Zones (83)
  ~/Library/Caches/HuntSmart/gos-sources/saskatchewan/layer1.geojson   Road Corridor Game Preserves (32)
  ~/Library/Caches/HuntSmart/gos-sources/saskatchewan/layer4.geojson   Wildlife Management Units (Fort a la Corne is used)
  all from https://gis.saskatchewan.ca/arcgis/rest/services/WildlifeManagement/MapServer
Outputs: source-data/saskatchewan/sk-gos-panel.json, sk-zones.json (zones + Fort a la Corne WMU), sk-closures.json.
Needs shapely (scratch venv)."""
import json, os, re, sys
from shapely.geometry import shape, mapping
from shapely.ops import unary_union

ROOT = os.path.join(os.path.dirname(__file__), '..')
OUT = os.path.join(ROOT, 'source-data', 'saskatchewan')
CACHE = os.path.expanduser('~/Library/Caches/HuntSmart/gos-sources/saskatchewan')
GIS = 'https://gis.saskatchewan.ca/arcgis/rest/services/WildlifeManagement/MapServer'
raw = json.load(open(os.path.join(OUT, 'sk-seasons-raw.json')))
zones_geo = json.load(open(os.path.join(CACHE, 'layer0.geojson')))
rcgp_geo = json.load(open(os.path.join(CACHE, 'layer1.geojson')))
wmu_geo = json.load(open(os.path.join(CACHE, 'layer4.geojson')))

def zkey(z):
    m = re.match(r'(\d+)([A-Z]*)$', z)
    return (int(m.group(1)), m.group(2)) if m else (999, z)
NUMBERED = sorted([f['properties']['ZONE_NUM'] for f in zones_geo['features'] if re.match(r'\d', f['properties']['ZONE_NUM'])], key=zkey)
SPECIAL = ['SWMZ', 'RWMZ', 'PWMZ', 'FLC']
NAMES = {'SWMZ': 'Saskatoon WMZ', 'RWMZ': 'Regina/Moose Jaw WMZ', 'PWMZ': 'Prince Albert WMZ', 'FLC': 'Fort à la Corne WMU'}
assert len(NUMBERED) == 80, len(NUMBERED)

def expand_one(tok):
    """'2E' -> ['2E']; '42' -> ['42E','42W']; '29E' -> ['29'] (half of 29 by the river: partial)."""
    tok = tok.strip()
    if tok in NUMBERED: return [tok], False
    n = re.match(r'(\d+)([EWNS]?)$', tok)
    if not n: raise ValueError('zone token ' + tok)
    whole = [z for z in NUMBERED if zkey(z)[0] == int(n.group(1))]
    if not whole: raise ValueError('no zone ' + tok)
    if n.group(2): return whole, True          # e.g. 29E / 29W: only part of zone 29
    return whole, False

def expand_range(a, b):
    ka, kb = zkey(a), zkey(b)
    out = [z for z in NUMBERED if (ka[0], ka[1] if ka[1] else '') <= zkey(z) <= (kb[0], kb[1] if kb[1] else 'ZZ')]
    if not out: raise ValueError('range %s-%s' % (a, b))
    return out

LIST = r'\d{1,2}[EWNS]?(?:\s*(?:,\s*and|,|and|-|–)\s*(?:WMZs?\s*)?\d{1,2}[EWNS]?)*'   # '48, 56, and 57'
def parse_units(text):
    t = text.replace('68 South', '68S').replace('68 North', '68N').replace('–', '-')
    designates = re.findall(r'\(Designate(?: WMZ)? ([A-Z0-9]+)\)', t)
    t = re.sub(r'\(Designate[^)]*\)', ' ', t)
    t = re.sub(r'\(not including Fort [aà] la Corne WMU\)', ' ', t, flags=re.I)  # a bracket inside a zone list ('43 (not including ...), 44')
    units, partial, halves = [], set(), {}
    for m in re.finditer(r'\b(?:WMZs?|zone)\s*(' + LIST + ')', t):
        pre = t[max(0, m.start() - 40):m.start()]
        part_of = bool(re.search(r'portion of\s*$', pre))           # "that portion of zone 47 located north of Highway 3"
        if re.search(r'within\s*$', pre): continue                  # "...Park (West Block) within WMZ 56" repeats a listed zone
        body = re.sub(r'WMZs?', '', m.group(1))
        for piece in re.split(r'\s*(?:,|\band\b)\s*', body):
            piece = piece.strip()
            if not piece: continue
            if '-' in piece:
                a, b = [x.strip() for x in piece.split('-')]
                got = expand_range(a, b)
            else:
                got, half = expand_one(piece)
                if half: halves.setdefault(got[0], set()).add(piece)
            units += got
            if part_of: partial.update(got)
    for z, hs in halves.items():
        if len(hs) < 2: partial.add(z)                               # only 29E (or only 29W) listed
    low = t.lower()
    if 'saskatoon' in low: units.append('SWMZ')
    if 'regina' in low: units.append('RWMZ')
    if 'prince albert' in low: units.append('PWMZ')
    for m in re.finditer(r'fort [aà] la corne', low):
        if not re.search(r'not including\s*$', low[max(0, m.start() - 20):m.start()]): units.append('FLC')
    order = NUMBERED + SPECIAL
    units = sorted(set(units), key=order.index)
    return units, sorted(partial, key=order.index), designates

MONTH = {'Jan': 'Jan', 'Feb': 'Feb', 'Mar': 'Mar', 'Apr': 'Apr', 'May': 'May', 'June': 'June', 'July': 'July', 'Aug': 'Aug', 'Sept': 'Sept', 'Oct': 'Oct', 'Nov': 'Nov', 'Dec': 'Dec'}
MRE = r'(Jan|Feb|Mar|Apr|May|June|July|Aug|Sept|Oct|Nov|Dec)\.?'
DRE = re.compile(MRE + r'\s*(\d{1,2})\s*-\s*(?:' + MRE + r'\s*)?(\d{1,2})')
WEAP = re.compile(r'(?:(?:archery|muzzleloader|crossbow|shotgun|rifle)(?:\s*,\s*|\s+and\s+|\s+)?)+', re.I)
def parse_dates(text):
    """'archery Sept. 1 - Oct. 31 muzzleloader and crossbow Oct. 1 - 31' or 'Sept. 15 - Oct. 14 archery Oct. 1 - 14 ...'.
    Weapons come before their dates when the cell starts with a weapon, after them when it starts with a date."""
    toks, pos = [], 0
    for m in sorted(list(DRE.finditer(text)) + list(WEAP.finditer(text)), key=lambda m: m.start()):
        if m.start() < pos: continue
        if m.re is DRE:
            a = MONTH[m.group(1)] + ' ' + str(int(m.group(2)))
            b = (MONTH[m.group(3)] + ' ' + str(int(m.group(4)))) if m.group(3) else str(int(m.group(4)))
            if b == a.split(' ')[0] + ' ' + str(int(m.group(4))) and m.group(3): b = str(int(m.group(4)))
            toks.append(('D', a + ' – ' + b))
        else:
            w = re.sub(r'\s+', ' ', m.group(0)).strip(' ,').lower()
            toks.append(('W', w))
        pos = m.end()
    rest = DRE.sub(' ', WEAP.sub(' ', text))
    rest = re.sub(r'\band\b', ' ', rest); rest = re.sub(r'[\s,]+', ' ', rest).strip()
    out = []
    if not toks: return out, rest
    if toks[0][0] == 'W':
        w = None
        for k, v in toks:
            if k == 'W': w = v
            else: out.append((w, v))
    else:
        pend = []
        for k, v in toks:
            if k == 'D': pend.append(v)
            else: out += [(v, d) for d in pend]; pend = []
        out += [(None, d) for d in pend]
    return out, rest

def species_of(h):
    h = h.lower()
    for k, v in [('white-tailed', 'White-tailed Deer'), ('mule deer', 'Mule Deer'), ('moose', 'Moose'), ('elk', 'Elk'), ('pronghorn', 'Pronghorn'), ('black bear', 'Black Bear'), ('wolf', 'Wolf')]:
        if k in h: return v
    raise ValueError(h)

def cls_of(heading, bag):
    b = bag.lower().replace('o n e', 'one')
    sex = 'Antlerless' if 'antlerless' in b else 'Bull' if 'bull' in b else 'Buck' if 'buck' in b else 'Either-sex'
    if 'two antlerless' in b: sex = 'Antlerless (two)'
    h = heading.lower()
    kind = 'Draw' if h.startswith('draw') else 'Guided' if h.startswith('guided') else 'Archery' if h.startswith('archery') else ''
    return (sex + (' · ' + kind.lower() if kind and kind != 'Archery' else '') + (' · archery licence' if kind == 'Archery' else '')), kind

def who_of(r):
    z = r['zones']
    m = re.match(r'(Guided )?Wolf - \(([^)]+)\)\s*', z, re.I)
    if m: return m.group(2)[0].upper() + m.group(2)[1:], z[m.end():]
    w = r['who']
    if 'second licence' in w: w = 'Saskatchewan residents only (second licence)'
    return w, z

rows, skipped = [], []
for i, r in enumerate(raw['rows']):
    if not r['dates']:
        continue
    sp = species_of(r['species'])
    who, ztext = who_of(r)
    ztext_clean = re.sub(r'\s*Note:.*$', '', ztext)
    note = (re.search(r'Note:\s*(.*)$', ztext) or [None, ''])[1]
    units, partial, designates = parse_units(ztext_clean)
    pairs, rest = parse_dates(r['dates'])
    if not pairs:
        skipped.append(r); continue
    cls, kind = cls_of(('Guided ' if r['zones'].lower().startswith('guided') else '') + r['species'], r['bag'])
    seasons = []
    for w, d in pairs:
        w = w or ''
        bow = bool(w) and not re.search(r'muzzleloader|shotgun|rifle', w)
        seasons.append({'kind': 'archery' if bow else 'general', 'draw': kind == 'Draw', 'permit': False, 'guided': kind == 'Guided',
                        'weapons': w, 'dates': [d], 'note': ''})
    rest = re.sub(r'\b20\d\d\b', '', rest).strip(' .,')   # the year after a Dec 30 - Jan 14 date ('Jan. 14, 2027')
    notes = [n for n in [note, rest] if n]
    parks = ztext_clean if not units else ''
    rows.append({'id': len(rows), 'species': sp, 'cls': cls, 'who': who, 'printed': r['species'] + ' · ' + who, 'units': units, 'partial': partial,
                 'unitsText': re.sub(r'\s+', ' ', ztext_clean).strip(), 'designates': designates, 'seasons': seasons,
                 'bag': r['bag'].replace('o n e', 'one'), 'notes': notes, 'parkOnly': not units, 'page': r['page'] + 0, 'bookPage': r['page']})

# --- checks: every printed row turned into seasons and units (or is a park-only row), and no unknown zone ---
assert not skipped, skipped
for r in rows:
    for s in r['seasons']:
        assert re.match(r'^[A-Z][a-z]+ \d+ – ([A-Z][a-z]+ )?\d+$', s['dates'][0]), (r['id'], s)
# Independent check: every zone number printed in a row's zone text must be one of its units. Skips Designate codes,
# 'Highway 3' and '57 degrees north latitude'.
for r in rows:
    t = re.sub(r'\(Designate[^)]*\)', ' ', r['unitsText']).replace('68 South', '68S').replace('68 North', '68N')
    t = re.sub(r'Highway \d+|\d+ degrees', ' ', t)
    for m in re.finditer(r'(?<![\w-])(\d{1,2})([EWNS]?)(?![\w])', t):
        num = int(m.group(1)); hit = [u for u in r['units'] if re.match(r'\d', u) and zkey(u)[0] == num]
        pre = t[max(0, m.start() - 2):m.start()]
        if '-' in pre or '–' in pre: continue      # end of a range: checked through the range itself
        if re.search(r'within (?:WMZs? )?$', t[max(0, m.start() - 12):m.start()]): continue  # locates a park, not a listed zone
        assert hit, ('zone number not in units', r['id'], m.group(0), r['unitsText'][:160])
SPECIES = ['Moose', 'Elk', 'Mule Deer', 'White-tailed Deer', 'Pronghorn', 'Black Bear', 'Wolf']

# --- geometry: 80 numbered zones + 3 urban WMZs + Fort a la Corne WMU ---
def tidy(g, tol):
    s = shape(g)
    if not s.is_valid: s = s.buffer(0)
    s = s.simplify(tol, preserve_topology=True)
    m = mapping(s)
    def rnd(c): return [round(c[0], 5), round(c[1], 5)] if isinstance(c[0], (int, float)) else [rnd(x) for x in c]
    return {'type': m['type'], 'coordinates': rnd(m['coordinates'])}, s
feats, bounds = [], {}
TOL = 0.0003  # ~30 m; display only. The panel always cites the official map and legal description.
for f in zones_geo['features']:
    z = f['properties']['ZONE_NUM']
    g, s = tidy(f['geometry'], TOL)
    pt = s.representative_point()
    feats.append({'type': 'Feature', 'geometry': g, 'properties': {'gms': z, 'name': f['properties']['DA_NAME'], 'lx': round(pt.x, 4), 'ly': round(pt.y, 4)}})
    bounds[z] = [round(v, 4) for v in s.bounds]
flc = [f for f in wmu_geo['features'] if f['properties']['DA_NAME'].startswith('Fort à la Corne')]
assert len(flc) == 1
g, s = tidy(flc[0]['geometry'], TOL); pt = s.representative_point()
feats.append({'type': 'Feature', 'geometry': g, 'properties': {'gms': 'FLC', 'name': 'Fort à la Corne Wildlife Management Unit', 'lx': round(pt.x, 4), 'ly': round(pt.y, 4)}})
bounds['FLC'] = [round(v, 4) for v in s.bounds]
codes = {f['properties']['gms'] for f in feats}
for r in rows:
    for u in r['units']: assert u in codes, (r['id'], u)

zone_shapes = {f['properties']['ZONE_NUM']: shape(f['geometry']).buffer(0) for f in zones_geo['features']}
closures = []
for f in rcgp_geo['features']:
    g, s = tidy(f['geometry'], 0.0001)
    inside = [z for z, zs in zone_shapes.items() if zs.intersection(s).area > 1e-7]
    closures.append({'type': 'Feature', 'geometry': g, 'properties': {
        'title': f['properties']['RCGP_NAME'] + ' Road Corridor Game Preserve', 'label': 'No hunting',
        'detail': 'No hunting within 400 m of the road centreline; firearms must be encased while travelling through.',
        'source': GIS + '/1', 'page': 13, 'wmus': sorted(inside, key=(NUMBERED + SPECIAL).index)}})

panel = {'edition': raw['edition'], 'source': raw['source'], 'sha256': raw['sha256'], 'species': SPECIES,
         'wmus': NUMBERED + SPECIAL, 'names': NAMES, 'bounds': bounds, 'rows': rows, 'zones': None,
         'geoSource': GIS + '/0', 'legal': 'https://publications.saskatchewan.ca/#/products/1607'}
json.dump(panel, open(os.path.join(OUT, 'sk-gos-panel.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump({'type': 'FeatureCollection', 'features': feats}, open(os.path.join(OUT, 'sk-zones.json'), 'w'), separators=(',', ':'))
json.dump({'type': 'FeatureCollection', 'features': closures}, open(os.path.join(OUT, 'sk-closures.json'), 'w'), separators=(',', ':'))
for n in ['sk-gos-panel.json', 'sk-zones.json', 'sk-closures.json']:
    print(n, os.path.getsize(os.path.join(OUT, n)) // 1024, 'KB')
print(len(rows), 'season rows,', sum(len(r['seasons']) for r in rows), 'season periods,', len(feats), 'zone shapes,', len(closures), 'game preserves')
