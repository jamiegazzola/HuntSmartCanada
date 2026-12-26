"""Fit GeoYukon subzones onto a harvest-report figure (7 small maps) and sample each subzone's grey class.
usage: harv_fit.py IMAGE OUTPREFIX   -> prints panel fits; writes OUTPREFIX-overlay.png and OUTPREFIX.json (median luminance per panel/subzone)
"""
import sys,json
import numpy as np, fitz
from shapely.geometry import shape
from shapely.ops import transform
from shapely import prepared
from pyproj import Transformer
img,outp=sys.argv[1],sys.argv[2]
pm=fitz.Pixmap(img)
A=np.frombuffer(pm.samples,dtype=np.uint8).reshape(pm.height,pm.width,pm.n)[:,:,:3].astype(int)
H,W=A.shape[:2]
R,G,B=A[...,0],A[...,1],A[...,2]
green=(G>140)&(R<150)&(B<130)&(G-R>40)
sub=json.load(open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'..','..','source-data','yukon','')+'yt-subzones.json'))
zones=json.load(open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'..','..','source-data','yukon','')+'yt-zones.json'))
tr=Transformer.from_crs(4326,3578,always_xy=True).transform
polys=[(f['properties']['gms'],transform(tr,shape(f['geometry']))) for f in sub['features']]
from shapely import union_all
yk=union_all([p for _,p in polys])
bx0,by0,bx1,by1=yk.bounds
# panels: split green mask into connected boxes by row band then column gaps
rows=np.where(green.any(1))[0]
bands=[];start=rows[0];prev=rows[0]
for y in rows[1:]:
  if y-prev>40: bands.append((start,prev));start=y
  prev=y
bands.append((start,prev))
panels=[]
for (y0,y1) in bands:
  cols=np.where(green[y0:y1+1].any(0))[0]
  s=cols[0];p=cols[0]
  for x in cols[1:]:
    if x-p>40: panels.append((s,y0,p,y1));s=x
    p=x
  panels.append((s,y0,p,y1))
panels=[p for p in panels if (p[2]-p[0])>150]
wd=min(p[2]-p[0] for p in panels);sp=[]
for p in panels:
  n=round((p[2]-p[0]+40)/(wd+50))
  if n>1:
    # several maps touching: split at the widest empty column gap of the green mask
    xs=np.where(green[p[1]:p[3]+1,p[0]:p[2]+1].any(0))[0]+p[0]
    gaps=sorted([(xs[i+1]-xs[i],xs[i]) for i in range(len(xs)-1)],reverse=True)[:n-1]
    cuts=sorted(g[1] for g in gaps);a=p[0]
    for c in cuts:
      seg=xs[(xs>=a)&(xs<=c)];sp.append((seg[0],p[1],seg[-1],p[3]));a=c+1
    seg=xs[xs>=a];sp.append((seg[0],p[1],seg[-1],p[3]))
  else: sp.append(p)
panels=sp
print('panels',panels)
out={}
ov=A.copy().astype(np.uint8)
for k,(x0,y0,x1,y1) in enumerate(panels):
  # affine from projected bounds to pixel bbox of the green outline (y flipped)
  sx=(x1-x0)/(bx1-bx0); sy=(y1-y0)/(by1-by0)
  # refine: small search over scale/offset maximizing green hits of projected border
  border=np.array(yk.exterior.coords) if yk.geom_type=='Polygon' else np.vstack([np.array(g.exterior.coords) for g in yk.geoms])
  best=None
  for ds in np.linspace(.97,1.03,13):
    for dsy in np.linspace(.97,1.03,13):
      for ox in range(-14,15,2):
        for oy in range(-10,11,2):
          px=(x0+(border[:,0]-bx0)*sx*ds+ox).astype(int); py=(y1-(border[:,1]-by0)*sy*dsy+oy).astype(int)
          ok=(px>=0)&(px<W)&(py>=0)&(py<H)
          g=np.zeros(len(px),bool);
          for dx in (-2,0,2):
            for dy in (-2,0,2):
              qx=np.clip(px+dx,0,W-1);qy=np.clip(py+dy,0,H-1);g|=green[qy,qx]
          sc=(g&ok).mean()
          if best is None or sc>best[0]: best=(sc,ds,dsy,ox,oy)
  sc,ds,dsy,ox,oy=best
  print('panel',k,'fit',round(sc,3),ds,dsy,ox,oy)
  f=lambda x,y:(x0+(x-bx0)*sx*ds+ox, y1-(y-by0)*sy*dsy+oy)
  res={}
  for u,p in polys:
    q=transform(lambda x,y,z=None:f(np.asarray(x),np.asarray(y)),p)
    inner=q.buffer(-2.5)
    if inner.is_empty: inner=q.buffer(-1)
    if inner.is_empty: inner=q.representative_point().buffer(1.2)
    a,b,c,d=[int(v) for v in inner.bounds]
    pr=prepared.prep(inner)
    from shapely.geometry import Point
    pts=[(x,y) for x in range(max(a,0),min(c+1,W)) for y in range(max(b,0),min(d+1,H)) if pr.contains(Point(x,y))]
    if not pts: pts=[tuple(int(v) for v in q.representative_point().coords[0])]
    xs=np.array([t[0] for t in pts]);ys=np.array([t[1] for t in pts])
    lum=(A[ys,xs].mean(1))
    res[u]=dict(med=float(np.median(lum)),n=len(pts),p75=float(np.percentile(lum,75)))
    ov[ys,xs]=[255,0,0] if False else ov[ys,xs]
  out[k]=dict(box=[int(x0),int(y0),int(x1),int(y1)],fit=[float(sc),float(ds),float(dsy),int(ox),int(oy)],units=res)
  # overlay subzone outlines in red
  for u,p in polys:
    q=transform(lambda x,y,z=None:f(np.asarray(x),np.asarray(y)),p)
    for g in getattr(q,'geoms',[q]):
      c=np.array(g.exterior.coords).astype(int)
      ok=(c[:,0]>=0)&(c[:,0]<W)&(c[:,1]>=0)&(c[:,1]<H);c=c[ok]
      ov[c[:,1],c[:,0]]=[255,0,0]
json.dump(out,open(outp+'.json','w'))
fitz.Pixmap(fitz.csRGB,W,H,ov.astype(np.uint8).tobytes(),False).save(outp+'-overlay.png')
