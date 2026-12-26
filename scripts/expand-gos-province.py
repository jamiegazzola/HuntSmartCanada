"""Conservative province-wide MVPR source inventory, with explicit review reasons.
Published GIS is a planning preview, not a legal determination.
"""
import hashlib, html, json, re, urllib.parse
from pathlib import Path
from collections import Counter, defaultdict
from functools import lru_cache
from pyproj import Transformer
from shapely.geometry import shape,mapping,box
from shapely.ops import transform,unary_union
from shapely.validation import make_valid

root=Path(__file__).resolve().parent.parent
base=root/'source-data/bc-harvest/gos-zone-pilot'
cache=Path.home()/'Library/Caches/HuntSmart/gos-sources'
law='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/18_2024'
raw=(cache/'mvp-province.geojson').read_bytes()
raw_route=(cache/'mvp-routes-province.geojson').read_bytes()
data=json.loads(raw); route_source=json.loads(raw_route)
assert len(data['features'])==int(data['totalFeatures']) and len(route_source['features'])==int(route_source['totalFeatures'])
lawhtml=(cache/'mvp-law-current.html').read_text()
sha=hashlib.sha256(raw).hexdigest()
links={m:urllib.parse.urljoin(law,html.unescape(u)) for m,u in re.findall(r'Map No\.\s*([\w/-]+)</td>\s*<td[^>]*>\s*<a href="([^"]+)"',lawhtml)}
blocks=defaultdict(list)
for match in re.finditer(r'<div class="section"><a name="section(\d+)"></a>(.*?)(?=<div class="section">|</div>\s*</div>\s*<h[234]|$)',lawhtml,re.S):
 text=' '.join(html.unescape(re.sub('<[^>]+>',' ',match[2])).split())
 text=re.split(r' Schedule \d+ \[| Schedule 8 Maps',text)[0]
 blocks[match[1]].append(text)
def matches(p):
 m=p['MAP_NUMBER']; section=re.sub(r'[a-z]+$','',p['SECTION']); stem=m.split('/')[0]
 exact=[x for x in blocks[section] if re.search(r'Map(?: No\.)? '+re.escape(m)+r'(?!\d)',x)]
 if len(exact)==1:return exact[0],False
 alternate=[x for x in blocks[section] if re.search(r'Map(?: No\.)? '+re.escape(stem)+r'/\d+',x)]
 if len(alternate)==1:return alternate[0],True
 return None,False

def units_named(t):
 result=set()
 for m in re.finditer(r'\b([1-8])-(\d{1,2})(?:\s*(?:to|through|–)\s*\1-(\d{1,2}))?\b',t):
  a=int(m[2]);b=int(m[3] or a)
  if a<=b<=99:result.update(f'{m[1]}-{n}' for n in range(a,b+1))
 return result

src=(root/'site/bc-wmu-geojson.js').read_text()
units={f['properties']['wmu_id']:make_valid(shape(f['geometry'])) for f in json.loads(src[src.index('{'):src.rindex('}')+1])['features']}
def region(u):
 r,n=map(int,u.split('-'))
 return ('7A' if 1<=n<=18 or 23<=n<=30 or 37<=n<=41 else '7B') if r==7 else str(r)
pdfs={r['region']:r['url'] for r in json.loads((base/'census.json').read_text())['rows'] if r['group']=='Regional PDFs'}
def spatial_units(p):
 t=p['MU_NUMBER'] or ''
 if t.startswith('all in Region'):
  regset=set(re.findall(r'\b[1-8](?:A|B)?\b',t))
  return {u for u in units if region(u) in regset}
 return units_named(t)&set(units)

def legal_units(t):
 # Remove map identifiers before extracting WMU ranges.
 t=re.sub(r'Map(?: No\.)?\s*[\w/-]+','',t)
 if re.search(r'\bRegions?\s+[1-8]',t):
  m=re.search(r'\bRegions?\s+([1-8](?:[AB])?(?:\s*(?:,|and)\s*[1-8](?:[AB])?)*)',t)
  rs=set(re.findall(r'[1-8][AB]?',m[1])) if m else set()
  return units_named(t)|{u for u in units if region(u) in rs or u.split('-')[0] in rs}
 return units_named(t)
