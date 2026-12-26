"""Prepare local GOS preview intersections and complements against the map's WMU geometry."""
import json
from pathlib import Path
from shapely.geometry import shape, mapping
from shapely.ops import unary_union
from shapely.validation import make_valid
import sys

root = Path(__file__).resolve().parent.parent
pilot = root / 'source-data/bc-harvest/gos-zone-pilot'
base = json.loads((pilot/'zones.json').read_text())['features']
expanded = json.loads((pilot/'expanded.json').read_text())
inventory = json.loads((pilot/'inventory.json').read_text())
restrictions = json.loads((pilot/'restrictions.json').read_text())['features']
text = (root/'site/bc-wmu-geojson.js').read_text()
wmu_geo = json.loads(text[text.index('{'):text.rindex('}')+1])
def unit_id(s):
    a,b = s.split('-')
    return f'{a}-{int(b)}'
def polygon(g):
    if g.is_empty:
        return g
    if g.geom_type in ('Polygon','MultiPolygon'):
        return g
    return unary_union([polygon(p) for p in getattr(g,'geoms',[]) if p.geom_type in ('Polygon','MultiPolygon','GeometryCollection')])
def valid(g):
    return polygon(make_valid(shape(g)))
wmus = {unit_id(f['properties'].get('wmu_id') or f['properties']['WMUNIT_NUM']):valid(f['geometry']) for f in wmu_geo['features']}
parents = {'cranbrook':'14','F':'22','peace':'25'}
def feature(u,sp,ref):
    direct=next((f for f in base if f['properties']['wmu']==u and f['properties']['species']==sp and ref in f['properties']['referenceIds']),None)
    if direct:
        return direct
    if u=='7-43' and sp=='Mule Deer (Black-tailed)' and ref in ('west','east'):
        return expanded['features'][{'west':'H22','east':'H23'}[ref]]
    link=next((l for l in expanded['links'] if (l['wmu'],l['species'],l['ref'])==(u,sp,ref)),None)
    if not link or link['key']=='F2':
        return None
    k=link['key']
    if k in parents:
        return next(f for f in base if parents[k] in f['properties']['referenceIds'] and (k!='F' or f['properties']['wmu']=='7-57'))
    return expanded['features'][k]

entries=[(e['units'][0],e['species'],e['ref']) for e in inventory['entries'] if e['kind']=='partial' and e['boundary']]
entries += [('7-43','Mule Deer (Black-tailed)',r) for r in ('west','east')]
entries += [('3-32','Bighorn Mountain Sheep','closure')]
out={}
for u,sp,ref in entries:
    f=feature(u,sp,ref)
    assert f is not None, (u,sp,ref)
    unit=wmus[u]
    area=polygon(valid(f['geometry']).intersection(unit))
    if ref!='closure':
        for restriction in restrictions:
            if restriction['properties']['wmu']==u and restriction['properties']['category']=='closure':
                area=polygon(area.difference(valid(restriction['geometry'])))
    assert not area.is_empty and area.area>0 and area.is_valid, (u,sp,ref,'empty/invalid area')
    excluded=polygon(unit.difference(area))
    assert excluded.is_valid and abs(unit.area-area.area-excluded.area)<max(unit.area*1e-8,1e-12), (u,ref,'partition')
    assert area.intersection(excluded).area<max(unit.area*1e-8,1e-12), (u,ref,'overlap')
    out['|'.join((u,sp,ref))]={'area':mapping(area),'excluded':None if excluded.is_empty or ref=='closure' else mapping(excluded)}
print(f'Validated {len(out)} clipped GOS previews and complements',file=sys.stderr)
print(json.dumps(out,separators=(',',':')))

