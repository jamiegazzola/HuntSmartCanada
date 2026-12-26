"""Regional harvest-map fitter: each panel is a black frame; fit GeoYukon to the visible green border by FFT cross-correlation over scales.
usage: harv_fit2.py IMAGE OUTPREFIX [smin smax]   (scale in px per km)
"""
import sys,json
import numpy as np, fitz
from shapely.geometry import shape, Point
from shapely.ops import transform
from shapely import prepared, union_all
from pyproj import Transformer
img,outp=sys.argv[1],sys.argv[2]
smin,smax=(float(sys.argv[3]),float(sys.argv[4])) if len(sys.argv)>4 else (0.2,3.0)
pm=fitz.Pixmap(img)
A=np.frombuffer(pm.samples,dtype=np.uint8).reshape(pm.height,pm.width,pm.n)[:,:,:3].astype(int)
H,W=A.shape[:2];R,G,B=A[...,0],A[...,1],A[...,2]
lum=A.mean(2)
green=(G>120)&(G-R>35)&(G-B>25)
dark=lum<90
# frames: long horizontal dark runs
hs=[]
for y in range(H):
  r=dark[y];d=np.diff(np.concatenate([[0],r.astype(int),[0]]));st=np.where(d==1)[0];en=np.where(d==-1)[0]
  for a,b in zip(st,en):
    if b-a>=300: hs.append((y,a,b))
# merge consecutive rows
edges=[]
for y,a,b in hs:
  if edges and abs(edges[-1][1]-a)<6 and abs(edges[-1][2]-b)<6 and y-edges[-1][3]<=2: edges[-1][3]=y
  else: edges.append([y,a,b,y])
frames=[]
used=set()
for i,(y,a,b,_) in enumerate(edges):
  if i in used: continue
  for j in range(i+1,len(edges)):
    y2,a2,b2,_=edges[j]
    if j not in used and abs(a2-a)<8 and abs(b2-b)<8 and y2-y>250:
      frames.append((a+4,edges[i][3]+3,b-4,y2-3));used|={i,j};break
fr2=[]
for f in sorted(frames,key=lambda f:(f[3]-f[1])):
  if not (500<f[3]-f[1]<700): continue
  if any(abs(f[0]-g[0])<15 and abs(f[1]-g[1])<15 for g in fr2): continue
  fr2.append(f)
frames=sorted(fr2,key=lambda f:(f[1]//200,f[0]))
print('frames',frames)
sub=json.load(open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'..','..','source-data','yukon','')+'yt-subzones.json'))
tr=Transformer.from_crs(4326,3578,always_xy=True).transform
polys=[(f['properties']['gms'],transform(tr,shape(f['geometry']))) for f in sub['features']]
yk=union_all([p for _,p in polys]).buffer(0)
geoms=getattr(yk,'geoms',[yk])
border=np.vstack([np.array(g.exterior.coords) for g in geoms])
# densify border to ~0.5 km
pts=[]
for g in geoms:
  ls=g.exterior; n=int(ls.length/500)+2
  pts+= [ls.interpolate(t,normalized=True).coords[0] for t in np.linspace(0,1,n)]
