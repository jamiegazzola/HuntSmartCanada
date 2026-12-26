"""Official georegistered closed-area maps (BC GeoBC geoPDFs) -> restriction polygons.

Each PDF carries an OGC /VP /Measure georegistration. The page-to-ground affine is fitted to its GPTS/LPTS
points (the residual is recorded), and the map's own boundary drawing is transformed to BC Albers:
  area   - the red closed-area outline is polygonized
  400 m  - the highlighted roads are buffered by 400 m, as the map legend states
Downloads: ~/Library/Caches/HuntSmart/gos-sources/detail/ (links from the BC hunting regulations synopsis page).
Writes source-data/bc-harvest/gos-zone-pilot/closed-area-geopdfs.json and closed-area-geopdf-audit.json."""
import json,hashlib,re
from pathlib import Path
import numpy as np,pymupdf
from pypdf import PdfReader
from pyproj import CRS,Transformer
from shapely.geometry import LineString,shape,mapping
from shapely.ops import polygonize,unary_union,transform
from shapely.validation import make_valid
root=Path(__file__).resolve().parent.parent;base=root/'source-data/bc-harvest/gos-zone-pilot'
D=Path.home()/'Library/Caches/HuntSmart/gos-sources/detail'
URLS={Path(u.strip()).name:u.strip() for u in (D/'urls.txt').read_text().split() if u.strip()}
FWD=Transformer.from_crs(4326,3005,always_xy=True).transform;INV=Transformer.from_crs(3005,4326,always_xy=True).transform
src=(root/'site/bc-wmu-geojson.js').read_text()
W={f['properties']['wmu_id']:make_valid(transform(FWD,shape(f['geometry']))) for f in json.loads(src[src.index('{'):src.rindex('}')+1])['features']}
CLOSED='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/76_84_00'
# Synopsis map links: region PDF and the page that carries "Map <key>".
import pymupdf
_census=json.loads((root/'source-data/bc-harvest/gos-zone-pilot/census.json').read_text())
SYNPDF={r['region']:r['url'] for r in _census['rows'] if r['group']=='Regional PDFs'}
REGION=dict(A='1',B='2',C='3',D='4',E='5',F='6',G='7A',H='7B',J='8')
def synopsis_link(key):
  rg=REGION[key[0]];doc=pymupdf.open(Path.home()/f'Library/Caches/HuntSmart/gos-sources/current-{rg}.pdf')
  # the caption ("Map B33 Chehalis-Fleetwood ..."), not a mention such as "see Map B33."
  pages=[i for i,pg in enumerate(doc) if re.search(r'(?<!see )(?<!on )Map '+key+r'\s+[A-Z]',pg.get_text())]
  assert pages,key
  return SYNPDF[rg]+f'#page={pages[0]+1}'
# file, synopsis key (or None when the synopsis gives text only), title, class, label, dates, mode, colour, synopsis note
MAPS=[
 ('closed_area_7-45_22.pdf','A18','Woodhus Slough','No hunting','No hunting','Year-round','area','red',None),
 # 5.1-13 is the Squamish River Valley map (Ashlu/Squamish valley roads). Synopsis Map B13 is a different area (the Squamish no-shooting area, s.5-62), so it is not paired.
 ('closed_area_51-13_22.pdf',None,'Squamish River Valley','No shooting','No shooting','Year-round','area','red','Closed Areas Regulation Schedule 5.1 s.13 (Specified Crown Land); not shown as its own synopsis map'),
 ('closed_area_51-14_22.pdf','B33','Chehalis-Fleetwood','No shooting','No shooting within 400 m of highlighted roads and streams','Year-round','400','yellow',None),
 ('closed_area_7-53_22.pdf','D14','Highway 3 (Corbin Road area)','No hunting','No hunting within 400 m of highlighted roads','Year-round','400','yellow',None),
 ('closed_areas_reg_3-68_26.pdf','H10','Lower Burnt River','No hunting','No shooting or hunting','Year-round','area','red',None),
 ('fontas_no_hunting_area_mu_7-47__7-48_and_7-56.pdf','H24','Fontas','No hunting','No hunting','Year-round','area','red',None),
 ('nha_8_5_20.pdf','F38',"K'waal and Kitkiata watersheds",'No hunting','No hunting','Jan. 1 – Oct. 31','area','red',None),
 ('nsa_5_139.pdf','F9','Hudson Bay Mountain / Smithers Community Forest','No shooting','No shooting','Year-round','area','red',None),
 ('nsha_kalamalka_lake_park.pdf','J18','Kalamalka Lake Park','No hunting','No shooting or hunting','Year-round','area','red',None),
 ('no_hunting_area_-_400m_chilko-newton_road_mu_5-4_and_5-5.pdf','E10','Chilko-Newton Road (Declared Title Area)','No hunting','No hunting within 400 m of highlighted road','Year-round','400','yellow',None),
 ('no_hunting_area_-_400m_elkin_creek-lord_river_fsr_mu_5-4.pdf','E11','Elkin Creek-Lord River FSR (Declared Title Area)','No hunting','No hunting within 400 m of highlighted road','Year-round','400','yellow',None),
 ('closed_areas_reg_9-22t_26.pdf','E18','West Fraser Road','Weapon restriction','Single projectile prohibited within 400 m of highlighted roads (shot only)','Year-round','400','yellow',None),
 ('closed_areas_reg_3-67_26.pdf',None,'Shaman Island','No hunting','No shooting or hunting','Year-round','area','red','Region 6 synopsis p.2: no shooting, no hunting area on Shaman Island (MU 6-25)'),
 ('closed_areas_reg_3-69_26.pdf',None,'Highway 113','No hunting','No shooting or hunting within 400 m of highlighted roads','Year-round','400','yellow','Region 6 synopsis p.1: Highway 113 no hunting area'),
 ('closed_areas_reg_9-22u_26.pdf',None,'Highway 113','Weapon restriction','Single projectile prohibited within 400 m of highlighted roads (shot only)','Year-round','400','red','Region 6 synopsis: Highway 113 firearms using shot only'),
]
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
def colour_ok(c,col):
  if not c or len(c)!=3:return False
  return (c[0]>.8 and c[1]<.35 and c[2]<.35) if col=='red' else (c[0]>.95 and c[1]>.95 and c[2]<.1)
