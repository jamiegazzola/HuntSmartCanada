"""Georeference the 2026-2028 regional synopsis restriction maps (no hunting, no shooting, weapon).

Method (same family as the Camelsfoot C21 estimate): map labels inside each map frame are matched to
BC Geographical Names (centre-positioned features only; river names sit at the mouth and are skipped),
a north-up scale+offset model is chosen by exhaustive two-point consensus, then refined by least squares
(similarity, small rotation) on the agreeing labels. The checkpoint error is the largest leave-one-out
error over those labels: each label is predicted from a fit that excludes it. Labels are placed beside
features, so this error includes label offset and cartographic generalization. It is not a confidence bound.

Restriction areas are the map's own vector fills. Hatch patterns are recovered by recolouring each PDF
pattern in an in-memory copy of the page. Legend swatches assign each fill to a class; maps without a legend
take the caption's class. Accepted maps: >=3 agreeing controls, checkpoint error <=1 500 m, and the
registered area overlaps the WMUs named in the caption.

Writes source-data/bc-harvest/gos-zone-pilot/synopsis-georef.json (features) and synopsis-georef-audit.json."""
import json,re,sys,hashlib,itertools,math
from pathlib import Path
from collections import defaultdict
import numpy as np,pymupdf
from shapely.geometry import Polygon,MultiPolygon,mapping,shape,box,Point
from shapely.ops import unary_union,transform
from shapely.validation import make_valid
from pyproj import Transformer
root=Path(__file__).resolve().parent.parent
base=root/'source-data/bc-harvest/gos-zone-pilot';cache=Path.home()/'Library/Caches/HuntSmart/gos-sources'
INV=Transformer.from_crs(3005,4326,always_xy=True).transform;FWD=Transformer.from_crs(4326,3005,always_xy=True).transform
MAX_CHECK_M=1500
REGIONS=['1','2','3','4','5','6','7A','7B','8']
census=json.loads((base/'census.json').read_text())
PDF={r['region']:r['url'] for r in census['rows'] if r['group']=='Regional PDFs'}
src=(root/'site/bc-wmu-geojson.js').read_text()
W={f['properties']['wmu_id']:make_valid(transform(FWD,shape(f['geometry']))) for f in json.loads(src[src.index('{'):src.rindex('}')+1])['features']}
def region(u):
  r,n=map(int,u.split('-'))
  return ('7A' if 1<=n<=18 or 23<=n<=30 or 37<=n<=41 else '7B') if r==7 else str(r)
def units_named(t):
  t=re.sub(r'(?<=\d)\s*[–‑−]\s*(?=\d)','-',t or '');out=[]
  for m in re.finditer(r'\b([1-8])-(\d{1,2})(?:\s*(?:to|through)\s*\1-(\d{1,2}))?\b',t):
    out+=[f'{m[1]}-{n}' for n in range(int(m[2]),int(m[3] or m[2])+1)]
  return [u for u in dict.fromkeys(out) if u in W]
# ---------- gazetteer ----------
GN=defaultdict(list)
def nkey(s):
  s=s.lower().replace('’',"'")
  for a,b in [(r'\bmt\.?\s','mount '),(r'\bpt\.?$','point'),(r'\bpt\.?\s','point '),(r'\bl\.$','lake'),(r'\bi\.$','island'),(r'\bis\.$','island'),(r'\bprov\.?\s*park','park'),(r'\bpk\.?$','park'),(r'\bft\.?\s','fort '),(r'\bst\.?\s','saint ')]:
    s=re.sub(a,b,s)
  s=re.sub(r'\b(provincial|regional|ecological)\b','',s)
  return re.sub(r'[^a-z0-9]','',s)
for name,ftype,cat,pos,x,y in json.loads((cache/'bc-geographic-names-3005.json').read_text()):
  if pos=='MOUTH':continue
  GN[nkey(name)].append((x,y,name,ftype))
# Named polygons: parks, protected areas, ecological reserves, conservancies (TANTALIS) and municipalities (ABMS).
POLY=defaultdict(list)
def _pkeys(n):
  n=re.sub(r'\s*[\[(]a\.?k\.?a\.?[^\])]*[\])]?','',n,flags=re.I)
  ks={nkey(n)}
  base=re.sub(r'\s+(provincial park|park|protected area|ecological reserve|conservancy|marine park)$','',n,flags=re.I)
  ks|={nkey(base+' park'),nkey(base+' ecological reserve'),nkey(base+' protected area')}
  return ks
