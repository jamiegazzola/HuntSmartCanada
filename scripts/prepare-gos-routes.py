"""Import official MVPR route centerlines, clipping to explicitly listed WMUs."""
import hashlib, html, json, re, urllib.parse, urllib.request
from pathlib import Path
from pyproj import Geod
from collections import Counter
from shapely.geometry import shape,mapping,box,MultiLineString
from shapely.ops import unary_union
from shapely.validation import make_valid
root=Path(__file__).resolve().parent.parent
cache=Path.home()/'Library/Caches/HuntSmart/gos-sources'
out=root/'source-data/bc-harvest/gos-zone-pilot/routes.json'
law='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/18_2024'
dataset='https://catalogue.data.gov.bc.ca/dataset/motor-vehicle-prohibition-regulation-routes'
url='https://openmaps.gov.bc.ca/geo/pub/WHSE_WILDLIFE_MANAGEMENT.WAA_MVPR_ROUTES_SP/ows?'+urllib.parse.urlencode(dict(service='WFS',version='2.0.0',request='GetFeature',typeNames='pub:WHSE_WILDLIFE_MANAGEMENT.WAA_MVPR_ROUTES_SP',outputFormat='application/json',srsName='EPSG:4326',count=1000))
cached=cache/'mvp-routes-province.geojson'
if not cached.exists():cached.write_bytes(urllib.request.urlopen(url,timeout=90).read())
raw=cached.read_bytes()
data=json.loads(raw)
assert len(data['features'])==int(data['totalFeatures'])
lawhtml=(cache/'mvp-law-current.html').read_text()
links={m:urllib.parse.urljoin(law,html.unescape(u)) for m,u in re.findall(r'Map No\.\s*([\w/-]+)</td>\s*<td[^>]*>\s*<a href="([^"]+)"',lawhtml)}
s=(root/'site/bc-wmu-geojson.js').read_text()
units={f['properties']['wmu_id']:make_valid(shape(f['geometry'])) for f in json.loads(s[s.index('{'):s.rindex('}')+1])['features']}
census=json.loads((out.parent/'census.json').read_text())
pdfs={r['region']:r['url'] for r in census['rows'] if r['group']=='Regional PDFs'}
def lines(g):
 if g.geom_type=='LineString':return [g] if g.length>0 else []
 return [line for x in getattr(g,'geoms',[]) for line in lines(x)]
# Routes whose GIS line cites another map edition are shown only where scripts/check-flagged-mvp-routes.py
# confirmed the line against the current-edition official GeoBC map (decision 2026-12-20: current regulation governs).
check=out.parent/'mvpr-edition-check.json'
confirmed={(r['key'],r['wmu']):r for r in (json.loads(check.read_text()) if check.exists() else []) if r['verdict']=='confirmed'}
records=[];skipped=[]
geod=Geod(ellps='WGS84')
sha=hashlib.sha256(raw).hexdigest()
for f in data['features']:
 p=f['properties']; gis_mn=p['MAP_NUMBER']
 ok={u:c for (k,u),c in confirmed.items() if k==f"MVPR-R{p['MPRR_SYSID']}"}
 if p['EXPIRY_DATE'] or (gis_mn not in links and not ok):
  skipped.append((p['MPRR_SYSID'],gis_mn));continue
 g=shape(f['geometry']); assert g.is_valid
 for u in re.findall(r'\b[1-8]-\d{1,2}\b',p['MU_NUMBER'] or ''):
  if u not in units:continue
  mn=gis_mn;edition=''
  if gis_mn not in links:
   if u not in ok:continue
   c=ok[u];mn=c['lawMap'];assert mn in links,mn
   edition=f" GIS line cites Map {gis_mn}; checked against the current official Map {mn} (GeoBC georeferenced PDF): {round(c['within50m']*100)} % of the line within 50 m of its highlighted road, matching colour."
  w=units[u]
  pieces=lines(g.intersection(box(*w.bounds)).intersection(w))
  if not pieces:continue
  a=MultiLineString(pieces) if len(pieces)>1 else pieces[0]
  assert a.is_valid and a.length>0
  status=p['ACCESS_STATUS'];closed=status.startswith('Closed')
  desc=(p['ACCESS_DESCRIPTION'] or status)+'. '+('See the official map and regulation for vehicle, date, width and other exceptions. Line represents the route centerline; it is not a legal boundary or permission to hunt.')+edition
  width=re.search(r'within\s+(\d+)\s*m',str(p['ACCESS_RANGE']),re.I)
  label=status+(' · '+width[1]+' m from road' if width else '')
  reg=u.split('-')[0]
  if reg=='7':
   n=int(u.split('-')[1]);reg='7A' if 1<=n<=18 or 23<=n<=30 or 37<=n<=41 else '7B'
  records.append(dict(type='Feature',geometry=mapping(a),properties=dict(id='Route '+str(p['MPRR_SYSID']),wmu=u,category='route',closedRoute=closed,title=p['REGULATION_GEOGRAPHIC_NAME']+(' · '+p['ROAD_NAME'].strip() if (p['ROAD_NAME'] or '').strip() and p['ROAD_NAME'].strip()!=p['REGULATION_GEOGRAPHIC_NAME'] else ''),label=label,dates=p['ACCESS_RANGE'] or 'Check regulation',description=desc,status='government-spatial-preview',source=links[mn],sourceData=dataset,regulation=law,reference=f"Schedule {p['SCHEDULE']}, section {p['SECTION']} · Map {mn}",synopsis=pdfs[reg],sourceSha256=sha,featureId=f['id'],lengthM=round(geod.geometry_length(a),1))))
assert len({(f['properties']['id'],f['properties']['wmu']) for f in records})==len(records)
out.write_text(json.dumps(dict(type='FeatureCollection',features=records),separators=(',',':')))
print('Validated',len(records),'WMU-clipped routes in',len(set(f['properties']['wmu'] for f in records)),'WMUs. Source records skipped due to unmatched map:',skipped,flush=True)
print('7-43',[(f['properties']['label'],f['properties']['reference']) for f in records if f['properties']['wmu']=='7-43'],flush=True)