def poly(g):
 if g.geom_type in ('Polygon','MultiPolygon'):return g
 return unary_union([poly(x) for x in getattr(g,'geoms',[]) if x.geom_type in ('Polygon','MultiPolygon','GeometryCollection')])
def valid(g):return poly(make_valid(g))
proj=Transformer.from_crs(4326,3005,always_xy=True); inv=Transformer.from_crs(3005,4326,always_xy=True)
@lru_cache(None)
def projected(u):return valid(transform(proj.transform,valid(units[u])))
labels={'Motor Vehicle Closed Areas':'Motor vehicle restriction','Motor Vehicle Hunting Closed Areas':'Motor vehicle hunting restriction','ATV and Electric Bicycle Hunting Closed Areas':'ATV/e-bike hunting restriction','ATV, Electric Bicycle and Snowmobile Closed Areas':'ATV/e-bike/snowmobile restriction','ATV, Electric Bicycle and Snowmobile Hunting Closed Areas':'ATV/e-bike/snowmobile hunting restriction','Snowmobile Closed Areas':'Snowmobile restriction','Snowmobile Hunting Closed Areas':'Snowmobile hunting restriction'}
baseline=json.loads((base/'restrictions-pilot-baseline.json').read_text())['features']
records=list(baseline)
old={(f['properties'].get('featureId'),f['properties']['wmu']) for f in baseline}
routes=json.loads((base/'routes.json').read_text())['features']
route_map={(x['properties']['wmu'],x['properties']['reference'].split('Map ')[-1]) for x in routes}
audit=[]; unit_review=defaultdict(list)
def note(kind,p,reason,us):
 row=dict(kind=kind,id=p.get('MPRA_SYSID',p.get('MPRR_SYSID')),name=p['REGULATION_GEOGRAPHIC_NAME'],map=p['MAP_NUMBER'],reason=reason,units=sorted(us))
 audit.append(row)
 for u in us:unit_review[u].append(row)
for j,f in enumerate(data['features']):
 p=f['properties']; i=p['MPRA_SYSID']; mn=p['MAP_NUMBER']; us=spatial_units(p); text,edition=matches(p)
 if p['EXPIRY_DATE']:note('area',p,'Expired source record',us);continue
 if mn not in links or not text:note('area',p,'Unmatched regulation map or section',us);continue
 legal=legal_units(text)
 if us-legal:note('area',p,'GIS WMU list differs from written regulation; excluded unmatched units',us-legal)
 us&=legal
 if not us:note('area',p,'No concordant WMU in source and legal text',spatial_units(p));continue
 if edition:note('area',p,'Map index and written section cite different editions; preview only',us)
 dates=p['EFFECTIVE_DESCRIPTION']
 if dates=='Road Closure':
  missing={u for u in us if (u,mn) not in route_map and (f['id'],u) not in old}
  if missing:note('area',p,'Road-only source has no matching imported line; verify official map',missing)
  continue
 if dates.startswith('Open '):note('area',p,'Permitted-use polygon, not a closure; separate mapping review required',us);continue
 # Do not turn access exceptions into closures. Retain previously checked pilot geometry.
 if p['PROHIBITION_TYPE'] not in labels:note('area',p,'Unknown prohibition type',us);continue
 g=valid(shape(f['geometry']))
 for u in sorted(us):
  if (f['id'],u) in old:continue
  try:
   q=valid(g.intersection(box(*units[u].bounds)))
   if q.is_empty:note('area',p,'No polygon intersects listed WMU', {u});continue
   w=projected(u);a=valid(transform(proj.transform,q)).intersection(w)
   a=valid(valid(valid(a).simplify(12,preserve_topology=True)).intersection(w))  # simplify can emit invalid rings (Dutch Creek, MPRA 171)
   if a.is_empty or a.area<1000:note('area',p,'Negligible or no intersection; check source and boundary', {u});continue
   if not a.is_valid or a.difference(w).area/max(a.area,1)>.00001:note('area',p,'Geometry validation failed',{u});continue
  except Exception as e:note('area',p,'Geometry processing failed: '+str(e)[:120],{u});continue
  kind=p['PROHIBITION_TYPE']; label=labels[kind];ds='Year-round' if dates=='Closed Year Round' else 'Year-round without a permit' if dates=='Closed Year Round without a permit' else re.sub(r'^Closed ','',dates,flags=re.I)
  desc='Applies to '+('hunting and related transportation using the indicated vehicles' if 'Hunting' in kind else 'the use of the indicated vehicles')+'. This is not a general hunting closure.'
  if 'except' in text.lower():desc+=' Specific exceptions apply; check official map, dates, vehicles and other conditions.'
  if i==347:desc+=' Existing roads or trails and snowmobiles are exempt.'
  if edition:desc+=' Written section and map index refer to different editions; review current regulation.'
  rid='MVP '+mn+' · '+str(i)
  records.append(dict(type='Feature',geometry=mapping(transform(inv.transform,a)),properties=dict(id=rid,wmu=u,category='access',title=p['REGULATION_GEOGRAPHIC_NAME'],label=label,dates=ds,description=desc,status='government-spatial-preview',source=links[mn],sourceData='https://catalogue.data.gov.bc.ca/dataset/motor-vehicle-prohibition-regulation-areas',regulation=law,reference=f"Schedule {p['SCHEDULE']}, section {re.sub(r'[a-z]+$','',p['SECTION'])} · Map {mn}",synopsis=pdfs[region(u)],synopsisId='',sourceSha256=sha,featureId=f['id'],areaKm2=round(a.area/1e6,3))))
 if j%40==0:print('Scanned area source',j+1,'/',len(data['features']),'mapped',len(records),flush=True)