for _x in sorted((cache/'registry').glob('TA_*.json')):
  for _f in json.loads(_x.read_text())['features']:
    _p=_f['properties'];_n=_p.get('PROTECTED_LANDS_NAME') or _p.get('CONSERVANCY_AREA_NAME')
    _g=make_valid(shape(_f['geometry']))
    for k in _pkeys(_n):POLY[k].append(_g)
_mf=cache/'registry'/'municipalities.json'
if not _mf.exists():
  import subprocess as _sp
  _mf.write_bytes(_sp.check_output(['curl','-fsSL','--max-time','300','https://openmaps.gov.bc.ca/geo/pub/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=pub:WHSE_LEGAL_ADMIN_BOUNDARIES.ABMS_MUNICIPALITIES_SP&outputFormat=json&srsName=EPSG:3005&propertyName=ADMIN_AREA_NAME,SHAPE']))
for _f in json.loads(_mf.read_text())['features']:
  _n=_f['properties']['ADMIN_AREA_NAME'];_g=make_valid(shape(_f['geometry']))
  for k in {nkey(_n),nkey(re.sub(r'^.*? of ','',_n))}:POLY[k].append(_g)
# ---------- page parsing ----------
BW=lambda c:c is not None and len(c)==3
def lum(c):return sum(c)/3 if c else None
def recoloured(doc,pno):
  """Copy of one page where every pattern fill becomes a unique solid RGB colour."""
  page=doc[pno];out=pymupdf.open();out.insert_pdf(doc,from_page=pno,to_page=pno);p=out[0]
  pats={}
  for x in p.get_contents():
    s=out.xref_stream(x)
    def sub(m):
      k=m.group(1).decode()
      i=pats.setdefault(k,len(pats)+1)
      return (f'{(37*i%97)/100+0.01:.2f} {0.02:.2f} {(53*i%89)/100+0.01:.2f} rg').encode()
    s2=re.sub(rb'/CS\d+\s+cs\s*/(P\d+)\s+scn',sub,s)
    s2=re.sub(rb'/(P\d+)\s+scn',sub,s2)
    if s2!=s:out.update_stream(x,s2)
  return out,p,{(round((37*i%97)/100+0.01,2),0.02,round((53*i%89)/100+0.01,2)):k for k,i in pats.items()}
def path_polys(d):
  rings=[];cur=[]
  for it in d['items']:
    if it[0]=='re':
      r=it[1];rings.append([(r.x0,r.y0),(r.x1,r.y0),(r.x1,r.y1),(r.x0,r.y1)]);continue
    if it[0]=='qu':
      q=it[1];rings.append([tuple(q.ul),tuple(q.ur),tuple(q.lr),tuple(q.ll)]);continue
    a=tuple(it[1]);b=tuple(it[-1])
    if cur and (abs(cur[-1][0]-a[0])>.01 or abs(cur[-1][1]-a[1])>.01):rings.append(cur);cur=[]
    if not cur:cur=[a]
    if it[0]=='c':
      p0,p1,p2,p3=[np.array(tuple(v)) for v in it[1:5]]
      for t in np.linspace(.125,1,8):cur.append(tuple((1-t)**3*p0+3*t*(1-t)**2*p1+3*t*t*(1-t)*p2+t**3*p3))
    else:cur.append(b)
  if cur:rings.append(cur)
  polys=[make_valid(Polygon(r)) for r in rings if len(r)>=3 and Polygon(r).area>0.05]
  if not polys:return None
  # even-odd style: symmetric difference handles holes drawn as inner rings
  g=polys[0]
  for p in polys[1:]:g=g.symmetric_difference(p) if d.get('even_odd') else g.union(p)
  return make_valid(g)
