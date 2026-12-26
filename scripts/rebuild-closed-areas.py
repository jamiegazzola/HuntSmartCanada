"""Rebuild Closed Areas Regulation (B.C. Reg. 76/84) areas from their legal descriptions with official BC GIS.

Only descriptions that official layers express exactly are rebuilt: whole named islands, whole named lakes (and set
distances from them), named highways or forest roads between official boundaries, park boundaries, reserve buffers and
electoral areas. Descriptions that end at unmapped points ("the gate", "approximately 3 km"), follow lot lines, or
need elevation data are left for review. Texts: parse-closed-areas-regulation.py (live bclaws consolidation current to Dec 15, 2026).
Layers (BC WFS, cached under gos-sources/georef-wfs): FWA lakes, islands and streams; Digital Road Atlas; FTEN forest
road sections; ABMS municipalities and electoral areas; CLAB Indian reserves; TANTALIS parks.
Writes closed-areas-rebuilt.json and closed-areas-rebuilt-audit.json."""
import json,re,hashlib,subprocess,urllib.parse
from pathlib import Path
from shapely.geometry import shape,mapping,Point
from shapely.ops import unary_union,transform,linemerge,substring
from shapely.validation import make_valid
from shapely import force_2d
from pyproj import Transformer
root=Path(__file__).resolve().parent.parent;base=root/'source-data/bc-harvest/gos-zone-pilot'
cache=Path.home()/'Library/Caches/HuntSmart/gos-sources';(cache/'georef-wfs').mkdir(exist_ok=True)
INV=Transformer.from_crs(3005,4326,always_xy=True).transform;FWD=Transformer.from_crs(4326,3005,always_xy=True).transform
src=(root/'site/bc-wmu-geojson.js').read_text()
W={f['properties']['wmu_id']:make_valid(transform(FWD,shape(f['geometry']))) for f in json.loads(src[src.index('{'):src.rindex('}')+1])['features']}
CAR={f"{r['schedule']}-{r['section']}":r for r in json.loads((base/'closed-areas-regulation.json').read_text())}
GN=json.loads((cache/'bc-geographic-names-3005.json').read_text())
def wfs(layer,cql,props='*'):
  q=dict(service='WFS',version='1.0.0',request='GetFeature',typeName='pub:'+layer,outputFormat='json',srsName='EPSG:3005',CQL_FILTER=cql)
  if props!='*':q['propertyName']=props
  q=urllib.parse.urlencode(q);f=cache/'georef-wfs'/(layer.split('.')[-1]+'-'+hashlib.sha256(q.encode()).hexdigest()[:16]+'.json')
  if not f.exists():
    for attempt in range(3):
      b=subprocess.check_output(['curl','-fsSL','--retry','2','--max-time','300','https://openmaps.gov.bc.ca/geo/pub/ows?'+q])
      try:json.loads(b);break
      except ValueError:b=None
    assert b,'WFS returned no JSON for '+layer
    f.write_bytes(b)
  return [make_valid(force_2d(shape(x['geometry']))) for x in json.loads(f.read_bytes())['features'] if x['geometry']]
def bbox(g,pad=0):b=g.buffer(pad).bounds;return f"BBOX({{}},{b[0]},{b[1]},{b[2]},{b[3]})"
def area(*mus):return unary_union([W[m] for m in mus])
def place(name,kinds=None):
  c=[(x,y) for n,t,cat,pos,x,y in GN if n==name and (not kinds or any(k in t for k in kinds))]
  assert c,name;return c
def esc(s):return s.replace("'","''")
def lake(name,near):
  g=[x for x in wfs('WHSE_BASEMAPPING.FWA_LAKES_POLY',bbox(near,20000).format('GEOMETRY')+f" AND GNIS_NAME_1='{esc(name)}'",'GNIS_NAME_1,GEOMETRY')]
  g=[x for x in g if x.distance(near)<15000];assert g,name
  return unary_union(g)
def island(name,near):
  g=[x for x in wfs('WHSE_BASEMAPPING.FWA_ISLANDS_POLY',bbox(near,20000).format('GEOMETRY')+f" AND GNIS_NAME_1='{esc(name)}'",'GNIS_NAME_1,GEOMETRY')]
  g=[x for x in g if x.distance(near)<15000];assert len(g)>=1,name
  return unary_union(g)
