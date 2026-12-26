"""Anchor-label fitter for regional harvest maps whose panels share one extent.
usage: harv_fit3.py IMAGE OUTPREFIX ANCHORS_JSON
ANCHORS_JSON: {"panel": k, "pts": {"5-23": [x, y], ...}, "mode": "grey"|"orange", "legend": [[x,y],...4]}
"""
import sys,json
import numpy as np, fitz
from shapely.geometry import shape, Point, box
from shapely.ops import transform, polylabel
from shapely import prepared
from pyproj import Transformer
img,outp,anc=sys.argv[1],sys.argv[2],json.loads(sys.argv[3])
pm=fitz.Pixmap(img);A=np.frombuffer(pm.samples,np.uint8).reshape(pm.height,pm.width,pm.n)[:,:,:3].astype(int)
H,W=A.shape[:2];lum=A.mean(2);dark=lum<90
hs=[]
for y in range(H):
  d=np.diff(np.concatenate([[0],dark[y].astype(int),[0]]));
  for a,b in zip(np.where(d==1)[0],np.where(d==-1)[0]):
    if b-a>=300: hs.append((y,a,b))
edges=[]
for y,a,b in hs:
  if edges and abs(edges[-1][1]-a)<6 and abs(edges[-1][2]-b)<6 and y-edges[-1][3]<=2: edges[-1][3]=y
  else: edges.append([y,a,b,y])
frames=[];used=set()
for i,(y,a,b,_) in enumerate(edges):
  if i in used: continue
  for j in range(i+1,len(edges)):
    y2,a2,b2,_=edges[j]
    if j not in used and abs(a2-a)<8 and abs(b2-b)<8 and y2-y>250: frames.append((a,y,b,y2));used|={i,j};break
fr2=[]
for f in sorted(frames,key=lambda f:(f[3]-f[1])):
  if not (500<f[3]-f[1]<760): continue
  if any(abs(f[0]-g[0])<15 and abs(f[1]-g[1])<15 for g in fr2): continue
  fr2.append(f)
frames=fr2
frames.sort(key=lambda f:(f[1]//200,f[0]))
print('frames',frames)
sub=json.load(open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'..','..','source-data','yukon','')+'yt-subzones.json'))
tr=Transformer.from_crs(4326,3578,always_xy=True).transform
polys={f['properties']['gms']:transform(tr,shape(f['geometry'])) for f in sub['features']}
def lp(g):
  g=max(getattr(g,'geoms',[g]),key=lambda x:x.area);return polylabel(g,tolerance=200)
F0=frames[anc['panel']]
src=[];dst=[]
for u,(x,y) in anc['pts'].items():
  p=lp(polys[u]);src.append((p.x,p.y));dst.append((x-F0[0],y-F0[1]))
src=np.array(src);dst=np.array(dst)
# similarity without rotation: px = s*X + a ; py = -s*Y + b
M=[];v=[]
for (X,Y),(x,y) in zip(src,dst): M+= [[X,1,0],[-Y,0,1]]; v+=[x,y]
s,a,b=np.linalg.lstsq(np.array(M),np.array(v),rcond=None)[0]
pred=np.c_[s*src[:,0]+a,-s*src[:,1]+b];print('anchor residual px',np.abs(pred-dst).max().round(1),'scale',s)
leg=np.array([np.median(A[y-5:y+6,x-8:x+9].reshape(-1,3),0) for x,y in anc['legend']])
print('legend',leg)
out={};ov=A.copy().astype(np.uint8)
for k,(fx0,fy0,fx1,fy1) in enumerate(frames):
  f=lambda x,y,z=None:(fx0+s*np.asarray(x)+a, fy0-s*np.asarray(y)+b)
  fb=box(fx0+4,fy0+4,fx1-4,fy1-4);res={}
  for u,p in polys.items():
    q=transform(f,p)
    if not fb.intersects(q): continue
    inner=q.buffer(-3).intersection(fb)
    if inner.is_empty or inner.area<20: continue
    x0,y0,x1,y1=[int(v) for v in inner.bounds];pr=prepared.prep(inner)
    pp=np.array([(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1) if pr.contains(Point(x,y))])
    if len(pp)==0: continue
    C=A[pp[:,1],pp[:,0]];L=C.mean(1)
    # ignore road/label pixels: keep the dominant colour
    c=np.median(C,0)
    if c.min()>232: cl=0
    else: cl=int(np.argmin(np.abs(leg-c).sum(1)))+1
    dist=float(np.abs(leg-c).sum(1).min()) if cl else 0.0
    res[u]=dict(cls=cl,n=int(len(pp)),dist=round(dist,1),frac=round(q.intersection(fb).area/q.area,2))
    for g in getattr(q,'geoms',[q]):
      cc=np.array(g.exterior.coords).astype(int);ok=(cc[:,0]>fx0)&(cc[:,0]<fx1)&(cc[:,1]>fy0)&(cc[:,1]<fy1);cc=cc[ok];ov[cc[:,1],cc[:,0]]=[255,0,0]
  out[k]=dict(box=[int(v) for v in (fx0,fy0,fx1,fy1)],units=res)
json.dump(out,open(outp+'.json','w'))
fitz.Pixmap(fitz.csRGB,W,H,ov.astype(np.uint8).tobytes(),False).save(outp+'-overlay.png')