def classify(text):
  t=text.lower()
  if re.search(r'no hunting|no shooting (or|and) (no )?hunting|hunting (is )?(prohibited|closed)|closed to hunting|no open season|closed area',t) and not re.search(r'except|permitted|by permission',t[:12]):return 'No hunting'
  if re.search(r'no shooting|discharge.*prohibited|no discharge',t):return 'No shooting'
  if re.search(r'shot only|shotgun|bow only|archery|rifles? prohibited|single projectile|firearms? restrict|no rifle|bow or',t):return 'Weapon restriction'
  if re.search(r'hunting by permission|permission only|youth|season|antlerless|special',t):return None
  return None
def label_for(cls,text):
  t=text.lower()
  if cls=='No hunting':return 'No shooting or hunting' if 'shoot' in t else 'No hunting'
  if cls=='No shooting':return 'No shooting'
  if 'shot only' in t:return 'Weapon restriction · shot only'
  if 'bow only' in t:return 'Weapon restriction · bow only'
  if 'rifle' in t:return 'Weapon restriction · no rifles'
  if 'single projectile' in t:return 'Weapon restriction · single projectile'
  return 'Weapon restriction'
STOP=re.compile(r'^(m\.?\s*u\.?|management unit|km|mi|n|s|e|w|n\.?e\.?|i\.?r\.?\s*\d*|hwy|highway|road|rd\.?|fsr|trail|powerline|railway|r\.?r\.?|legend|scale|\d+|[\d.,\s]+(m|km|ft)?|map [a-j]\d+.*)$',re.I)
def map_frames(page):
  frames=[]
  for d in page.get_drawings():
    if d['type'] not in('s','fs') or not d['items']:continue
    r=d['rect']
    if r.width<55 or r.height<45:continue
    if len(d['items'])==1 and d['items'][0][0]=='re' or (len(d['items'])==4 and all(i[0]=='l' for i in d['items'])):
      if not d.get('fill') or lum(d['fill'])>0.95:frames.append(pymupdf.Rect(r))
  # drop frames that contain another frame of near-identical size (double borders)
  out=[]
  for f in sorted(frames,key=lambda r:r.width*r.height):
    if any(abs(f.x0-g.x0)<3 and abs(f.y0-g.y0)<3 and abs(f.x1-g.x1)<3 and abs(f.y1-g.y1)<3 for g in out):continue
    out.append(f)
  return out
def captions(page):
  caps=[];blocks=page.get_text('dict')['blocks']
  for b in blocks:
    for l in b.get('lines',[]):
      t=''.join(s['text'] for s in l['spans']).strip()
      m=re.match(r'^Map ([A-J]\d{1,2})\b',t)
      if m:
        full=' '.join(''.join(s['text'] for s in ll['spans']) for ll in b['lines'])
        caps.append(dict(key=m[1],rect=pymupdf.Rect(l['bbox']),block=pymupdf.Rect(b['bbox']),text=' '.join(full.split())))
  return caps
def assign(caps,frames):
  pairs=[]
  for c in caps:
    for f in frames:
      cr=c['rect']
      below=-6<=cr.y0-f.y1<=30 and min(cr.x1,f.x1)-max(cr.x0,f.x0)>0.3*cr.width
      right=-6<=cr.x0-f.x1<=30 and min(cr.y1,f.y1)-max(cr.y0,f.y0)>0 and cr.y0>=f.y0-5
      inside=f.contains(cr) and cr.y0>f.y1-40
      if below or right or inside:pairs.append(((abs(cr.y0-f.y1) if below else abs(cr.x0-f.x1) if right else 50),c['key'],f))
  out={};used=set()
  for d,k,f in sorted(pairs,key=lambda x:x[0]):
    fk=tuple(round(v) for v in f)
    if k in out or fk in used:continue
    out[k]=f;used.add(fk)
  return out
def labels(page,frame,exclude):
  lines=[]
  for b in page.get_text('dict',clip=frame)['blocks']:
    for l in b.get('lines',[]):
      r=pymupdf.Rect(l['bbox'])
      if not frame.contains(r) or any(e.intersects(r) for e in exclude):continue
      t=' '.join(''.join(s['text'] for s in l['spans']).split())
      if t and not STOP.match(t) and re.search(r'[A-Za-z]{3}',t):lines.append((t,r,max(s['size'] for s in l['spans'])))
  cands=[(t,r) for t,r,_ in lines]
  # two-line labels (e.g. "Port" / "Renfrew")
  for (t1,r1,s1),(t2,r2,s2) in itertools.permutations(lines,2):
    if 0<=r2.y0-r1.y1<=s1*0.8 and abs((r1.x0+r1.x1)/2-(r2.x0+r2.x1)/2)<max(r1.width,r2.width)/2+4 and abs(s1-s2)<1:
      cands.append((t1+' '+t2,r1|r2))
  return cands
