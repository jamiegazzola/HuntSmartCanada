# Run from repository root with numpy, shapely >=2 and pyproj. Pass the directory of the original PDFs via GOS_MAPS. Add --write to refresh local sources.
from gos_spatial import D,P,w,zone,fetch,proj,transform,unary_union,Transformer,mapping,Polygon,shape,np,json,re,pathlib
names="Dease Lake|Cold Fish Lake|Laslui Lake|Kinaskan Lake|Eddontenajon Lake|Hot Fish Lake|Tucho Lake|Sandbar Creek|Buckingham Creek|Ross River|Klappan River|Little Klappan River|Eaglenest Creek|Mink Creek|Tsetio Creek|Chapea Creek|Happy Creek|Chukachida River|Spatsizi River|Buckinghorse Creek|Pemberton|Pemberton Meadows|Mount Currie|Miller Creek|Owl Creek|Rutherford Creek|Ryan River|French Bar Creek|South French Bar Creek|Watson Bar Creek|Leon Creek|Junction Creek|Davey Jones Creek|Moore Creek|Yalakom River|Dawson Creek|Fort St. John|Chetwynd|Hudson's Hope|Moberly Lake|Gwillim Lake|Salt Creek|Oetata Creek|Kiskatinaw River|Cowie Creek|Farrell Creek|Blueberry River|Beatton River|Osborn River|Pine River|Graham River|Butler Ridge Park|Prespatou Creek|Burrage Creek|Frog River|Pitman River|Turnagain River"
def nameset():
 return fetch('GNS_GEOGRAPHICAL_NAMES_SP',"GEOGRAPHICAL_NAME IN ("+','.join("'"+n.replace("'","''")+"'" for n in names.split('|'))+")",'gos-controls-v1')
import hashlib
from shapely.validation import make_valid
# Pixels at 3x PDF scale. Final group is held out of the similarity fit.
controls={
'goat-6-20':([('Dease Lake',110,32,766736),('Klappan River',182,200,783442),('Pitman River',402,189,851763),('Chukachida River',586,294,905251),('Mink Creek',393,316,846635)], [('Cold Fish Lake',352,302,834235),('Laslui Lake',528,416,885709),('Buckinghorse Creek',391,386,844635),('Ross River',492,311,874105),('Happy Creek',481,452,871635)]),
'elk-7-20':([("Hudson's Hope",161,435,1254048),('Fort St. John',418,346,1318434),('Dawson Creek',548,533,1360583),('Chetwynd',244,559,1273409)], [('Moberly Lake',223,507,1265897),('Prespatou Creek',421,150,1311899),('Pine River',452,392,1328145)]),
'deer-2-11':([('Pemberton Meadows',452,434,1218760),('Pemberton',645,742,1227184),('Mount Currie',795,764,1233628)], [('Miller Creek',570,638,1225267),('Owl Creek',787,631,1232689)]),
'sheep-3-32':([('Davey Jones Creek',38,135,1240972),('French Bar Creek',245,47,1267067),('Junction Creek',186,274,1259330)], [('Watson Bar Creek',333,145,1277976),('South French Bar Creek',215,57,1263807)])}
def point(c):
 n,x,y,u=c
 a,=[f['geometry']['coordinates'] for f in gaz if f['properties']['GEOGRAPHICAL_NAME']==n and round(f['geometry']['coordinates'][0])==u]
 return complex(x,-y),complex(*a)
def fit(cs,checks):
 a,b=np.array(list(map(point,cs))).T
 m,q=np.linalg.lstsq(np.column_stack((a,np.ones(len(a)))),b,rcond=None)[0]
 def xy(x,y):return m*complex(x,-y)+q
 errs={c[0]:round(abs(xy(*c[1:3])-point(c)[1])) for c in cs+checks}
 return xy,errs
def trace(path,xy):
 it=iter(path.split());pts=[]
 def read():return xy(*(3*float(v) for v in next(it).split(',')))
 for cmd in it:
  if cmd in ['M','L']:pts.append(read())
  elif cmd=='C':
   a,b,c,d=pts[-1],read(),read(),read()
   pts.extend((1-t)**3*a+3*t*(1-t)**2*b+3*t*t*(1-t)*c+t**3*d for t in np.arange(1,13)/12)
  else: assert cmd=='Z'
 assert pts[0]==pts[-1]
 return Polygon([(v.real,v.imag) for v in pts])
import subprocess
gaz=nameset()
paths=json.load(open(P/'previews/source-polygons.json'))
import sys
from shapely.geometry.polygon import orient
from shapely.validation import explain_validity
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def parts(g):
 if g.geom_type=='Polygon':return [orient(g)]
 return [p for sub in getattr(g,'geoms',[]) for p in parts(sub)]
def clean(g):
 a=unary_union(parts(make_valid(g)))
 assert a.is_valid and not a.is_empty and abs(a.area-g.area)<max(1,g.area*.001)
 return a
