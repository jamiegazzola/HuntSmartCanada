"""Local research only. Fit published diagram paths, gate conflicts and retain source hashes.
Run after the regional census. Inputs use EPSG:3005, PDF crops are at four pixels per point.
The matching LEH remainder is a calibration reference for H21, never the returned shape.
H22 and H23 are independent estimates. Do not fill gaps or infer access between them.
"""
from gos_spatial import *
import pymupdf
import urllib.parse,subprocess
def official():
 url='https://openmaps.gov.bc.ca/geo/pub/ows?'+urllib.parse.urlencode(dict(service='WFS',version='1.0.0',request='GetFeature',typeName='pub:WHSE_WILDLIFE_MANAGEMENT.WAA_WILDLIFE_MGMT_UNITS_SVW',outputFormat='json',srsName='EPSG:3005',CQL_FILTER="WILDLIFE_MGMT_UNIT_ID IN ('6-9','6-09','7-42','7-43','7-21','7-46','7-20','4-3','4-03','4-04','4-05','4-4','4-5','4-20','7-58','7-57')"))
 f=D/'official-pilot-wmus.geojson'
 if not f.exists():
  b=subprocess.check_output(['curl','-fsSL','--retry','2','--max-time','90',url])
  assert json.loads(b)['features']
  f.write_bytes(b)
 return {x['properties']['WILDLIFE_MGMT_UNIT_ID'].replace('-0','-'):shape(x['geometry']).buffer(0) for x in json.load(open(f))['features']}
from scipy.spatial import cKDTree
from shapely.geometry import Point
from shapely.affinity import affine_transform
from shapely.validation import make_valid
import hashlib
def polygon(g):
 if g.geom_type=='Polygon':return g
 return unary_union([p for p in g.geoms if p.geom_type in ('Polygon','MultiPolygon')])
def draw(k,i,seq,x,y):
 p=pymupdf.open(D/f'current-{k}.pdf')[i]
 path=next(t for t in p.get_drawings() if t['seqno']==seq)
 pts=[]
 for it in path['items']:
  assert it[0] in ['l','c']
  a=[complex((v.x-x)*4,(y-v.y)*4) for v in it[1:]]
  if not pts:pts.append(a[0])
  assert abs(pts[-1]-a[0])<.1
  if len(a)==4:
   b,c,d,e=a
   pts.extend((1-t)**3*b+3*t*(1-t)**2*c+3*t*t*(1-t)*d+t**3*e for t in np.arange(1,12)/12)
  pts.append(a[-1])
 assert abs(pts[0]-pts[-1])<.1
 return polygon(make_valid(Polygon([(v.real,v.imag) for v in pts])))
def fit(src,dst):
 m,q=np.linalg.lstsq(np.column_stack((src,np.ones(len(src)))),dst,rcond=None)[0]
 return m,q
def move(g,m,q):return affine_transform(g,[m.real,-m.imag,m.imag,m.real,q.real,q.imag])
def samples(g):
 return np.array([complex(x,y) for p in getattr(g,'geoms',[g]) for x,y in p.exterior.coords])
def xy(a):return np.column_stack((a.real,a.imag))
def align(g,target,m,q):
 b=samples(target.simplify(25).segmentize(50));tree=cKDTree(xy(b))
 a=samples(g.segmentize(1))
 for i in range(90):
  ds,ix=tree.query(xy(a*m+q));ok=ds<np.percentile(ds,72)
  m,q=fit(a[ok],b[ix[ok]])
 return m,q
def coords(g):
 x,y,X,Y=g.bounds
 return (X-x,Y-y,complex((x+X)/2,(y+Y)/2))
# PDF path sequence numbers and pixel offsets are specific to the reviewed editions.
expected={'current-6.pdf': 'd9054460f4318a2b0854a01fa21eaf5a2ecd5ccdd399bf5b80c711cea457dc97', 'current-7B.pdf': 'b252a27d3d734a670c75661f73044d85731bdd8f9ac607609c13ea82a807435f', 'current-4.pdf': '2ec2d661e6481556338669e3e1ecdda904c4c9a02a15a6fb4cc49342b7da034e'}
for name,expected_hash in expected.items():
 if hashlib.sha256((D/name).read_bytes()).hexdigest()!=expected_hash:
  raise ValueError('Review the changed diagram before extracting '+name)
officials=official()
west=draw('7B',5,7,297,24)
east=draw('7B',5,34,297,24)
south=draw('7B',5,58,30,32)
goat=draw('6',3,259,115,361)
w43=officials['7-43'].simplify(20)
w42=officials['7-42'].simplify(20)
target=w42.difference(zone('E_7-42A').simplify(20))
def seed(g,t):
 x,y,c=coords(g);X,Y,C=coords(t)
 m=(X/x+Y/y)/2
 return m,C-c*m