import subprocess,urllib.parse
from shapely.ops import nearest_points
from shapely import force_2d as force2d
def wfs(layer,cql,props):
  q=urllib.parse.urlencode(dict(service='WFS',version='1.0.0',request='GetFeature',typeName='pub:WHSE_BASEMAPPING.'+layer,outputFormat='json',srsName='EPSG:3005',propertyName=props,CQL_FILTER=cql))
  f=cache/'georef-wfs'/(layer+'-'+hashlib.sha256(q.encode()).hexdigest()[:16]+'.json')
  if not f.exists():
    f.parent.mkdir(exist_ok=True)
    f.write_bytes(subprocess.check_output(['curl','-fsSL','--retry','2','--max-time','180','https://openmaps.gov.bc.ca/geo/pub/ows?'+q]))
  return json.loads(f.read_bytes())['features']
ABBR=[(r'\bCrk?\.?$','Creek'),(r'\bCk\.?$','Creek'),(r'\bR\.$','River'),(r'\bRiv\.?$','River'),(r'\bL\.$','Lake'),(r'\bLk\.?$','Lake'),(r'^Mt\.?\s','Mount '),(r'\bPt\.?$','Point'),(r'\bI\.$','Island'),(r'\bIs\.$','Islands'),(r'\bProv\.?\s*Park$','Park'),(r'\bPk\.?$','Park')]
def full_name(t):
  t=' '.join(t.replace('’',"'").split())
  for a,b in ABBR:t=re.sub(a,b,t)
  return t.title() if t.isupper() else t