def lines(f,fit,back,col):
  out=[]
  for d in pymupdf.open(f)[0].get_drawings():
    if not colour_ok(d.get('color'),col) or len(d['items'])<=20:continue
    for it in d['items']:
      if it[0]=='l':P=np.array([[it[1].x,it[1].y,1],[it[2].x,it[2].y,1]])
      elif it[0]=='c':
        p0,p1,p2,p3=[np.array([v.x,v.y]) for v in it[1:5]]
        P=np.array([(1-t)**3*p0+3*t*(1-t)**2*p1+3*t*t*(1-t)*p2+t**3*p3 for t in np.linspace(0,1,9)]);P=np.c_[P,np.ones(len(P))]
      else:continue
      G=P@fit
      if np.linalg.norm(G[-1]-G[0])>.001 or len(G)>2:out.append(transform(back.transform,LineString(G)))
  return out
feats=[];audit=[]
for fn,key,title,cls,label,dates,mode,col,note in MAPS:
  f=D/fn;fit,res,back=register(f);L=lines(f,fit,back,col)
  assert L,fn
  if mode=='area':
    polys=list(polygonize(unary_union(L)));assert polys,fn
    g=make_valid(unary_union(polys))
  else:
    g=make_valid(unary_union(L).buffer(400,quad_segs=8))
  units=sorted((u for u,w in W.items() if w.intersects(g) and w.intersection(g).area>max(2000,0.005*g.area)),key=lambda u:-W[u].intersection(g).area)
  rec=dict(file=fn,url=URLS[fn],synopsisKey=key,title=title,cls=cls,label=label,mode=mode,georefResidualM=round(res,3),areaKm2=round(g.area/1e6,3),units=units,sha256=hashlib.sha256(f.read_bytes()).hexdigest())
  if mode=='400':rec['roadKm']=round(unary_union(L).length/1000,1)
  audit.append(rec)
  num=re.search(r'(\d-\d+[a-z]?)_(\d\d)',fn);ref=f'Closed Area No. {"5." if fn.startswith("closed_area_51-") else ""}{num[1]}/{num[2]}' if num else 'Closed Areas Regulation map '+fn.split('.')[0]
  for u in units:
    q=make_valid(g.intersection(W[u]));q=unary_union([p for p in getattr(q,'geoms',[q]) if p.geom_type in('Polygon','MultiPolygon')])
    if q.is_empty:continue
    q=make_valid(q.simplify(3,preserve_topology=True))
    desc=f"{label}. Boundary from the official georeferenced closed-area map ({ref}; registration residual {res:.2f} m)."+(' The 400 m distance is applied to the highlighted road lines, as the map legend states.' if mode=='400' else '')+' Check posted signs and the regulation for exceptions.'
    feats.append(dict(type='Feature',geometry=mapping(transform(INV,q)),properties=dict(id=('Map '+key) if key else ref,wmu=u,category='closure',title=title,label=label,dates=dates,description=desc,
      status='georeferenced-source-preview',source=URLS[fn],regulation=CLOSED,reference=ref,synopsisId=key or '',**({'synopsis':synopsis_link(key)} if key else {}),sourceSha256=rec['sha256'],georefResidualM=round(res,3),areaKm2=round(q.area/1e6,3),synopsisNote=note or '')))
(base/'closed-area-geopdfs.json').write_text(json.dumps(feats,separators=(',',':'),ensure_ascii=False))
(base/'closed-area-geopdf-audit.json').write_text(json.dumps(audit,indent=1,ensure_ascii=False))
for r in audit:print(r['file'][:40],r['synopsisKey'],r['mode'],r['areaKm2'],'km2',r['units'],'res',r['georefResidualM'])
print('features',len(feats))