border=np.array(pts)/1000.0  # km
X0,Y0=border[:,0].min(),border[:,1].max()
out={};ov=A.copy().astype(np.uint8)
for k,(x0,y0,x1,y1) in enumerate(frames):
  fw,fh=x1-x0,y1-y0
  gm=green[y0:y1,x0:x1].astype(float)
  # dilate green mask by 2px for tolerance
  from numpy.lib.stride_tricks import sliding_window_view as sw
  pad=np.pad(gm,2);gd=sw(pad,(5,5)).max((2,3))
  ngreen=gm.sum()
  if ngreen<200: print('panel',k,'no green');continue
  best=None
  for s in np.geomspace(smin,smax,40):
    bx=((border[:,0]-X0)*s);by=((Y0-border[:,1])*s)
    w=int(bx.max())+1;h=int(by.max())+1
    if w*h>4e7: continue
    # canvas: frame size + map size, correlate
    CW,CH=fw+w+2,fh+h+2
    M=np.zeros((CH,CW));M[by.astype(int),bx.astype(int)]=1
    F=np.zeros((CH,CW));F[:fh,:fw]=gd
    corr=np.real(np.fft.ifft2(np.fft.fft2(F)*np.conj(np.fft.fft2(M))))
    # offset (dy,dx) means map pixel (by,bx) -> frame (by+dy, bx+dx); score = hits / green pixels covered
    idx=np.unravel_index(np.argmax(corr),corr.shape);hits=corr[idx]
    dy,dx=idx;dy=dy-CH if dy>fh else dy;dx=dx-CW if dx>fw else dx
    # recall: fraction of green pixels explained
    px=(bx+dx).astype(int);py=(by+dy).astype(int);ok=(px>=0)&(px<fw)&(py>=0)&(py<fh)
    E=np.zeros((fh,fw));E[py[ok],px[ok]]=1;Ed=sw(np.pad(E,3),(7,7)).max((2,3))
    recall=(gm*Ed).sum()/ngreen; prec=hits/max(ok.sum(),1)
    sc=recall*prec
    if best is None or sc>best[0]: best=(sc,s,dx,dy,recall,prec)
  # refine
  sc,s0,dx0,dy0,rc,pr=best
  bestr=None
  for s in np.linspace(s0*0.98,s0*1.02,17):
    for dx in range(dx0-8,dx0+9):
      for dy in range(dy0-8,dy0+9):
        px=((border[:,0]-X0)*s+dx).astype(int);py=((Y0-border[:,1])*s+dy).astype(int);ok=(px>=0)&(px<fw)&(py>=0)&(py<fh)
        if ok.sum()<50: continue
        hits=gd[py[ok],px[ok]].sum()*gd[py[ok],px[ok]].mean()
        if bestr is None or hits>bestr[0]: bestr=(hits,s,dx,dy)
  _,s0,dx0,dy0=bestr
  px=((border[:,0]-X0)*s0+dx0).astype(int);py=((Y0-border[:,1])*s0+dy0).astype(int);ok=(px>=0)&(px<fw)&(py>=0)&(py<fh)
  pr=gd[py[ok],px[ok]].mean();E=np.zeros((fh,fw));E[py[ok],px[ok]]=1;Ed=sw(np.pad(E,3),(7,7)).max((2,3));rc=(gm*Ed).sum()/ngreen;sc=pr*rc
  print('panel',k,'fit',round(sc,3),'recall',round(rc,3),'prec',round(pr,3),'scale',round(s0,4))
  f=lambda x,y:(x0+(np.asarray(x)/1000-X0)*s0+dx0, y0+(Y0-np.asarray(y)/1000)*s0+dy0)
  res={}
  fr=prepared.prep(__import__('shapely.geometry',fromlist=['box']).box(x0+3,y0+3,x1-3,y1-3))
  for u,p in polys:
    q=transform(lambda x,y,z=None:f(x,y),p)
    if not fr.intersects(q): continue
    inner=q.buffer(-2.5)
    if inner.is_empty: inner=q.buffer(-1)
    if inner.is_empty: inner=q.representative_point().buffer(1.2)
    inner=inner.intersection(__import__('shapely.geometry',fromlist=['box']).box(x0+3,y0+3,x1-3,y1-3))
    if inner.is_empty: continue
    a,b,c,d=[int(v) for v in inner.bounds];prq=prepared.prep(inner)
    pp=[(x,y) for x in range(max(a,0),min(c+1,W)) for y in range(max(b,0),min(d+1,H)) if prq.contains(Point(x,y))]
    if not pp: continue
    xs=np.array([t[0] for t in pp]);ys=np.array([t[1] for t in pp])
    L=lum[ys,xs]
    res[u]=dict(med=float(np.median(L)),n=len(pp),p75=float(np.percentile(L,75)),frac=float(q.intersection(__import__('shapely.geometry',fromlist=['box']).box(x0,y0,x1,y1)).area/q.area))
    for g in getattr(q,'geoms',[q]):
      cc=np.array(g.exterior.coords).astype(int);okk=(cc[:,0]>=x0)&(cc[:,0]<x1)&(cc[:,1]>=y0)&(cc[:,1]<y1);cc=cc[okk]
      ov[cc[:,1],cc[:,0]]=[255,0,0]
  out[k]=dict(box=[int(x0),int(y0),int(x1),int(y1)],fit=[float(sc),float(s0),int(dx0),int(dy0)],units=res)
json.dump(out,open(outp+'.json','w'))
fitz.Pixmap(fitz.csRGB,W,H,ov.astype(np.uint8).tobytes(),False).save(outp+'-overlay.png')