OFFMAP=re.compile(r'\d+\s*(km|kms|m|ft)\b|→|←|^to\s',re.I)
def constraints(cands,area):
  """Label -> official geometry constraints inside the search area (BC Albers)."""
  names={};out=[]
  for t,r in cands:
    if OFFMAP.search(t):continue
    n=full_name(t)
    if len(n)<4 or n.lower() in('river','creek','lake','park','island','mount','point'):continue
    names.setdefault(n,[]).append(((r.x0+r.x1)/2,(r.y0+r.y1)/2))
  bb=area.bounds
  streams=[n for n in names if re.search(r'(Creek|River|Brook)$',n)]
  lakes=[n for n in names if re.search(r'^Lake |Lake$|Lakes$',n)]
  geo=defaultdict(list)
  def chunks(xs):return [xs[i:i+40] for i in range(0,len(xs),40)]
  for ch in chunks(sorted(streams)):
    cql=f"BBOX(GEOMETRY,{bb[0]},{bb[1]},{bb[2]},{bb[3]}) AND GNIS_NAME IN ("+','.join("'"+n.replace("'","''")+"'" for n in ch)+")"
    for f in wfs('FWA_STREAM_NETWORKS_SP',cql,'GNIS_NAME,GEOMETRY'):geo[('stream',f['properties']['GNIS_NAME'])].append(force2d(shape(f['geometry'])))
  for ch in chunks(sorted(lakes)):
    cql=f"BBOX(GEOMETRY,{bb[0]},{bb[1]},{bb[2]},{bb[3]}) AND GNIS_NAME_1 IN ("+','.join("'"+n.replace("'","''")+"'" for n in ch)+")"
    for f in wfs('FWA_LAKES_POLY',cql,'GNIS_NAME_1,GEOMETRY'):geo[('lake',f['properties']['GNIS_NAME_1'])].append(force2d(shape(f['geometry'])))
  ROADSUF={'Road':'Rd','Rd':'Rd','Rd.':'Rd','Drive':'Dr','Dr.':'Dr','Avenue':'Ave','Ave.':'Ave','Highway':'Hwy','Street':'St','St.':'St','Mainline':'Mainline','Main':'Main','FSR':'FSR'}
  roads={}
  for n in names:
    m=re.match(r"^(?:Hwy\.?|Highway)\s*#?\s*(\d{1,3}[A-Z]?)$",n,re.I)
    if m:roads[n]=('hwy',m[1]);continue
    m=re.match(r"^(.+?)\s+(Road|Rd\.?|Drive|Dr\.|Avenue|Ave\.|Street|Mainline|Main|FSR)$",n)
    if m and len(m[1])>=3:roads[n]=('name',m[1].strip()+' '+ROADSUF.get(m[2],m[2]))
  rn=sorted({v for k,v in roads.values() if k=='name'});hn=sorted({v for k,v in roads.values() if k=='hwy'})
  for ch in chunks(rn):
    cql=f"BBOX(GEOMETRY,{bb[0]},{bb[1]},{bb[2]},{bb[3]}) AND ROAD_NAME_FULL IN ("+','.join("'"+n.replace("'","''")+"'" for n in ch)+")"
    for f in wfs('DRA_DGTL_ROAD_ATLAS_MPAR_SP',cql,'ROAD_NAME_FULL,GEOMETRY'):geo[('road',f['properties']['ROAD_NAME_FULL'])].append(force2d(shape(f['geometry'])))
  if hn:
    cql=f"BBOX(GEOMETRY,{bb[0]},{bb[1]},{bb[2]},{bb[3]}) AND HIGHWAY_ROUTE_NUMBER IN ("+','.join("'"+n+"'" for n in hn)+")"
    for f in wfs('DRA_DGTL_ROAD_ATLAS_MPAR_SP',cql,'HIGHWAY_ROUTE_NUMBER,GEOMETRY'):geo[('hwy',f['properties']['HIGHWAY_ROUTE_NUMBER'])].append(force2d(shape(f['geometry'])))
  isl=[n for n in names if re.search(r'Islands?$',n)]
  for ch in chunks(sorted(isl)):
    cql=f"BBOX(GEOMETRY,{bb[0]},{bb[1]},{bb[2]},{bb[3]}) AND GNIS_NAME_1 IN ("+','.join("'"+n.replace("'","''")+"'" for n in ch)+")"
    for f in wfs('FWA_ISLANDS_POLY',cql,'GNIS_NAME_1,GEOMETRY'):geo[('island',f['properties']['GNIS_NAME_1'])].append(force2d(shape(f['geometry'])))
  for n,pts in names.items():
    feats=[]
    for g in POLY.get(nkey(n),[]):
      if g.distance(area)<1:feats.append(('poly',g))
    if geo.get(('island',n)):
      for c in getattr(unary_union(geo[('island',n)]),'geoms',[unary_union(geo[('island',n)])]):
        if c.distance(area)<1:feats.append(('poly',c))
    if n in roads:
      k,v=roads[n];key=('road',v) if k=='name' else ('hwy',v)
      if geo.get(key):
        g=unary_union(geo[key])
        if g.distance(area)<1:feats.append(('line',g))
    for kind in('stream','lake'):
      if geo.get((kind,n)):
        g=unary_union(geo[(kind,n)])
        # one named feature can occur several times in a region: keep separate components as alternatives
        for c in (getattr(g,'geoms',[g]) if kind=='lake' else [g]):
          if c.distance(area)<1:feats.append((kind,c))
    for x,y,name,ftype in GN.get(nkey(n),[]):
      pt=Point(x,y)
      if area.contains(pt) or area.distance(pt)<1:feats.append(('point',pt))
    for p in pts:
      for kind,g in feats:out.append(dict(label=n,pdf=p,kind=kind,geom=g))
  return out
def apply(params,P):
  s,th,tx,ty=params
  c,sn=math.cos(th),math.sin(th)
  x=P[:,0];y=-P[:,1]
  return np.c_[s*(c*x-sn*y)+tx,s*(sn*x+c*y)+ty]
