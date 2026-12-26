"""Check flagged MVPR routes against the current-edition official map (GeoBC georeferenced PDFs).

A route is flagged when its BC WFS line cites another edition of its map than the current MVP Regulation
(e.g. GIS "1-32/23", regulation "Map No. 1-32/24"). The current regulation governs (decision 2026-12-20).
GeoBC publishes each current map as a georegistered vector PDF (gov.bc.ca motor-vehicle-prohibitions pages).
For every flagged route this script:
  1. finds the published PDF for the edition the regulation lists, and confirms the edition printed on it;
  2. registers the page to BC Albers from its /VP /Measure points (residual recorded);
  3. takes the map's highlighted road strokes (width >= 4 pt; the red closure outline is 3 pt);
  4. measures how much of the GIS line lies on them, and the colour of the strokes it follows
     (green = open year-round; yellow/orange = seasonal; the legend is recorded).
Verdict "confirmed" needs >= 95 % of the line within 50 m of the current map's highlighted roads (the strokes
are 6 pt, about 150 m wide at 1:70 000) and a colour that matches the GIS status: red = closed (Schedule 2
road closures), green = open year-round, yellow/orange = open seasonally.
Downloads: ~/Library/Caches/HuntSmart/gos-sources/mvpr-geopdf/. Writes mvpr-edition-check.json."""
import json,re,hashlib,subprocess,sys
from pathlib import Path
import numpy as np,pymupdf
from pyproj import Transformer
from shapely.geometry import shape,LineString,MultiLineString
from shapely.ops import transform,unary_union
root=Path(__file__).resolve().parent.parent;base=root/'source-data/bc-harvest/gos-zone-pilot'
# register() follows extract-closed-area-geopdfs.py (that module runs its extraction on import).
from pypdf import PdfReader
from pyproj import CRS
cache=Path.home()/'Library/Caches/HuntSmart/gos-sources';D=cache/'mvpr-geopdf';D.mkdir(exist_ok=True)
FWD=Transformer.from_crs(4326,3005,always_xy=True).transform
PAGES='https://www2.gov.bc.ca/gov/content/sports-culture/recreation/motor-vehicle-prohibitions/region-'
def get(url,dest):
  if not dest.exists():subprocess.check_call(['curl','-fsSL','--retry','2','--max-time','300','-A','Mozilla/5.0','-o',str(dest),url])
  return dest
def register(f):
  page=PdfReader(f).pages[0]
  vp=max(page['/VP'],key=lambda v:(float(v['/BBox'][2])-float(v['/BBox'][0]))*(float(v['/BBox'][3])-float(v['/BBox'][1])))
  x0,y0,x1,y1=map(float,vp['/BBox']);m=vp['/Measure'];h=float(page.mediabox.height)
  crs=CRS.from_wkt(str(m['/GCS']['/WKT']));p=Transformer.from_crs(4326,crs,always_xy=True);back=Transformer.from_crs(crs,3005,always_xy=True)
  gps=np.array(m['/GPTS'],float).reshape(-1,2);lp=np.array(m['/LPTS'],float).reshape(-1,2)
  xy=np.c_[x0+lp[:,0]*(x1-x0),h-(y0+lp[:,1]*(y1-y0)),np.ones(len(lp))]
  dest=np.array([p.transform(lon,lat) for lat,lon in gps])
  fit=np.linalg.lstsq(xy,dest,rcond=None)[0];res=float(np.max(np.linalg.norm(xy@fit-dest,axis=1)))
  assert res<5,res
  return fit,res,back
def colour_class(c):
  r,g,b=c
  if r<.5 and g>.8 and b<.3:return 'green'
  if r>.9 and g>.85 and b<.3:return 'yellow'
  if r>.9 and .4<g<.8 and b<.3:return 'orange'
  if r>.9 and g<.2 and b<.2:return 'red'  # closed roads on Schedule 2 road-closure maps
  return None
def strokes(f,fit,back):
  out=[]
  for d in pymupdf.open(f)[0].get_drawings():
    c=d.get('color');w=d.get('width') or 0
    if not c or len(c)!=3 or w<4:continue
    k=colour_class(c)
    if not k:continue
    for it in d['items']:
      if it[0]=='l':P=np.array([[it[1].x,it[1].y,1],[it[2].x,it[2].y,1]])
      elif it[0]=='c':
        p0,p1,p2,p3=[np.array([v.x,v.y]) for v in it[1:5]]
        P=np.array([(1-t)**3*p0+3*t*(1-t)**2*p1+3*t*t*(1-t)*p2+t**3*p3 for t in np.linspace(0,1,9)]);P=np.c_[P,np.ones(len(P))]
      else:continue
      G=P@fit
      if np.linalg.norm(G[-1]-G[0])>.001:out.append((k,transform(back.transform,LineString(G))))
  return out

