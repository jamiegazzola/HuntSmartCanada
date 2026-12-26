#!/usr/bin/env python3
"""Alberta closed zones (no hunting) for the local Alberta general-seasons map.

Boundaries: Parks and Protected Areas of Alberta (Government of Alberta, Open Government Licence – Alberta),
  https://geospatial.alberta.ca/titan/rest/services/boundary/parks_protected_areas_alberta/FeatureServer/0
  cached at ~/Library/Caches/HuntSmart/gos-sources/alberta/gis/parks-protected-areas.geojson
  (queried with outSR=4326, maxAllowableOffset=0.0003°, about 30 m simplification). Includes the 5 national parks.
Rules: 2026 Alberta Guide to Hunting Regulations p.35 (protected-area table) and p.39 (national parks; other restricted areas).
Road-corridor sanctuaries and other road strips are not drawn (user decision 2026-12-21: zones only).
Output: source-data/alberta-harvest/ab-closures.json (features clipped to each WMU).
Run with the scratch venv (shapely, pyproj): venv/bin/python -I scripts/build-ab-closures.py
"""
import json,re,hashlib
from pathlib import Path
from shapely.geometry import shape,mapping
from shapely.ops import transform
from pyproj import Transformer
ROOT=Path(__file__).resolve().parents[1]
SRC=Path.home()/'Library/Caches/HuntSmart/gos-sources/alberta/gis/parks-protected-areas.geojson'
SERVICE='https://geospatial.alberta.ca/titan/rest/services/boundary/parks_protected_areas_alberta/FeatureServer/0'
GUIDE='https://albertaregulations.ca/2026-Alberta-Hunting-Regulations.pdf'
TYPES={'NP':'National park','PP':'Provincial park','PRA':'Provincial recreation area','ER':'Ecological reserve','WA':'Wilderness area'}
# p.35: hunting is not allowed in these classes, with these exceptions
OPEN_PRA={'Blue Rapids','Cooking Lake-Blackfoot','Fickle Lake','Lakeland','North Bruderheim','Redwater','Saskatoon Mountain','Sulphur Gates','Wapiabi'}
EXCEPT={('PP','Castle'):None,
        ('PP','Cypress Hills'):'No hunting except the elk seasons in Cypress Hills (guide p.35).',
        ('PP','Winagami Lake'):'No big game hunting; game birds over water only (guide p.35).',
        ('PP','Kleskun Hills'):'No big game hunting; game birds over water only (guide p.35).',
        ('PRA','Evan-Thomas'):'No hunting except the northwest corner of Evan-Thomas (Marmot Basin area), which has seasons (guide p.35). The open corner is not separated on this map.'}
to_m=Transformer.from_crs(4326,3400,always_xy=True).transform  # NAD83 / Alberta 10-TM (Forest)

def wmus():
  out={}
  for n in (1,2,3):
    t=(ROOT/f'ab-wmu-geojson-{n}.js').read_text()
    fc=json.loads(t[t.index('{'):t.rindex('}')+1])
    for f in fc['features']:
      out.setdefault(str(f['properties']['WMUNIT_NUM']),[]).append(shape(f['geometry']).buffer(0))
  from shapely.ops import unary_union
  return {k:unary_union(v) for k,v in out.items()}

def main():
  W=wmus()
  src=json.loads(SRC.read_text())
  feats=[];skipped=[];summary={}
  for f in src['features']:
    p=f['properties'];t=p['TYPE'];name=p['NAME']
    if t not in TYPES:continue
    if t=='PRA' and name in OPEN_PRA:skipped.append(name+' (PRA with seasons)');continue
    key=(t,name)
    if key in EXCEPT and EXCEPT[key] is None:skipped.append(name+' (hunting permitted)');continue
    note=EXCEPT.get(key,'')
    g=shape(f['geometry']).buffer(0)
    total=transform(to_m,g).area/1e6
    if t=='NP':  # drawn whole: national parks are outside the hunting WMUs
      feats.append(dict(type='Feature',geometry=mapping(g),properties=dict(id='ABP-'+str(p['PASITES_ID']),wmu='',wmus=sorted([u for u,wg in W.items() if g.buffer(0.002).intersects(wg)],key=int),title=name+' National Park',kind=t,label='No hunting',
        detail='Hunting is prohibited in national parks; firearms only unloaded and encased on through highways (guide p.39).',areaKm2=round(total,1),source=SERVICE,guide=GUIDE+'#page=39')))
    for u,wg in W.items():
      if not g.intersects(wg):continue
      part=g.intersection(wg)
      if part.is_empty:continue
      area=transform(to_m,part).area/1e6
      if area<0.05:continue  # slivers from boundary mismatch between the two datasets
      if t=='NP':continue  # national parks are drawn whole above; they are not hunting WMUs
      if area<0.02*total and area<5:continue  # edge slivers where the park and WMU datasets disagree
      part=part.buffer(0)
      if part.geom_type not in('Polygon','MultiPolygon'):
        polys=[x for x in getattr(part,'geoms',[]) if x.geom_type in('Polygon','MultiPolygon')]
        if not polys:continue
        from shapely.ops import unary_union
        part=unary_union(polys)
      label=TYPES[t]
      rule='No hunting' if not note else 'Restricted'
      detail=('Hunting is prohibited in national parks; firearms only unloaded and encased on through highways (guide p.39).' if t=='NP'
              else note or 'Hunting or discharging a firearm or bow is not allowed in this '+label.lower()+' (guide p.35).')
      feats.append(dict(type='Feature',geometry=mapping(part),properties=dict(id='ABP-'+str(p['PASITES_ID']),wmu=u,title=name+' '+label,
        kind=t,label=rule,detail=detail,areaKm2=round(area,2),source=SERVICE,guide=GUIDE+'#page='+('39' if t=='NP' else '35'))))
      summary.setdefault(u,0);summary[u]+=1
  # p.39 'Other restricted areas': whole WMUs closed except special seasons (wilderness areas are drawn above)
  CLOSED={'726':('Cold Lake Air Weapons Range','No hunting (guide p.39).'),
          '728':('CFB Wainwright','No hunting except the CFB Wainwright special licence seasons (guide p.39, p.60).'),
          '730':('CFB Wainwright','No hunting except the CFB Wainwright special licence seasons (guide p.39, p.60).'),
          '732':('CFB Suffield','No hunting except the CFB Suffield special licence seasons (guide p.39, p.50).')}
  for u,(name,detail) in CLOSED.items():
    if u not in W:continue
    feats.append(dict(type='Feature',geometry=mapping(W[u]),properties=dict(id='ABW-'+u,wmu=u,title=name+' (WMU '+u+')',kind='WMU',label='No hunting' if u=='726' else 'Restricted',
      detail=detail,areaKm2=round(transform(to_m,W[u]).area/1e6,1),source='Alberta WMU boundary (app map)',guide=GUIDE+'#page=39')))
    summary.setdefault(u,0);summary[u]+=1
  out=dict(type='FeatureCollection',source=SERVICE,sourceSha256=hashlib.sha256(SRC.read_bytes()).hexdigest(),simplification='maxAllowableOffset 0.0003 degrees (about 30 m)',
    skipped=sorted(set(skipped)),features=feats)
  dst=ROOT/'source-data/alberta-harvest/ab-closures.json'
  dst.write_text(json.dumps(out,separators=(',',':'))+'\n')
  print(len(feats),'pieces in',len(summary),'WMUs; skipped (open):',len(set(skipped)),'; size',dst.stat().st_size)

if __name__=='__main__':main()