def solve(P,G,rot):
  """Closed-form least squares: north-up (3 params) or similarity (4 params)."""
  if rot and len(P)>=3:
    z=P[:,0]-1j*P[:,1];w=G[:,0]+1j*G[:,1]
    (m,q),*_=np.linalg.lstsq(np.c_[z,np.ones(len(z))],w,rcond=None)
    th=math.atan2(m.imag,m.real)
    if abs(math.degrees(th))<=10:return (abs(m),th,q.real,q.imag)
  n=len(P);A=np.zeros((2*n,3));b=np.zeros(2*n)
  A[0::2,0]=P[:,0];A[0::2,1]=1;A[1::2,0]=-P[:,1];A[1::2,2]=1;b[0::2]=G[:,0];b[1::2]=G[:,1]
  s,tx,ty=np.linalg.lstsq(A,b,rcond=None)[0]
  return (s,0.0,tx,ty)
def icp(cons,params,rot,iters=12):
  P=np.array([c['pdf'] for c in cons])
  for _ in range(iters):
    X=apply(params,P)
    G=np.array([nearest_points(c['geom'],Point(*x))[0].coords[0][:2] for c,x in zip(cons,X)])
    new=solve(P,G,rot)
    if max(abs(new[0]-params[0])/params[0],abs(new[2]-params[2]),abs(new[3]-params[3]))<1e-3:params=new;break
    params=new
  X=apply(params,P)
  d=np.array([c['geom'].distance(Point(*x)) for c,x in zip(cons,X)])
  return params,d
def register(cands,near):
  area=near.buffer(30000)
  cons=constraints(cands,area)
  anchors=[c for c in cons if c['kind']=='point' or (c['kind'] in('lake','poly') and c['geom'].area<1.5e7)]
  labels_n=len({c['label'] for c in cons})
  if labels_n<3:return None,cons
  best=None
  for a,b in itertools.combinations(anchors,2):
    if a['label']==b['label']:continue
    pa,pb=np.array(a['pdf']),np.array(b['pdf']);ga=np.array(a['geom'].centroid.coords[0]);gb=np.array(b['geom'].centroid.coords[0])
    dp=np.linalg.norm(pa-pb);dg=np.linalg.norm(ga-gb)
    if dp<12 or dg<150:continue
    s=dg/dp
    if not 2<=s<=3000:continue
    ang=math.degrees(math.atan2(-(pb[1]-pa[1]),pb[0]-pa[0])-math.atan2(gb[1]-ga[1],gb[0]-ga[0]));ang=(ang+180)%360-180
    if abs(ang)>20:continue
    params=solve(np.array([pa,pb]),np.array([ga,gb]),False)
    tol=max(400,10*s)
    X=apply(params,np.array([c['pdf'] for c in cons]))
    d=np.array([c['geom'].distance(Point(*x)) for c,x in zip(cons,X)])
    # best feature per label
    per={}
    for i,c in enumerate(cons):
      if d[i]<tol and (c['label'] not in per or d[i]<d[per[c['label']]]):per[c['label']]=i
    score=(len(per),-float(np.median([d[i] for i in per.values()])) if per else 0)
    if best is None or score>best[0]:best=(score,list(per.values()),params,tol)
  if not best or len(best[1])<3:return None,cons
  keep=[cons[i] for i in best[1]];rot=len(keep)>=4
  params,d=icp(keep,best[2],rot)
  # drop gross outliers after refinement, then refine again
  tol=max(400,10*params[0])
  keep=[c for c,e in zip(keep,d) if e<tol]
  if len(keep)<3 or sum(c['kind'] in('point','lake','poly') for c in keep)<1:return None,cons
  rot=len(keep)>=4
  params,d=icp(keep,params,rot)
  loo=[]
  for j in range(len(keep)):
    rest=keep[:j]+keep[j+1:]
    pj,_=icp(rest,params,rot and len(rest)>=4)
    c=keep[j];P1=Point(*apply(pj,np.array([c['pdf']]))[0])
    # Checkpoints are point-like: named places, and small lakes, islands or parks measured to their centre.
    # Streams, roads and large polygons only constrain the fit (a label inside a big polygon always scores 0 m).
    if c['kind']=='point':loo.append(float(c['geom'].distance(P1)))
    elif c['kind'] in('lake','poly') and c['geom'].area<1.5e7:loo.append(float(c['geom'].centroid.distance(P1)))
    else:loo.append(None)
  chk=[l for l in loo if l is not None]
  if len(chk)<3:return None,cons
  f=lambda Q:apply(params,Q)
  return dict(f=f,scale=float(params[0]),rotationDeg=round(math.degrees(params[1]),2),controls=[dict(label=c['label'],kind=c['kind'],pdf=[round(v,1) for v in c['pdf']],residualM=round(float(e)),looErrorM=(round(l) if l is not None else None)) for c,e,l in zip(keep,d,loo)],checkM=round(max(chk)),checkpoints=len(chk),rotation=rot),cons