def muni(name):
  g=wfs('WHSE_LEGAL_ADMIN_BOUNDARIES.ABMS_MUNICIPALITIES_SP',f"ADMIN_AREA_NAME='{esc(name)}'",'ADMIN_AREA_NAME,SHAPE');assert g,name;return unary_union(g)
def park(name):
  for x in sorted((cache/'registry').glob('TA_PARK_ECORES_PA_SVW-*.json')):
    for f in json.loads(x.read_text())['features']:
      if f['properties']['PROTECTED_LANDS_NAME']==name:return make_valid(shape(f['geometry']))
  raise KeyError(name)
def hwy(num,near,pad=30000):
  # Shared stretches carry combined numbers such as '1+5+97'.
  cond=f"(HIGHWAY_ROUTE_NUMBER='{num}' OR HIGHWAY_ROUTE_NUMBER LIKE '{num}+%' OR HIGHWAY_ROUTE_NUMBER LIKE '%+{num}' OR HIGHWAY_ROUTE_NUMBER LIKE '%+{num}+%')"
  g=wfs('WHSE_BASEMAPPING.DRA_DGTL_ROAD_ATLAS_MPAR_SP',bbox(near,pad).format('GEOMETRY')+' AND '+cond,'HIGHWAY_ROUTE_NUMBER,GEOMETRY');assert g,num;return unary_union(g)
def dra(name,near,pad=30000):
  g=wfs('WHSE_BASEMAPPING.DRA_DGTL_ROAD_ATLAS_MPAR_SP',bbox(near,pad).format('GEOMETRY')+f" AND ROAD_NAME_FULL='{esc(name)}'",'ROAD_NAME_FULL,GEOMETRY');assert g,name;return unary_union(g)
def fsr(name,near,spurs=False):
  """Forest road by FTEN section name; with spurs, also its numbered spur sections (e.g. MURDO 1900). Falls back to the road atlas."""
  cond=f"ROAD_SECTION_NAME='{esc(name)}'"+(f" OR ROAD_SECTION_NAME LIKE '{esc(name)} %'" if spurs else '')
  g=wfs('WHSE_FOREST_TENURE.FTEN_ROAD_SECTION_LINES_SVW',bbox(near,5000).format('GEOMETRY')+f" AND ({cond}) AND LIFE_CYCLE_STATUS_CODE='ACTIVE'",'ROAD_SECTION_NAME,GEOMETRY')
  g=[x for x in g if x.distance(near)<1]
  if not g:
    g=wfs('WHSE_BASEMAPPING.DRA_DGTL_ROAD_ATLAS_MPAR_SP',bbox(near,5000).format('GEOMETRY')+f" AND ROAD_NAME_FULL ILIKE '{esc(name.title())}%'",'ROAD_NAME_FULL,GEOMETRY')
    g=[x for x in g if x.distance(near)<1]
  assert g,name;return unary_union(g)
def stream(name,near):
  g=wfs('WHSE_BASEMAPPING.FWA_STREAM_NETWORKS_SP',bbox(near,10000).format('GEOMETRY')+f" AND GNIS_NAME='{esc(name)}'",'GNIS_NAME,GEOMETRY');assert g,name;return unary_union(g)
def between(line,a,b,remove=(),tol=80):
  """Parts of `line` outside polygons a, b (and `remove`) that connect a and b."""
  rest=line.difference(unary_union([a,b,*remove]).buffer(1))
  parts=list(getattr(linemerge(rest) if rest.geom_type=='MultiLineString' else rest,'geoms',[rest]))
  keep=[p for p in parts if p.distance(a)<50 or p.distance(b)<50]
  # grow from pieces touching a until b is reached
  net=unary_union(parts);comp=[c for c in getattr(net.buffer(30),'geoms',[net.buffer(30)]) if c.distance(a)<tol and c.distance(b)<tol]
  assert comp,'no connected run between the two boundaries'
  return unary_union([p for p in parts if any(p.intersects(c) for c in comp)])
