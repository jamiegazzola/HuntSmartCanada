#!/usr/bin/env python3
"""Alberta mountain goat and bighorn sheep range for the local Alberta general-seasons map.

Source: Mountain Goat and Sheep Areas, Government of Alberta (Open Government Licence – Alberta,
  https://open.alberta.ca/opendata/34e64d28-41be-46b0-a3b7-0de5c1bddfa8), served from
  https://geospatial.alberta.ca/titan/rest/services/biota/wildlife_sensitivity_mammals_10tm_nad83_aep/MapServer/4
  cached at ~/Library/Caches/HuntSmart/gos-sources/alberta/gis/sheep-goat-areas.geojson
  (queried with outSR=4326, maxAllowableOffset=0.0005°). One class, "Mountain Goat and Sheep": ranges from
  telemetry, aerial surveys and habitat suitability, buffered by 800 m; all seasons combined.
Output: source-data/alberta-harvest/ab-sheep-goat-range.json (geometry, plus the share of each WMU inside the range).
Run with the scratch venv (shapely, pyproj): venv/bin/python -I scripts/build-ab-range.py
"""
import json,hashlib
from pathlib import Path
from shapely.geometry import shape,mapping
from shapely.ops import transform,unary_union
from pyproj import Transformer
ROOT=Path(__file__).resolve().parents[1]
SRC=Path.home()/'Library/Caches/HuntSmart/gos-sources/alberta/gis/sheep-goat-areas.geojson'
OUT=ROOT/'source-data/alberta-harvest/ab-sheep-goat-range.json'
to_m=Transformer.from_crs(4326,3400,always_xy=True).transform
def wmus():
  out={}
  for n in (1,2,3):
    t=(ROOT/f'ab-wmu-geojson-{n}.js').read_text()
    g=json.loads(t[t.index('{'):t.rindex('}')+1])
    for f in g['features']:
      out.setdefault(str(f['properties']['WMUNIT_NUM']),[]).append(shape(f['geometry']).buffer(0))
  return {u:unary_union(v) for u,v in out.items()}
def rnd(c):
  return [rnd(x) for x in c] if isinstance(c[0],(list,tuple)) else [round(c[0],4),round(c[1],4)]
def main():
  raw=SRC.read_bytes();src=json.loads(raw)
  rng=unary_union([shape(f['geometry']).buffer(0) for f in src['features']])
  rm=transform(to_m,rng)
  share={}
  for u,g in wmus().items():
    gm=transform(to_m,g)
    if not gm.intersects(rm):continue
    pct=gm.intersection(rm).area/gm.area*100
    if pct>=1:share[u]=round(pct)
  geom=mapping(rng.simplify(0.0003,preserve_topology=True))
  geom={'type':geom['type'],'coordinates':rnd(geom['coordinates'])}
  out={'source':'Mountain Goat and Sheep Areas · Government of Alberta','licence':'Open Government Licence – Alberta',
       'url':'https://open.alberta.ca/opendata/34e64d28-41be-46b0-a3b7-0de5c1bddfa8','sourceSha256':hashlib.sha256(raw).hexdigest(),
       'note':'Mountain goat and bighorn sheep ranges from collar tracking, aerial surveys and habitat models, buffered by 800 m. Goat and sheep are mapped together; it shows where they live, not where hunting is open.',
       'wmuShare':dict(sorted(share.items(),key=lambda x:int(x[0]))),
       'type':'FeatureCollection','features':[{'type':'Feature','geometry':geom,'properties':{'kind':'range'}}]}
  OUT.write_text(json.dumps(out,separators=(',',':')))
  print('wrote',OUT.relative_to(ROOT),OUT.stat().st_size,'bytes;',len(share),'WMUs with ≥1% range')
main()