def extract(page,frame,cap,colours,patmap,exclude):
  """Return {class:[shapely polygons in PDF coords]} and legend info."""
  ds=[d for d in page.get_drawings() if d.get('fill') is not None and d['type'] in('f','fs') and frame.contains(d['rect']) and d['rect'].width*d['rect'].height<0.97*frame.width*frame.height]
  def ckey(c):return tuple(round(v,2) for v in c)
  # legend: small swatches with text to the right
  legend={};swatches=[]
  words=[(pymupdf.Rect(l['bbox']),' '.join(''.join(s['text'] for s in l['spans']).split())) for b in page.get_text('dict',clip=frame)['blocks'] for l in b.get('lines',[])]
  for d in ds:
    r=d['rect']
    if r.width<=26 and r.height<=16 and r.width>=4 and r.height>=3:
      txt=[t for wr,t in words if 0<=wr.x0-r.x1<=40 and min(wr.y1,r.y1)-max(wr.y0,r.y0)>min(r.height,wr.height)*0.4]
      if txt:
        legend.setdefault(ckey(d['fill']),' '.join(txt));swatches.append(r)
  # a legend line may describe a swatch through its own colour key text, e.g. "NO SHOOTING AREA"
  byclass=defaultdict(list);unclassified=defaultdict(float)
  capcls=[c for c in [classify(cap)] if c]
  for d in ds:
    r=d['rect'];k=ckey(d['fill']);L=lum(d['fill'])
    if any(r.intersects(s) and r.width<=26 for s in swatches):continue
    if r.width*r.height<20:continue
    if k in legend:
      cls=classify(legend[k]);text=legend[k]
    elif L>0.97 or L<0.3 or (L>0.9 and k not in patmap):continue
    elif len(set(map(classify,legend.values()))-{None})>=1:continue  # legend exists but this fill is not in it
    else:
      cls=capcls[0] if capcls else None;text=cap
    if not cls:unclassified[k]+=r.width*r.height;continue
    g=path_polys(d)
    if g is not None and not g.is_empty:byclass[(cls,label_for(cls,text))].append(g)
  return byclass,legend,dict(unclassified)