def from_point(line,pt,dist,direction):
  """`dist` metres of the merged line starting at pt, heading north/south."""
  m=linemerge(line) if line.geom_type=='MultiLineString' else line
  if m.geom_type=='MultiLineString':m=max(m.geoms,key=lambda g:g.distance(pt)*-1)
  d=m.project(pt);a=substring(m,d,d+dist);b=substring(m,max(0,d-dist),d)
  pick=max([a,b],key=lambda s:(s.centroid.y if direction=='north' else -s.centroid.y))
  return pick
R={}  # key -> (geometry, how, caveat)
def add(key,g,how,caveat=''):R[key]=(make_valid(g),how,caveat)
mu=lambda *m:area(*m)
# Forest service road corridors (Crown land only: private parcels are not subtracted)
CROWN='The regulation applies to Crown land only; private parcels inside the corridor are not removed.'
add('5.1-3',unary_union([fsr(n,mu('2-3')) for n in ['LIUMCHEN EAST','LITTLE TAMIHI','LIUMCHEN WEST','LITTLE TAMIHI 1000']]).buffer(400).intersection(mu('2-3')),'400 m of the FTEN road sections named in s.3',CROWN)
add('5.1-6',unary_union([fsr(n,mu('2-3'),True) for n in ['JONES LAKE','LORENZETTA']]).buffer(400).intersection(mu('2-3')),'400 m of the FTEN road sections named in s.6 and their active numbered spur sections',CROWN+' Spurs are taken as the active FTEN sections carrying the road name plus a number.')
add('5.1-8',unary_union([fsr(n,mu('2-8'),True) for n in ['LOST CREEK','LOST','TEREPOCKI','LEASE','MURDO','MOUNT KETTLEY','SALSBURY']]).buffer(400).intersection(mu('2-8')),'400 m of the FTEN road sections named in s.8 and their active numbered spur sections',CROWN+' Spurs are taken as the active FTEN sections carrying the road name plus a number (LOST nnnn for Lost Creek).')
mission=muni('City of Mission')  # the regulation's 'District of Mission' is now the City of Mission
add('5.1-7',fsr('FLORENCE LAKE',mu('2-8')).difference(mission).buffer(400).intersection(mu('2-8')).difference(mission),'400 m of Florence Lake FSR north of the City (formerly District) of Mission',CROWN+' Spur roads are not drawn.')
skagit=park('SKAGIT VALLEY PARK');eureka=stream('Eureka Creek',mu('2-2'))
ss=fsr('SILVER SKAGIT',mu('2-2'));ss=ss.difference(skagit)
cut=[p for p in getattr(ss.difference(eureka.buffer(5)),'geoms',[ss])]
add('5.1-2',unary_union([p for p in cut if p.distance(skagit)<50]).buffer(400).intersection(mu('2-2')),'400 m of Silver Skagit FSR between Eureka Creek and Skagit Valley Park',CROWN)
# Highways between official boundaries
hope=muni('District of Hope');princeton=muni('Town of Princeton');manning=park('E.C. MANNING PARK')
h3=hwy('3',unary_union([hope,princeton,manning]),20000)
gap=h3.distance(hope)
add('3-9',unary_union([between(h3,hope,manning,[princeton],tol=1500),between(h3,manning,princeton,[hope])]).buffer(400),'0.4 km of Highway 3, Hope–Manning Park and Manning Park–Princeton',f'In the road atlas Highway 3 begins {gap/1000:.1f} km from the District of Hope boundary; that stretch is not drawn.' if gap>100 else '')
squam=muni('District of Squamish');whis=muni('Resort Municipality of Whistler')
add('3-63',between(hwy('99',unary_union([squam,whis]),5000),squam,whis).buffer(400),'400 m of Highway 99 between Squamish and Whistler','Measured from the highway centreline; the road allowance is a few metres wider.')
pc=unary_union([Point(x,y) for x,y in place('Peachland')]).buffer(8000);ag=unary_union([Point(x,y) for x,y in place('Aspen Grove')]).buffer(8000)
c97=hwy('97C',unary_union([pc,ag]),15000);h5=hwy('5A',ag,20000);h97=hwy('97',pc,20000)
add('3-38',between(c97,h97.buffer(60),h5.buffer(60),tol=200).buffer(400).intersection(mu('8-8','3-12','8-6')),'0.4 km of Highway 97C between Highway 97 (Peachland) and the Aspen Grove junction','The regulation says the junction with Highway 5 near Aspen Grove; in the road atlas the Connector meets Highway 5A at Aspen Grove (Highway 5 is 5.8 km away), so that junction is used.')
stone=park('STONE MOUNTAIN PARK')
add('3-25',stone.intersection(hwy('97',stone,5000).buffer(1600)),'Stone Mountain Park within 1.6 km of the Alaska Highway (Highway 97)')
tw=park('TWEEDSMUIR PARK');yc=stream('Young Creek',tw)
h20=hwy('20',tw,5000).intersection(tw.buffer(1))
parts=list(getattr(h20.difference(yc.buffer(5)),'geoms',[h20]))
west=min(parts,key=lambda p:p.centroid.x)
add('7-15',west.buffer(400).intersection(tw).intersection(mu('5-11')),'0.4 km of Highway 20 inside Tweedsmuir Park, west of Young Creek')
# Schedule 9 s.22: shot only within 0.4 km of named highways (parts with official end points)
def pt(name,kinds=None):return unary_union([Point(x,y) for x,y in place(name,kinds)])
def junction(a,b,near):
  x=a.intersection(b.buffer(25));assert not x.is_empty,'no junction';return min(getattr(x,'geoms',[x]),key=lambda g:g.distance(near)).centroid.buffer(150)