from gulf_reserve import reserve
records.append(reserve(root,cache,pdfs['1']))
# Audit every original route and existing imported route against source and parent.
areas_by_key=defaultdict(list)
for f in records:
 p=f['properties'];areas_by_key[(p['wmu'],p['reference'].split('Map ')[-1])].append(p)
route_index={x['id']:x['properties'] for x in route_source['features']}
represented={f['properties']['featureId'] for f in routes}
for f in route_source['features']:
 p=f['properties'];us=spatial_units(p)
 if f['id'] not in represented:note('route',p,'Source not represented in map; expired, unmatched or no intersection',us)
for f in routes:
 prop=f['properties'];p=route_index[prop['featureId']];u=prop['wmu'];text,edition=matches(p)
 if not text or u not in legal_units(text):
  note('route',p,'Written regulation does not independently confirm GIS WMU; review route', {u})
 # Routes whose edition was checked against the current official map carry that map in their reference (prepare-gos-routes.py).
 mn=prop['reference'].split('Map ')[-1];checked=mn!=p['MAP_NUMBER']
 if edition and not checked:note('route',p,'Map index and written section cite different editions; preview only',{u})
 parent=areas_by_key[(u,mn)]
 if not prop['closedRoute'] and not parent:
  note('route',p,'Open route has no mapped associated area; verify access context',{u})
# The original 92 reviewed local examples remain intact; additions are source-backed previews.
assert len({(f['properties']['wmu'],f['properties']['id']) for f in records})==len(records)
assert len(records)>=len(baseline)
coverage={}
for u in sorted(units,key=lambda u:tuple(map(int,u.split('-')))):
 coverage[u]={'areas':sum(f['properties']['wmu']==u for f in records),'routes':sum(f['properties']['wmu']==u for f in routes),'review':len(unit_review[u])}
out={'type':'FeatureCollection','features':records}
report=dict(sourceAreaRecords=len(data['features']),sourceRouteRecords=len(route_source['features']),sourceAreaSha256=sha,sourceRouteSha256=hashlib.sha256(raw_route).hexdigest(),legalSha256=hashlib.sha256(lawhtml.encode()).hexdigest(),areaFeatures=len(records),routeFeatures=len(routes),uniqueAreaSourceIds=len(set(f['properties'].get('featureId') for f in records if f['properties']['category']=='access')),uniqueRouteSourceIds=len(represented),units=coverage,review=audit,reviewReasons=dict(Counter(r['reason'] for r in audit)))
for path,obj in [(base/'restrictions-province.json',out),(base/'restriction-coverage.json',report)]:
 tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(obj,separators=(',',':')));tmp.replace(path)
print('PROVINCE',json.dumps({k:v for k,v in report.items() if k not in ['units','review','sourceAreaSha256','sourceRouteSha256','legalSha256']}), 'WMUs with areas',sum(v['areas']>0 for v in coverage.values()),'WMUs with any',sum(v['areas']+v['routes']>0 for v in coverage.values()),flush=True)