# Published current-edition PDFs, by map number ("1-32").
links={}
for rg in ['1','2','3','4','5','6','7a','7b','8']:
  h=get(PAGES+rg,D/f'region-{rg}.html').read_text(errors='ignore')
  for u in re.findall(r'href="([^"]*/mvpr_(\d+)_(\d+[a-z]?)_[^"/]*\.pdf)"',h):
    url=u[0] if u[0].startswith('http') else 'https://www2.gov.bc.ca'+u[0]
    links.setdefault(f'{u[1]}-{u[2]}',url)
# Schedule 5 (snowmobile closure) maps are published on the snowmobile closures page.
h=get(PAGES.replace('region-','snowmobiling-in-bc/snowmobile-closures'),D/'snowmobile-closures.html').read_text(errors='ignore')
for u in re.findall(r'href="([^"]*/snowmobile_closure_(\d+)_(\d+[a-z]?)_[^"/]*\.pdf)"',h):
  links.setdefault(f'{u[1]}-{u[2]}','https://www2.gov.bc.ca'+u[0] if u[0].startswith('/') else u[0])
R={f'MVPR-R{f["properties"]["MPRR_SYSID"]}':f for f in json.loads((cache/'mvp-routes-province.geojson').read_bytes())['features']}
ledger=json.loads((base/'restriction-ledger.json').read_text())['entries']
flag=re.compile(r'FLAGGED: GIS route cites Map ([\w-]+/\d+); current MVP Regulation lists ([\w-]+/\d+)')
out=[];maps={}
for e in ledger:
  m=next((flag.search(n) for n in e['notes'] if flag.search(n)),None)
  if not m or e['key'] not in R:continue
  gis_map,law_map=m[1],m[2];num=law_map.split('/')[0]
  rec=dict(key=e['key'],wmu=e['wmu'],title=e['title'],detail=e['detail'],gisMap=gis_map,lawMap=law_map)
  url=links.get(num)
  if not url:rec.update(verdict='no published map',note=f'No gov.bc.ca PDF found for Map {num}');out.append(rec);continue
  f=get(url,D/Path(url).name);rec.update(url=url,sha256=hashlib.sha256(f.read_bytes()).hexdigest())
  printed=re.findall(r'Map No\.?\s*([\w-]+/\d+)',pymupdf.open(f)[0].get_text())
  rec['printedMap']=printed[0] if printed else None
  if rec['printedMap']!=law_map:rec.update(verdict='edition mismatch',note=f'Published PDF is Map {rec["printedMap"]}, regulation lists {law_map}');out.append(rec);continue
  if num not in maps:
    fit,res,back=register(f);maps[num]=(res,strokes(f,fit,back))
  res,st=maps[num];rec['registrationResidualM']=round(res,2)
  if not st:rec.update(verdict='no highlighted roads read',note='No route strokes found on the map');out.append(rec);continue
  g=transform(FWD,shape(R[e['key']]['geometry']))
  pts=[g.interpolate(d) for d in np.arange(0,g.length,10)]+[g.interpolate(g.length)]
  allst=unary_union([l for _,l in st])
  dist=np.array([allst.distance(p) for p in pts])
  near=[min(st,key=lambda kl:kl[1].distance(p))[0] for p in pts if allst.distance(p)<=50]
  cov=float((dist<=50).mean());col=max(set(near),key=near.count) if near else None
  st_=e['detail'].split(' · ')[0]
  want={'red'} if st_.startswith('Closed') else {'green'} if st_.startswith('Open Year Round') else {'yellow','orange'}
  colour_ok=col in want
  rec.update(lengthM=round(g.length),within50m=round(cov,3),p95DistanceM=round(float(np.percentile(dist,95)),1),mapColour=col,colourMatchesStatus=colour_ok,
             verdict='confirmed' if cov>=.95 and colour_ok else 'differs')
  out.append(rec)
(base/'mvpr-edition-check.json').write_text(json.dumps(out,indent=1,ensure_ascii=False))
from collections import Counter
print(len(out),'flagged routes checked',Counter(r['verdict'] for r in out))
for r in out:print(r['key'],r['wmu'],r['lawMap'],r['verdict'],r.get('within50m'),r.get('p95DistanceM'),r.get('mapColour'),r['detail'][:45])