prov=unary_union([W[u] for u in W]).buffer(2000)
parts22={}
pr=muni('City of Prince Rupert');h16=hwy('16',prov,0)
parts22['a']=unary_union([g for g in getattr(h16.difference(pr),'geoms',[]) if g.centroid.x>pr.bounds[0]])
h37=hwy('37',prov,0);parts22['b+d']=h37.difference(muni('District of Kitimat'))
h97=hwy('97',prov,0);cw=stream('Cottonwood River',pt('Quesnel',['City']).buffer(40000));yc=h97.intersection(cw.buffer(30)).centroid.y
parts22['c']=unary_union([g for g in getattr(h97,'geoms',[h97]) if g.centroid.y>yc])
h29=hwy('29',prov,0)
parts22['e']=between(h29,junction(h29,h97,pt('Chetwynd',['District Municipality'])),junction(h29,h97,pt('Charlie Lake',['Lake'])),tol=400)
parts22['g']=hwy('35',pt('Burns Lake',['Village']),60000)
h6=hwy('6',prov,0);bc=stream('Bench Creek',h6.buffer(3000));bt=stream('Banting Creek',h6.buffer(3000))
xb=h6.intersection(bc.buffer(20));xt=h6.intersection(bt.buffer(20))
parts22['h']=between(h6,xb.centroid.buffer(40),xt.centroid.buffer(40))  # the single Hwy 6 crossing of each creek
h5=hwy('5',prov,0);kam=pt('Kamloops',['City'])
h1=hwy('1',kam,20000);h5o=h5.difference(h1.buffer(30))
x=h5o.intersection(h1.buffer(80));kj=min([q for q in getattr(x,'geoms',[x]) if q.distance(kam)<30000],key=lambda g:g.distance(hope)).centroid.buffer(300)  # the Coquihalla's junction with Highway 1, on the Hope side
parts22['j']=between(h5o,hope,kj,tol=1500)
parts22['m']=hwy('27',pt('Fort St. James',['District Municipality']),80000)
parts22['n']=hwy('39',pt('Mackenzie',['District Municipality']),60000).difference(muni('District of Mackenzie'))
parts22['r']=hwy('37A',pt('Stewart',['District Municipality']),80000).difference(muni('District of Stewart'))
parts22['s']=hwy('118',pt('Granisle',['Village']),60000)
print('9-22 parts km',{k:round(v.length/1000) for k,v in parts22.items()})
add('9-22',unary_union(list(parts22.values())).buffer(400),'0.4 km of Highways 16 (Prince Rupert–Alberta), 37 (outside Kitimat), 97 (north of the Cottonwood River), 29 (Chetwynd–Charlie Lake), 35, 6 (Bench–Banting creeks), 5 (Hope–Kamloops), 27, 39, 37A and 118',
  'Paragraphs (i), (k), (l), (o), (p), (q) and (t) end at points not in official GIS and are not drawn (Tibbles Road and West Fraser Road have their own official maps). Measured from the road centreline; the road allowance is slightly wider.')