def run():
  feats=[];audit={}
  scope=json.loads((root/'source-data/bc-harvest/gos-zone-pilot/restriction-ledger.json').read_text())
  wanted={}
  for e in scope['entries']:
    if e['key'].startswith('SYN-') and {'No hunting','No shooting','Weapon restriction'}&set(e.get('categories',[e['category']])):
      wanted.setdefault(e['key'][4:],dict(units=[],title=e['title'],region=e['region']))['units'].append(e['wmu'])
  for rg in REGIONS:
    raw=(cache/f'current-{rg}.pdf').read_bytes();sha=hashlib.sha256(raw).hexdigest()
    assert sha==census['sources'][rg]
    doc=pymupdf.open(stream=raw,filetype='pdf')
    for pno in range(len(doc)):
      tmp,page,patmap=recoloured(doc,pno)
      caps=[c for c in captions(page) if c['key'] in wanted]
      if not caps:continue
      frames=map_frames(page);fa=assign(caps,frames)
      for c in caps:
        k=c['key'];info=wanted[k];rec=audit.setdefault(k,dict(region=rg,page=pno+1,caption=c['text'][:220],units=sorted(set(info['units']))))
        f=fa.get(k)
        if not f:rec['result']='No map frame found next to the caption';continue
        rec['frame']=[round(v,1) for v in f]
        excl=[c['block']]
        cands=labels(page,f,excl)
        near=unary_union([W[u] for u in rec['units'] if u in W]) if rec['units'] else unary_union([g for u,g in W.items() if region(u)==rg])
        reg,corr=register(cands,near)
        rec['candidateLabels']=len(cands);rec['constraints']=len(corr);rec['constraintLabels']=len({c['label'] for c in corr})
        if not reg:rec['result']='Fewer than 3 agreeing named-feature controls (or fewer than 3 point checkpoints)';continue
        rec.update(checkpoints=reg['checkpoints'],checkM=reg['checkM'],controls=reg['controls'],metresPerPoint=round(reg['scale'],1),model='similarity' if reg['rotation'] else 'north-up scale+offset',rotationDeg=reg['rotationDeg'])
        byclass,legend,uncl=extract(page,f,c['text'],None,patmap,excl)
        rec['legend']={str(k):v for k,v in legend.items()};rec['unclassifiedFillPt2']={str(k):round(v) for k,v in uncl.items()}
        if not byclass:rec['result']='No restriction fill identified in the map';continue
        T=lambda g:transform(lambda x,y,z=None:tuple(reg['f'](np.c_[np.atleast_1d(x),np.atleast_1d(y)]).T),g)
        parts={}
        for (cls,lab),gs in byclass.items():
          g=make_valid(T(unary_union(gs)))
          g=unary_union([p for p in getattr(g,'geoms',[g]) if p.geom_type in('Polygon','MultiPolygon')])
          if not g.is_empty:parts[(cls,lab)]=g
        allg=unary_union(list(parts.values()))
        units=rec['units'] or [u for u,w in W.items() if region(u)==rg]
        cited=unary_union([W[u] for u in units])
        overlap=allg.intersection(cited).area/max(allg.area,1)
        rec['citedOverlap']=round(overlap,3);rec['areaKm2']=round(allg.area/1e6,3)
        if reg['checkM']>MAX_CHECK_M:rec['result']=f"Checkpoint error {reg['checkM']} m exceeds {MAX_CHECK_M} m";continue
        if overlap<0.5:rec['result']=f'Registered fill overlaps the cited WMUs by only {overlap:.0%}';continue
        rec['result']='accepted';rec['classes']={}
        for (cls,lab),g in parts.items():
          for u in units:
            q=make_valid(g.intersection(W[u]))
            q=unary_union([p for p in getattr(q,'geoms',[q]) if p.geom_type in('Polygon','MultiPolygon')]) if not q.is_empty else q
            if q.is_empty or q.area<2000:continue
            q=make_valid(q.simplify(10,preserve_topology=True))
            rec['classes'].setdefault(lab,[]).append(u)
            desc=(f"{lab} from synopsis Map {k} ({c['text'][:160]}). Estimated boundary: georeferenced from the regional synopsis map with {len(reg['controls'])} named-place controls; "
                  f"checkpoint error up to {reg['checkM']:,} m. Check the written regulation, posted signs and the official map before relying on the line.")
            feats.append(dict(type='Feature',geometry=mapping(transform(INV,q)),properties=dict(id='Map '+k+('' if len(parts)==1 else ' · '+lab.split(' · ')[-1]),wmu=u,category='closure',
              title=re.sub(r'^Map [A-J]\d+\s*','',c['text']).split('(')[0].strip(' -–.')[:90] or 'Map '+k,label=lab+' · estimated',dates='See synopsis',description=desc,status='georeferenced-synopsis-estimate',
              source=PDF[rg]+f'#page={pno+1}',synopsis=PDF[rg]+f'#page={pno+1}',synopsisId=k,regulation='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/76_84_00',reference=f'Region {rg} synopsis Map {k}',
              sourceSha256=sha,checkM=reg['checkM'],controls=len(reg['controls']),areaKm2=round(q.area/1e6,3))))
  (base/'synopsis-georef.json').write_text(json.dumps(feats,separators=(',',':'),ensure_ascii=False))
  for k in wanted:
    if k not in audit:audit[k]=dict(region=wanted[k]['region'],result='Caption not found on any synopsis page',caption=wanted[k]['title'][:200])
  (base/'synopsis-georef-audit.json').write_text(json.dumps(audit,indent=1,ensure_ascii=False))
  from collections import Counter
  print('maps',len(audit),'accepted',sum(r.get('result')=='accepted' for r in audit.values()),'features',len(feats))
  print(Counter(re.sub(r'\d[\d,]* m','N m',re.sub(r'\d+%','N%',r.get('result',''))) for r in audit.values()))
if __name__=='__main__':run()
