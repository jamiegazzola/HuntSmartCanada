# Independent Freshwater Atlas diagnostic. Requires scipy, numpy, shapely 2 and pyproj.
from gos_spatial import D,P,w,zone,fetch,proj,transform,unary_union,Transformer,mapping,Polygon,shape,np,json,re,pathlib
cases=json.load(open(P/'registration.json'))['cases']
def network(k):
 x,y,X,Y=cases[k]['variants'][0]['bounds']
 b=','.join(str(round(v)) for v in (x-2000,y-2000,X+2000,Y+2000))
 a=fetch('FWA_STREAM_NETWORKS_SP',f"BBOX(GEOMETRY,{b}) AND STREAM_ORDER>=4 AND GNIS_NAME IS NOT NULL",'gos-independent-'+k)
 print(k,len(a),sorted(set(f['properties']['GNIS_NAME'] for f in a))[:14],flush=True)
 return a
keys=['bison-7-42','bison-7-57','elk-7-42','sheep-3-17','deer-4-3']
import hashlib
from scipy.spatial import cKDTree
from collections import Counter
features=json.load(open(P/'zones.json'))['features']
results={}
for key in keys:
 p=cases[key]['variants'][0]['properties']
 f,=[f for f in features if f['properties']==p]
 g=transform(proj,shape(f['geometry']))
 source=D/p['source'].split('/')[-1]
 if source.is_file():assert hashlib.sha256(source.read_bytes()).hexdigest()==p['sourceSha256']
 coords=[];labels=[]
 for r in network(key):
  for line in getattr(shape(r['geometry']),'geoms',[shape(r['geometry'])]):
   for pt in line.segmentize(40).coords:
    coords.append(pt[:2]);labels.append(r['properties']['GNIS_NAME'])
 tree=cKDTree(coords)
 ring=max(getattr(g,'geoms',[g]),key=lambda a:a.area).exterior
 samples=np.array([ring.interpolate(t).coords[0] for t in np.arange(0,ring.length,100)])
 dist,idx=tree.query(samples)
 nearby=Counter(labels[i] for i in idx[dist<=150])
 def score(dx,dy):return round(float(np.mean(tree.query(samples+[dx,dy])[0]<150)),4)
 shifts=[(score(dx,dy),dx,dy) for dx in range(-1500,1501,150) for dy in range(-1500,1501,150)]
 best=max(shifts)
 a={'sampleCount':len(samples),'within150mFraction':score(0,0),'bestOffsetDiagnostic':best,'nearbySamplesByStream':nearby,'networkHash':hashlib.sha256((D/('gos-independent-'+key+'.geojson')).read_bytes()).hexdigest()}
 if key=='elk-7-42':
  ref=zone('E_7-42A').intersection(w['7-42'])
  a['lehIoU']=g.intersection(ref).area/g.union(ref).area
 results[key]=a
 print('TEST',key,score(0,0),best,nearby.most_common(3),a.get('lehIoU'),flush=True)
(P/'independent-checks.json').write_text(json.dumps({'description':'BC Freshwater Atlas named streams of order 4+ compared with exterior samples every 100 m in EPSG:3005. Offset scan is a diagnostic only. Low correspondence is inconclusive where boundaries follow roads or ridges. Do not reposition geometry from this score.','results':results},indent=2)+'\n')