# Schedule 5 s.28(7)(b) and (d)
from shapely.ops import linemerge
from shapely.geometry import LineString
def sided(line,west_m,east_m):
  """Corridor west_m to the west and east_m to the east of a roughly north-south line."""
  m=linemerge(line) if line.geom_type!='LineString' else line
  out=[]
  for l in getattr(m,'geoms',[m]):
    if l.coords[0][1]>l.coords[-1][1]:l=LineString(l.coords[::-1])   # run south to north: left is west
    out+=[l.buffer(west_m,single_sided=True),l.buffer(-east_m,single_sided=True),l.buffer(min(west_m,east_m))]
  return unary_union(out)
wv=muni('District Municipality of West Vancouver');sq=muni('District of Squamish')
h99=between(hwy('99',unary_union([wv,sq]),10000),wv,sq,tol=200)
print('5-28 km: 99',round(h99.length/1000))
add('5-28',sided(h99,400,1000),'Highway 99 from West Vancouver to Squamish (0.4 km west, 1.0 km east of the centreline)',
  'Subsections (5) and (6), the Hemlock Valley Recreation Area Road (50 m and 150 m either side of the "second bridge across Sakwi Creek"), are not drawn: the bridge is not in official GIS. '
  'Paragraph (7)(d), 0.4 km of Highway 113 from Terrace to Gingolx, was repealed by B.C. Reg. 97/2026 (July 1, 2026) and replaced by Schedule 3 s.69 (Closed Area No. 3-69/26) and the Schedule 9 s.22 map 9-22u/26; those official maps are shown instead.')

# Reserves, electoral areas, parks
ir=wfs('WHSE_ADMIN_BOUNDARIES.CLAB_INDIAN_RESERVES',"ENGLISH_NAME LIKE 'EAST MOBERLY LAKE%'",'ENGLISH_NAME,GEOMETRY');ir=unary_union(ir)
add('3-60',ir.buffer(400).difference(ir).intersection(mu('7-31','7-32')),'400 m around East Moberly Lake 169 Indian Reserve (reserve itself excluded)')
ea=wfs('WHSE_LEGAL_ADMIN_BOUNDARIES.ABMS_ELECTORAL_AREAS_SP',"ADMIN_AREA_NAME='FVRD Electoral Area H'",'ADMIN_AREA_NAME,SHAPE')
if ea:add('5-49',unary_union(ea),'Electoral Area H, Fraser Valley Regional District')
add('6-4',park('GARIBALDI PARK'),'Garibaldi Park boundary (Jan 1 – Aug 31)')
NOTBUILT={'5-115':'No park named Mount Judge Howay Park in the TANTALIS registry (possibly renamed); not rebuilt'}
# Islands (above the mean low-water mark is the FWA island polygon at its mapped shoreline)
for k,name,m in [('3-17','North Thormanby Island','2-16'),('3-53','De Courcy Island','1-1'),('3-58','Mudge Island','1-1'),('5-44','Link Island','1-1'),('9-23','Savary Island','2-16'),('11-3','Keats Island','2-16'),('5-11','Bowen Island','2-16')]:
  add(k,island(name,mu(m)),f'{name} (Freshwater Atlas island polygon)','Shoreline is the mapped FWA coastline, not a surveyed low- or high-water mark.')
# Lakes and set distances from them
k=[lake(n,mu('3-28')) for n in ['McQueen Lake','Griffin Lake','Isobel Lake']]
add('5-4',unary_union(k).buffer(1000).intersection(mu('3-28')),'1 km of McQueen, Griffin and Isobel lakes (FWA)')
cl=lake('Charlie Lake',unary_union([Point(x,y) for x,y in place('Charlie Lake',['Lake'])]))
add('5-20',cl.buffer(91),'Charlie Lake and 91 m of its shore (FWA)','The Stoddard Creek part (Charlie Lake to Road 114) is not drawn.')
def nearest_lake(name,town,kinds=None,maxd=25000):
  """The single FWA lake called `name` nearest the named town (disambiguates same-named lakes)."""
  pts=[Point(x,y) for x,y in place(town,kinds)]
  best=None
  for pt in pts:
    for g in wfs('WHSE_BASEMAPPING.FWA_LAKES_POLY',bbox(pt,maxd).format('GEOMETRY')+f" AND GNIS_NAME_1='{esc(name)}'",'GNIS_NAME_1,GEOMETRY'):
      for c in getattr(g,'geoms',[g]):
        d=c.distance(pt)
        if d<maxd and (best is None or d<best[0]):best=(d,c,town)
  assert best,(name,town);return best