gps=[complex(*proj(-a,b)) for a,b in [(122.901,56.4633),(122.9299,56.5655),(122.9319,56.5644),(122.952,56.6809),(122.952,56.9665),(123.1219,56.8152),(123.1229,56.8222),(123.13,56.8512)]]
from shapely.geometry import mapping
from shapely.ops import transform
from pyproj import Transformer
import sys
inv=Transformer.from_crs(3005,4326,always_xy=True).transform
data=json.load(open(P.parent/'gos-current-2026-2028.json'))
base=json.load(open(P/'zones.json'))['features']
features={}
stats={}
def put(key,g,unit,label,code,page,note):
 g=polygon(g).simplify(20,preserve_topology=True)
 assert g.is_valid and g.area>1e6
 props=dict(wmu=unit,zone=label,status='diagram-estimate',map='Map '+code,source=data['pdfs']['7B']['url']+'#page='+str(page),warning=note)
 geo=transform(inv,g)
 assert geo.is_valid
 features[key]=dict(type='Feature',geometry=mapping(geo),properties=props)
 stats[key]=dict(areaKm2=round(g.area/1e6,2),map=code,page=page)
def dist(a,v):return round(Point(v.real,v.imag).distance(a.boundary))
m,q=align(south,target,*seed(south,target))
a=move(south,m,q)
iou=a.intersection(target).area/a.union(target).area
assert iou>.89
b=a.intersection(w42)
put('H21',b,'7-42','B','H21',6,'Southern diagram. Its overlap with the area outside LEH A is only '+str(round(iou*100))+'% by intersection over union. Confirm against the scheduled 2010 map.')
stats['H21'].update(iou=iou,conflictKm2=b.intersection(zone('E_7-42A')).area/1e6)
for name,g,init,label in [('H22',west,(167,gps[7]-167*complex(288,-143)),'A'),('H23',east,(159,gps[7]-159*complex(568,-105)),'B')]:
 m,q=align(g,w43,*init)
 a=move(g,m,q)
 ds=[dist(a,v) for v in gps]
 assert max(ds[:4]+ds[5:])<2000 and a.intersection(w43).area/a.area>.95
 put(name,a.intersection(w43),'7-43',label,name,6,'Schedule 7 section 2(10) lists a point about 8 km outside this WMU. The diagram and written coordinates disagree. Confirm with BC Wildlife.')
 stats[name].update(checkDistancesM=ds,outsideWmuM=dist(w43,gps[4]),inside=w43.intersection(a).area/a.area)
m,q=fit([171-294j,206-75j,234-207j,185-251j],[871236+951942j,882626+1004076j,891315+976482j,870981+955263j])
a=move(goat,m,q)
stats['F2']=dict(accepted=False,inside=a.intersection(officials['6-9']).area/a.area,reason='Failed fit to Kemano, Atna Lake, Nanika Lake and Caribou Creek. Do not use LEH A as the GOS boundary.')
# Reuse the fitted H12 source path before clipping it to the selected WMU.
import runpy
core=runpy.run_path('scripts/register-gos-diagrams.py')
xy12,errs=core['fit'](*core['controls']['elk-7-20'])
area=core['clean'](core['trace'](core['paths']['elk-7-20']['path'],xy12))
for u in ['7-21','7-46']:
 unit=officials[u].simplify(20)
 assert .02<unit.intersection(area).area/unit.area<.98
 put('outside-'+u,unit.difference(area),u,'Outside Zone A','H12',5,'Regional agricultural diagram. Check locations differ by up to 6.6 km. The shaded agricultural area is excluded.')
shared={'cranbrook':{'14':['4-3','4-4','4-5','4-20'],'15':['4-3','4-4','4-5','4-20']},'F':{'22':['7-57','7-58']},'peace':{'20':['7-20'],'21':['7-20']},'outside-7-21':{'24':['7-21']},'outside-7-46':{'24':['7-46']},'H21':{'26':['7-42']},'H22':{'24':['7-43']},'H23':{'25':['7-43'],'28':['7-43']},'F2':{'17':['6-9']}}
whole={'23':['7-49','7-50'],'24':['7-19','7-22','7-31','7-36'],'27':['7-48','7-49','7-50']}
raw=json.loads(re.search('const HS_GOS_REFERENCE_ROWS = (.*);',pathlib.Path('bc-open-seasons.js').read_text())[1])
links=[]
for key,byref in shared.items():
 for ref,us in byref.items():
  row,=[r for r in raw if r['id']==ref and r['kind']=='partial']
  for u in us:
   assert u in row['units']
   links.append(dict(key=key,ref=ref,wmu=u,species=row['species'],status='Source only' if key=='F2' else 'Preview link'))
for key,ref in [('cranbrook','14'),('F','22'),('peace','25')]:
 f,=[f for f in base if ref in f['properties']['referenceIds'] and (key!='F' or f['properties']['wmu']=='7-57')]
 g=transform(proj,shape(f['geometry']))
 for u in shared[key][ref] if ref in shared[key] else ['7-20']:
  km=g.intersection(officials[u]).area/1e6
  assert km>0
  stats.setdefault(key,{})[u]=km
out=dict(features=features,links=links,whole=whole,stats=stats,hashes={k:hashlib.sha256((D/k).read_bytes()).hexdigest() for k in ['current-6.pdf','current-7B.pdf','current-4.pdf','official-pilot-wmus.geojson']},goatSource=data['pdfs']['6']['url']+'#page=4')
print(stats,flush=True)
(P/'expanded.json').write_text(json.dumps(out,separators=(',',':'))+'\n')