js=pathlib.Path('bc-gos-research.js')
src=js.read_text()
cases=json.loads(re.search('const pilotCases=(.*);',src)[1])
rows=json.loads(re.search('const HS_GOS_REFERENCE_ROWS = (.*);',pathlib.Path('bc-open-seasons.js').read_text())[1])
geo=json.load(open(P/'zones.json'))
geo['features']=[f for f in geo['features'] if f['properties']['status']!='diagram-estimate']
assert len(geo['features'])==5
geo['features'][0]['properties']['referenceIds']=['13']
manifest={a['file'][:-4]:a for a in json.load(open(P/'previews/manifest.json'))}
inv=Transformer.from_crs(3005,4326,always_xy=True).transform
report={'crs':3005,'edition':'2026–28','controlsSha256':digest(D/'gos-controls-v1.geojson'),'sourcePathsSha256':digest(P/'previews/source-polygons.json'),'cases':{}}
for k,a in manifest.items():
 target=D/a['sourcePdf']
 if not target.exists():
  url=next(c['synopsis'] for c in cases if c['previewImage'].endswith(k+'.jpg'))
  blob=subprocess.check_output(['curl','-fsSL','--max-time','60','--retry','2',url])
  if hashlib.sha256(blob).hexdigest()!=a['sourceSha256']:raise ValueError('Map edition changed: '+url)
  target.write_bytes(blob)
 assert digest(target)==a['sourceSha256']
 report['cases'][k]={**a,'verifiedLegalBoundary':False,'variants':[]}
for key,(cs,checks) in controls.items():
 c=next(c for c in cases if c['previewImage'].endswith(key+'.jpg'))
 xy,err=fit(cs,checks)
 raw=trace(paths[key]['path'],xy)
 g=clean(raw)
 u=w[c['wmu']]
 v=clean(g.intersection(u))
 rec=report['cases'][key]
 rec.update(method='Least squares similarity, 3x PDF crop pixels to BC Albers. Diagnostic only. Held-out features informed visual review, not a blind test.',controls=cs,checks=checks,errorsMetres=err,sourceTopology=explain_validity(raw),rawKm2=g.area/1e6,insideFraction=v.area/g.area)
 worst=max(err[n] for n,*_ in checks)
 assert worst<{'goat-6-20':3100,'elk-7-20':6800,'sheep-3-32':1400,'deer-2-11':2000}[key]
 if key=='goat-6-20':
  rec['lehConflictKm2']={l:v.intersection(zone('G_6-20'+l)).area/1e6 for l in 'ABC'}
 if key=='elk-7-20':
  b=zone('E_7-20A').intersection(u)
  rec['lehIntersectionOverUnion']=v.intersection(b).area/v.union(b).area
 for ids,label in {'goat-6-20':[(['16'],'D')],'elk-7-20':[(['25','28'],'A'),(['24'],'Outside Zone A')],'deer-2-11':[(['7'],'A')],'sheep-3-32':[(['closure'],'Camelsfoot closure')]}[key]:
  area=clean(u.difference(v)) if ids==['24'] else v
  props=dict(wmu=c['wmu'],species=c['species'],zone=label,referenceIds=ids,source=c['synopsis'],sourceSha256=rec['sourceSha256'],status='diagram-estimate',map=c['previewCaption'],checkM=worst,areaKm2=round(area.area/1e6,2),closure=bool(c.get('closure')))
  geo['features'].append(dict(type='Feature',properties=props,geometry=mapping(transform(inv,area.simplify(12,preserve_topology=True)))))
seen=set()
for f in geo['features']:
 p=f['properties'];k=p['wmu'];g=transform(proj,shape(f['geometry']))
 assert g.is_valid and g.area>0
 key=next(c['previewImage'].split('/')[-1][:-4] for c in cases if c['species']==p['species'] and c['wmu']==k)
 units={'4-3':['4-3','4-4','4-5','4-20'],'7-57':['7-57','7-58']}.get(k,[k])
 u=unary_union([w[a] for a in units])
 fraction=g.intersection(u).area/g.area
 assert fraction>.98
 matches=[]
 for i in p['referenceIds']:
  assert (key,i) not in seen
  seen.add((key,i))
  if i=='closure':continue
  r,=[r for r in rows if r['id']==i and r['species']==p['species'] and k in r['units'] and r['kind']=='partial']
  matches.append(r)
 report['cases'][key]['variants'].append(dict(properties=p,rows=matches,areaKm2=g.area/1e6,insideFraction=fraction,components=len(parts(g)),holes=sum(len(a.interiors) for a in parts(g)),bounds=g.bounds))
 print(key,p['referenceIds'],round(g.area/1e6),len(parts(g)),flush=True)
assert all(x['variants'] for x in report['cases'].values())
data=json.dumps(geo,separators=(',',':'),ensure_ascii=False)
if '--write' in sys.argv:
 (P/'zones.json').write_text(data+'\n')
 (P/'registration.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
 js.write_text(re.sub('const pilotGeo=.*;',lambda m:'const pilotGeo='+data+';',src,count=1))
