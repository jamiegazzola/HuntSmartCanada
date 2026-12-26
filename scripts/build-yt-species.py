"""Build the Yukon species layers: Wildlife Key Areas (big game) and caribou herd ranges.

Sources (Government of Yukon, Open Government Licence - Yukon), cached in
~/Library/Caches/HuntSmart/gos-sources/yukon/user-2026-12-22/:
  Wildlife_Key_Areas_250K.shp.zip   Wildlife Key Areas (WKA) inventory, 1:250,000
  Caribou_Herd_Ranges_250k.shp.zip  caribou herd ranges, 1:250,000
  env-wildlife-key-area-inventory-users-manual.pdf  (codes, levels, limitations)

Key areas are places animals use for critical seasonal needs (winter range, birthing, rut, mineral licks,
migration). They are not a full range map: the manual warns that much of the Yukon has never been surveyed.
Rules applied here:
  * big game only; dens and bird nest sites are left out;
  * a generalised (Level 3) area is dropped when a detailed (Level 2) area exists for the same species, use and season;
  * mineral licks stay as Yukon publishes them (generalised on purpose to protect the animals); never sharpened;
  * shapes are simplified to 120 m, which is finer than the 1:250,000 source, so no false precision is added.

Writes source-data/yukon/yt-species/<key>.json (one per species), yt-caribou-herds.json and yt-species-index.json
(per species: use counts and, per subzone, the uses found there).
usage: <python with pyshp, shapely, pyproj> -I scripts/build-yt-species.py
"""
import io, json, re, zipfile, hashlib, collections
from pathlib import Path
import shapefile
from shapely.geometry import shape, mapping
from shapely.ops import transform
from shapely.strtree import STRtree
from pyproj import Transformer

ROOT = Path(__file__).resolve().parent.parent
SRC = Path.home() / 'Library/Caches/HuntSmart/gos-sources/yukon/user-2026-12-22'
OUT = ROOT / 'source-data' / 'yukon'
WKA_ZIP, HERD_ZIP = SRC / 'Wildlife_Key_Areas_250K.shp.zip', SRC / 'Caribou_Herd_Ranges_250k.shp.zip'
WKA_URL = 'https://map-data.service.yukon.ca/GeoYukon/Biological/Wildlife_Key_Areas_250k/'  # from the file's metadata
HERD_URL = 'https://map-data.service.yukon.ca/GeoYukon/Biological/Caribou_Herd_Ranges_250k'  # from the file's metadata
LICENCE = 'https://open.yukon.ca/data/open-government-licence-yukon'
MANUAL = 'Wildlife Key Area Inventory User\'s Manual (Government of Yukon, April 2014)'

# WKA taxon -> panel species (key, name used by the Yukon panel)
SPECIES = {
  'Thinhorn Sheep': ('sheep', 'Thinhorn Sheep'), 'Woodland Caribou': ('caribou', 'Caribou'), 'Barren-ground Caribou': ('caribou', 'Caribou'),
  'Moose': ('moose', 'Moose'), 'Mountain Goat': ('goat', 'Mountain Goat'), 'Grizzly Bear': ('grizzly', 'Grizzly Bear'),
  'Black Bear': ('blackbear', 'Black Bear'), 'Elk': ('elk', 'Elk'), 'Mule Deer': ('deer', 'Deer'), 'Bison': ('bison', 'Wood Bison'),
}
# Generic 'Ungulate' mineral licks (not tied to one species) are dropped: added to every hoofed species they swamped the useful layers
# (elk showed ~60 licks beside 13 own areas). Only licks Yukon records for the species itself are kept, tagged use 'lick'.
SKIP_FUNCTIONS = {'den'}
# use category from WKA function (+ season for range)
def use_of(func, season):
  f = func.lower()
  if f.startswith('reproduction') or f == 'rear young': return 'birth'
  if f.startswith('breed'): return 'rut'
  if f == 'mineral lick': return 'lick'
  if f == 'migration corridor': return 'migration'
  if f == 'range': return 'winter' if 'winter' in season.lower() else 'range'
  if f == 'all functions': return 'all'
  return 'other'   # stage, moult, insect relief
