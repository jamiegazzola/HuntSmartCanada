#!/usr/bin/env python3
"""Yukon general seasons for the Hunt Map (local preview).

Inputs
  source-data/yukon/yt-seasons-2026.json           scripts/parse-yukon-seasons.py (2026–27 Yukon Hunting Regulations Summary)
  ~/Library/Caches/HuntSmart/gos-sources/yukon/gis/game-management-areas.geojson
      Government of Yukon, GeoYukon GY_AdministrativeBoundaries/MapServer/7 "Game Management Areas - 250k" (445 subzones,
      GAME_MGMT_AREA_ID = zone*100 + subzone, e.g. 216 = GMS 2-16, 1137 = GMS 11-37)
  ~/Library/Caches/HuntSmart/gos-sources/yukon/gis/parks-protected-areas.geojson
      Government of Yukon, GeoYukon GY_ParksProtectedAreas/MapServer/3 "Park and Protected Areas - 250k"
Outputs
  source-data/yukon/yt-gos-panel.json   rows, species, subzones, zone notes
  source-data/yukon/yt-subzones.json    subzone polygons (property gms = "2-16")
  source-data/yukon/yt-zones.json       Game Management Zone 1-11 outlines (union of the subzones) + label points
  source-data/yukon/yt-closures.json    parks closed to licensed hunting + restricted areas, as the booklet lists them
"""
import json,re
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
CACHE=Path.home()/'Library/Caches/HuntSmart/gos-sources/yukon/gis'
OUT=ROOT/'source-data/yukon'
PDF='https://emrlibrary.gov.yk.ca/emrlibrary/environment/yukon-hunting-regulations-summary/2026-27.pdf'
# booklet page = PDF page - 4
bp=lambda pdf_page:pdf_page-4

seasons=json.load(open(OUT/'yt-seasons-2026.json'))
gms=json.load(open(CACHE/'game-management-areas.geojson'))
parks=json.load(open(CACHE/'parks-protected-areas.geojson'))

def rnd(c):
  if isinstance(c[0],(int,float)): return [round(c[0],4),round(c[1],4)]
  return [rnd(x) for x in c]
