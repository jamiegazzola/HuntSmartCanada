import json,hashlib
from pathlib import Path
from shapely.geometry import shape,mapping
from shapely.validation import make_valid
from shapely.ops import transform
from pyproj import Transformer
raw=(Path.home()/'Library/Caches/HuntSmart/gos-sources/bc-national.json').read_bytes()
a=json.loads(raw);assert len(a['features'])==int(a['totalFeatures'])
s=Path('site/bc-wmu-geojson.js').read_text()
units=json.loads(s[s.index('{'):s.rindex('}')+1])['features']
out=[];proj=Transformer.from_crs(4326,3005,always_xy=True)
for f in a['features']:
 p=f['properties']
 if p['CLAB_ID']=='SGI':continue
 g=make_valid(shape(f['geometry']))
 for w in units:
  h=shape(w['geometry'])
  if not h.envelope.intersects(g.envelope):continue
  q=g.intersection(make_valid(h))
  if q.is_empty or not q.area:continue
  # Coastline vertices are far denser than the map can show: simplify to about 4 m (0.00004 degrees).
  q=make_valid(q.simplify(0.00004,preserve_topology=True))
  if q.geom_type=='GeometryCollection':q=make_valid(__import__('shapely').ops.unary_union([x for x in q.geoms if x.geom_type in('Polygon','MultiPolygon')]))
  assert q.is_valid and q.geom_type in ('Polygon','MultiPolygon')
  u=w['properties']['wmu_id'];area=transform(proj.transform,q).area
  print(u,p['CLAB_ID'],round(area/1e6,4),flush=True)
  url='https://laws-lois.justice.gc.ca/eng/regulations/SOR-81-401/'
  reserve='Reserve' in p['ENGLISH_NAME']
  desc='No hunting in a national park: National Parks of Canada Wildlife Regulations (SOR/81-401) s.4(1)(a), under the Canada National Parks Act. Firearms must be unloaded and cased (s.20).'
  if reserve:desc+=' Park reserve: the Act applies subject to traditional renewable resource harvesting by Indigenous people (Canada National Parks Act s.40'+(', and s.41 for the Haida Nation' if 'Gwaii' in p['ENGLISH_NAME'] else '')+').'
  desc+=' Boundary: Canada Lands Administrative Boundaries (federal), served by the BC WFS. Small overlaps may reflect differences between boundary datasets.'
  out.append(dict(type='Feature',geometry=mapping(q),properties=dict(wmu=u,id='NP-'+str(p['NATIONAL_PARK_ID']),title=p['ENGLISH_NAME'],label='No hunting · national park'+(' reserve' if reserve else ''),category='closure',dates='Year-round',description=desc,reference='SOR/81-401 s.4(1)(a) · CLAB '+p['CLAB_ID'],source=url,regulation='https://laws-lois.justice.gc.ca/eng/acts/N-14.01/',sourceData='https://openmaps.gov.bc.ca/geo/pub/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=pub:WHSE_ADMIN_BOUNDARIES.CLAB_NATIONAL_PARKS&outputFormat=json&srsName=EPSG:4326&maxFeatures=10000',sourceSha256=hashlib.sha256(raw).hexdigest(),featureId=f['id'],status='government-spatial-preview',areaKm2=round(area/1e6,5))))
Path('source-data/bc-harvest/gos-zone-pilot/national-context.json').write_text(json.dumps(out,separators=(',',':')))