LAKES=[('5-9','Logan Lake','Logan Lake',['District Municipality','Municipality']),('5-34','Rose Lake','Williams Lake',['City']),
 ('5-73','Michael Lake','Ladysmith',['Town']),('6-3','Cultus Lake','Chilliwack',['City'])]
for k,name,town,kinds in LAKES:
  try:
    d,L,t=nearest_lake(name,town,kinds)
    add(k,L,f'{name} (FWA lake polygon nearest {t}, {d/1000:.1f} km)','Shoreline is the mapped FWA lake edge, not a surveyed high-water mark.'+(' Michael Lake is taken as the one nearest Ladysmith in Oyster Land District.' if k=='5-73' else ''))
  except (AssertionError,KeyError) as e:print('skip',k,name,e)
feats=[];audit=[]
for key,r in CAR.items():
  rec=dict(key=key,name=r['name'],schedule=r['schedule'],category=r['category'],mus=r['mus'],url=r['url'])
  if key in R:
    g,how,cav=R[key]
    units=[u for u,w in W.items() if w.intersects(g) and w.intersection(g).area>max(2000,0.005*g.area)]
    rec.update(rebuilt=True,how=how,caveat=cav,units=units,areaKm2=round(g.area/1e6,3))
    if r['mus']:
      cited={m.replace('-0','-') for m in r['mus']};miss=cited-set(units)
      if miss:rec['note']='Cited M.U. '+', '.join(sorted(miss))+' not reached by the rebuilt shape'
    label={'No hunting':'No shooting or hunting' if 'shooting' in r['kind'].lower() else 'No hunting','No shooting':'No shooting','Weapon restriction':'No rifles' if 'rifles' in r['kind'] else 'Non-toxic shot only' if 'Non-toxic' in r['kind'] else 'Shot only'}[r['category']]
    seasonal=re.search(r'during the period ([A-Z][a-z]+ \d+ to [A-Z][a-z]+ \d+)',r['text'])
    for u in units:
      q=make_valid(g.intersection(W[u]));q=unary_union([x for x in getattr(q,'geoms',[q]) if x.geom_type in('Polygon','MultiPolygon')])
      if q.is_empty:continue
      q=make_valid(q.simplify(5,preserve_topology=True))
      feats.append(dict(type='Feature',geometry=mapping(transform(INV,q)),properties=dict(id=f"CAR {r['schedule']}-{r['section']}",wmu=u,category='closure',title=r['name'],
        label=label+' · '+r['kind'].split(' ')[0].lower() if 'easonal' in r['kind'] else label,dates=seasonal[1].replace(' to ',' – ') if seasonal else 'Year-round',
        description=f"{r['kind']} area: Closed Areas Regulation Schedule {r['schedule']} s.{r['section']}. Rebuilt from the legal description: {how}. {cav} Checked in the bclaws consolidation current to {r['current']}.".replace('  ',' '),
        status='government-spatial-preview',source=r['url'],regulation=r['url'],reference=f"B.C. Reg. 76/84 Sch {r['schedule']} s.{r['section']}",featureId=f"car:{key}",lawKey=r['id'],areaKm2=round(q.area/1e6,3))))
  else:
    rec['rebuilt']=False
    if key in NOTBUILT:rec['why']=NOTBUILT[key]
  audit.append(rec)
(base/'closed-areas-rebuilt.json').write_text(json.dumps(feats,separators=(',',':'),ensure_ascii=False))
(base/'closed-areas-rebuilt-audit.json').write_text(json.dumps(audit,indent=1,ensure_ascii=False))
print('entries',len(CAR),'rebuilt',len(R),'features',len(feats))
for a in audit:
  if a.get('rebuilt'):print(' ',a['key'],a['name'][:34],a['units'],a['areaKm2'],a.get('note',''))