feats=[]
for f in gms['features']:
  i=int(f['properties']['GAME_MGMT_AREA_ID'])
  feats.append(dict(type='Feature',geometry=dict(type=f['geometry']['type'],coordinates=rnd(f['geometry']['coordinates'])),properties=dict(gms=f'{i//100}-{i%100:02d}',zone=i//100)))
# Shared-edge simplification (Visvalingam, tolerance 0.005) keeps neighbouring subzones gap-free and the file small.
from shapely import coverage_simplify
from shapely.geometry import shape as _shape, mapping as _mapping
simp=coverage_simplify([_shape(f["geometry"]) for f in feats],0.005)
for f,g in zip(feats,simp): f['geometry']=dict(_mapping(g)); f['geometry']['coordinates']=rnd(json.loads(json.dumps(f['geometry']['coordinates'])))
key=lambda u:tuple(int(x) for x in u.split('-'))
units=sorted({f['properties']['gms'] for f in feats},key=key)

# Subzones inside Ivvavik and Vuntut National Parks: the booklet says these are part of the parks (closed to licensed hunting).
PARK_UNITS=['1-02','1-03','1-06','1-07','1-08','1-09','1-10','1-11','1-16','1-20']
ORDER=['Moose','Caribou','Thinhorn Sheep','Mountain Goat','Deer','Elk','Wood Bison','Black Bear','Grizzly Bear','Wolf','Wolverine','Coyote','Muskox']
rows=[]
for r in seasons['rows']:
  if not r['units'] and not r['seasons']: continue
  rr=dict(r)
  rr['units']=[u for u in r['units'] if u not in PARK_UNITS]
  rr['bookPage']=bp(r['page'])
  rows.append(rr)
species=[s for s in ORDER if any(r['species']==s and r['seasons'] for r in rows)]

# Rows the booklet describes with words, not subzones: shown as notes on the zone.
zoneNotes=[
  dict(zone=5,units=[],text='Wood bison: fall season Sept 1 – Oct 31 inside the Fall Bison Season Corridors (described in the booklet), permit required.',page=bp(58)),
  dict(zone=5,units=['5-21'],text='Sheep hunting is closed in GMS 5–21 between the Slims River Bridge and Congdon Creek.',page=bp(58)),
  dict(zone=1,units=[],text='Subzones 1–02, 1–03, 1–06 to 1–11, 1–16 and 1–20 are part of Ivvavik and Vuntut National Parks: closed to licensed hunting.',page=bp(49)),
  dict(zone=1,units=[],text='Dempster Highway development corridor (8 km each side, km 68 to the NWT border): no off-road vehicles; snowmobiles only once the ground is snow covered.',page=bp(49)),
  dict(zone=4,units=['4-03'],text='Ddhaw Ghro Habitat Protection Area (GMS 4–03) is closed to all hunting.',page=bp(54)),
  dict(zone=4,units=['4-51'],text='GMS 4–51 is closed to all big game hunting.',page=bp(54)),
  dict(zone=4,units=['4-44','4-45','4-46'],text='Faro area moose threshold hunt: the season closes early once the harvest threshold is reached.',page=bp(54)),
  dict(zone=4,units=['4-04','4-05','4-06'],text='Mayo area moose threshold hunt: the season closes early once the harvest threshold is reached.',page=bp(54)),
  dict(zone=4,units=['4-01','4-02','4-03','4-04','4-09','4-10'],text='Ethel Lake caribou herd: the Government of Yukon asks all hunters not to hunt this herd (GMS 4–01 to 4–04, 4–09, 4–10).',page=bp(54)),
  dict(zone=6,units=[],text='Zone 6 (Kluane Game Sanctuary) is closed to licensed hunters, except the Kluane Wildlife Sanctuary sheep permit hunt.',page=bp(59)),
  dict(zone=9,units=[],text='Annie Lake Road: all hunting is prohibited within 800 m of either side, South Klondike Highway to km 20.5.',page=bp(60)),
]

# Game Management Zones 1-11: the zone is the first number of the subzone code (GMS 2-16 is in Zone 2). Zone shapes are the union of the
# shared-edge simplified subzones, so zone and subzone edges line up exactly (no gaps or slivers). Neither the booklet nor GeoYukon names the
# zones, except Zone 6, which the booklet (p. 55) calls the Kluane Game Sanctuary, closed to licensed hunting.
from shapely import union_all as _union_all
from shapely.ops import polylabel as _polylabel
ZONE_NAME={6:'Kluane Game Sanctuary (closed)'}
zfeats=[]; zones=[]
for z in sorted({f['properties']['zone'] for f in feats}):
  gs=[_shape(f['geometry']) for f in feats if f['properties']['zone']==z]  # the rounded subzone shapes the map draws
  zu=sorted([f['properties']['gms'] for f in feats if f['properties']['zone']==z],key=key)
  g=_union_all(gs,grid_size=0.0001)  # same 0.0001 grid as the rounded subzones, so shared edges merge cleanly
  # Rounding leaves hairline gaps between subzones (all under 0.2 km2); fill them so the zone is one clean shape, and drop slivers.
  from shapely.geometry import Polygon as _Poly, MultiPolygon as _MPoly
  parts=[_Poly(p.exterior,[r for r in p.interiors if _Poly(r).area>1e-3]) for p in getattr(g,'geoms',[g]) if p.area>1e-4]
  g=parts[0] if len(parts)==1 else _MPoly(parts)
  big=max(getattr(g,'geoms',[g]),key=lambda x:x.area)
  lp=_polylabel(big,0.01)
  b=[round(v,3) for v in g.bounds]
  name=ZONE_NAME.get(z,f'Zone {z}')
  zfeats.append(dict(type='Feature',geometry=dict(_mapping(g)),properties=dict(zone=z,name=name,label=f'Zone {z}'+(' · Closed' if z==6 else ''),subzones=len(zu),closed=z==6,bounds=b)))
  zones.append(dict(zone=z,name=name,closed=z==6,units=zu,label=[round(lp.x,3),round(lp.y,3)],bounds=b,page=bp(59) if z==6 else None))
for f in zfeats: f['geometry']['coordinates']=rnd(json.loads(json.dumps(f['geometry']['coordinates'])))
zlabels=[dict(type='Feature',geometry=dict(type='Point',coordinates=z['label']),properties=dict(zone=z['zone'],label=f"Zone {z['zone']}"+(' · Closed' if z['closed'] else ''),closed=z['closed'])) for z in zones]
(OUT/'yt-zones.json').write_text(json.dumps(dict(type='FeatureCollection',features=zfeats,labels=zlabels),separators=(',',':')))

panel=dict(edition='2026–27',source=PDF,sha256=seasons['sha256'],species=species,wmus=units,rows=rows,zoneNotes=zoneNotes,parkUnits=PARK_UNITS,
  zones=zones,lawcheck=None)
(OUT/'yt-gos-panel.json').write_text(json.dumps(panel,separators=(',',':')))
(OUT/'yt-subzones.json').write_text(json.dumps(dict(type='FeatureCollection',features=feats),separators=(',',':')))

# Closed / restricted areas, as listed on booklet p. 24 ("Areas closed to all licensed hunting") and the zone pages.
CLOSED={'Ivvavik':'National park','Vuntut':'National park','Kluane|National Park and Reserve':'National park','Herschel Island':'Territorial park',
        'Kluane|Wildlife Sanctuary':'Wildlife sanctuary (Zone 6)','Asi Keyi':'Inside the Kluane Wildlife Sanctuary','Ddhaw Ghro':'Habitat protection area (GMS 4–03)'}
RESTRICTED={'Fishing Branch|Ecological Reserve':'Bear hunting prohibited since 1993',
            'Fishing Branch|Wilderness Preserve':'The Government of Yukon asks hunters not to hunt grizzly bears here',
            'Nisutlin River Delta':'National Wildlife Area: federal rules; no ATVs, air boats, personal watercraft or hovercraft'}
def match(p,table):
  for k,v in table.items():
    n,_,t=k.partition('|')
    if p['PARK_NAME']==n and (not t or p['PARK_TYPE']==t): return v
cf=[]
from shapely.geometry import shape
idx=[(shape(f['geometry']),f['properties']['gms']) for f in feats]
for f in parks['features']:
  p=f['properties']
  c=match(p,CLOSED); r=match(p,RESTRICTED)
  if not c and not r: continue
  g=shape(f['geometry'])
  inside=sorted({u for s,u in idx if s.intersects(g) and s.intersection(g).area>0.0005*max(s.area,1e-9)},key=key)
  page=bp(28) if c else bp(49) if 'Fishing' in p['PARK_NAME'] else bp(63)
  cf.append(dict(type='Feature',geometry=dict(type=f['geometry']['type'],coordinates=rnd(f['geometry']['coordinates'])),
    properties=dict(title=p['PARK_LABEL'],label='No hunting' if c else 'Restricted',detail=c or r,wmus=inside,page=page)))
(OUT/'yt-closures.json').write_text(json.dumps(dict(type='FeatureCollection',features=cf),separators=(',',':')))
print('zones',len(zones),'yt-zones.json',(OUT/'yt-zones.json').stat().st_size//1024,'KB');print('panel',len(rows),'rows',len(species),'species',len(units),'subzones; closures',len(cf),[ (x['properties']['title'],len(x['properties']['wmus'])) for x in cf])
for n in ('yt-gos-panel.json','yt-subzones.json','yt-closures.json'): print(n,(OUT/n).stat().st_size//1024,'KB')