PRIORITY = ['birth', 'rut', 'lick', 'migration', 'winter', 'range', 'all', 'other']
SEASON = {'winter (Oct-Apr)': 'winter', 'late winter (Feb-Apr)': 'winter', 'early winter (Oct-Jan)': 'winter', 'spring (Apr-Jun)': 'spring',
          'summer (Jun-Aug)': 'summer', 'fall (Aug-Oct)': 'fall', 'year round': 'year', 'unknown': 'unknown'}


def read_zip(path, stem):
  z = zipfile.ZipFile(path)
  return shapefile.Reader(shp=io.BytesIO(z.read(stem + '.shp')), shx=io.BytesIO(z.read(stem + '.shx')), dbf=io.BytesIO(z.read(stem + '.dbf')), encoding='utf-8')


def clean(geom):
  g = geom.simplify(120, preserve_topology=True)
  return g if not g.is_empty else geom


TO_LL = Transformer.from_crs(3578, 4326, always_xy=True).transform


def geo(g):
  s = json.dumps(mapping(transform(TO_LL, g)), separators=(',', ':'))
  return json.loads(re.sub(r'(-?\d+\.\d{4})\d+', r'\1', s))


def main():
  r = read_zip(WKA_ZIP, 'Wildlife_Key_Areas_250k')
  rows = []
  for sr in r.iterShapeRecords():
    a = sr.record.as_dict()
    if a['TAXON'] not in SPECIES or a['FUNCTION'] in SKIP_FUNCTIONS: continue
    rows.append((a, sr.shape))
  # Level 3 dropped where Level 2 covers the same species/use/season
  lv2 = {(a['TAXON'], a['FUNCTION'], a['SEASON']) for a, _ in rows if a['WKA_LEV_CO'] == 2}
  rows = [(a, s) for a, s in rows if not (a['WKA_LEV_CO'] == 3 and (a['TAXON'], a['FUNCTION'], a['SEASON']) in lv2)]
  # one feature per (area, species): merge its season/use rows
  areas = collections.OrderedDict()
  for a, s in rows:
    for k in [SPECIES[a['TAXON']][0]]:
      f = areas.setdefault((a['WKA_ID'], k), dict(geom=s, id=a['WKA_ID'], loc=a['LOCATION'].title() if a['LOCATION'] else '', uses=set(), seasons=set(),
                                                 info=set(), level=a['WKA_LEV_CO'], herd=a['POPULATION'] or '', year=None, pairs=set(), years=set()))
      u, se = use_of(a['FUNCTION'], a['SEASON']), SEASON.get(a['SEASON'], 'unknown')
      f['uses'].add(u); f['seasons'].add(se); f['info'].add(a['INFO_TYPE']); f['pairs'].add(u + ':' + se)
      if a['MODIFYDATE']: f['year'] = max(f['year'] or 0, a['MODIFYDATE'].year); f['years'].add(a['MODIFYDATE'].year)
  # subzones for the per-subzone summary
  sub = json.load(open(OUT / 'yt-subzones.json'))
  to_alb = Transformer.from_crs(4326, 3578, always_xy=True).transform
  sz = [(f['properties']['gms'], transform(to_alb, shape(f['geometry'])).buffer(0)) for f in sub['features']]
  tree = STRtree([g for _, g in sz])
  out_dir = OUT / 'yt-species'; out_dir.mkdir(exist_ok=True)
  for old in out_dir.glob('*.json'): old.unlink()
  index = dict(source=dict(title='Wildlife Key Areas (1:250,000)', publisher='Government of Yukon, Department of Environment', url=WKA_URL, licence=LICENCE,
                           manual=MANUAL, sha256=hashlib.sha256(WKA_ZIP.read_bytes()).hexdigest()),
               herds=dict(title='Caribou herd ranges (1:250,000)', publisher='Government of Yukon', url=HERD_URL, licence=LICENCE,
                          sha256=hashlib.sha256(HERD_ZIP.read_bytes()).hexdigest()),
               species={})
  by_sp = collections.defaultdict(list)
  for (wid, k), f in areas.items(): by_sp[k].append(f)
  names = {v[0]: v[1] for v in SPECIES.values()}
  for k, fs in by_sp.items():
    feats, units, counts = [], collections.defaultdict(lambda: collections.Counter()), collections.Counter()
    for f in fs:
      g = shape(f['geom'].__geo_interface__).buffer(0)
      # colour by the hunter-relevant use; 'lick' only when the area is nothing but a lick (licks are hidden by default in the app)
      use = next((u for u in PRIORITY if u in f['uses'] and u != 'lick'), 'lick')
      inside = []
      for i in tree.query(g, predicate='intersects'):
        gms, zg = sz[i]
        if g.intersection(zg).area > 0.05 * min(g.area, zg.area) or g.intersection(zg).area > 4e6:   # ignore edge slivers
          inside.append(gms)
          for u in f['uses']: units[gms][u] += 1
      for u in f['uses']: counts[u] += 1
      info = 'survey' if f['info'] == {'survey'} else 'anecdotal' if f['info'] == {'anecdotal'} else 'both'
      feats.append(dict(type='Feature', geometry=geo(clean(g)), properties=dict(
        id=f['id'], use=use, uses=[u for u in PRIORITY if u in f['uses']], seasons=sorted(f['seasons']), info=info,
        loc=f['loc'], herd=f['herd'].replace(' Caribou Herd', '').replace(' Caribou Herds', '').replace(' Elk Herd', '').replace(' Wood Bison Herd', ''),
        year=f['year'], general=f['level'] == 3, lick='lick' in f['uses'],
        # exact use:season pairs (the app filters and counts by season from these) and the subzones it reaches (same sliver rule as the counts)
        pairs=','.join(sorted(f['pairs'])), gms=',' + ','.join(sorted(inside)) + ',' if inside else '')))
    (out_dir / (k + '.json')).write_text(json.dumps(dict(type='FeatureCollection', features=feats), separators=(',', ':')))
    ys = [y for f in fs for y in f['years']]
    index['species'][names[k]] = dict(key=k, areas=len(feats), uses=dict(counts), units={u: dict(c) for u, c in sorted(units.items())},
                                      years=[min(ys), max(ys)] if ys else None, subzones=len(units), noYear=sum(1 for f in fs if not f['years']))
    print(f'{k:10} {len(feats):5} areas  {(out_dir / (k + ".json")).stat().st_size // 1024:5} KB  uses {dict(counts)}')
  # caribou herd ranges
  h = read_zip(HERD_ZIP, 'Caribou_Herd_Ranges_250k')
  herds = []
  for sr in h.iterShapeRecords():
    a = sr.record.as_dict()
    g = shape(sr.shape.__geo_interface__).buffer(0)
    herds.append(dict(type='Feature', geometry=geo(clean(g)), properties=dict(herd=a['HERD'], cls=a['HERD_CLASS'], year=a['YEAR_UPD'], km2=round(a['AREA_KM']))))
  (OUT / 'yt-caribou-herds.json').write_text(json.dumps(dict(type='FeatureCollection', features=herds), separators=(',', ':')))
  (OUT / 'yt-species-index.json').write_text(json.dumps(index, separators=(',', ':')))
  print('herds', len(herds), (OUT / 'yt-caribou-herds.json').stat().st_size // 1024, 'KB; index', (OUT / 'yt-species-index.json').stat().st_size // 1024, 'KB')


if __name__ == '__main__':
  main()
