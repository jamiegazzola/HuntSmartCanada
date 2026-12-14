import json,hashlib,os,sys
from pathlib import Path
import pymupdf,numpy as np
from pypdf import PdfReader
from pyproj import CRS,Transformer
from shapely.geometry import LineString, mapping, shape
from shapely.ops import polygonize,unary_union,transform
base=Path(sys.argv[1]) if len(sys.argv)>1 else Path('source-data/bc-harvest/gos-zone-pilot/maps')
out=Path('source-data/bc-harvest/gos-zone-pilot')
url='https://www2.gov.bc.ca/assets/gov/sports-recreation-arts-and-culture/outdoor-recreation/fishing-and-hunting/hunting/regulations/maps/'
results=[]
for mu,species,zone,filename,draft in [('3-17','Bighorn Mountain Sheep','C','gos_s_3-17c.pdf',True),('7-42','Bison','E','gos_b_7-42e.pdf',False)]:
 try:
  f=base/filename
  p=PdfReader(f).pages[0];vp=max(p['/VP'],key=lambda v:(float(v['/BBox'][2])-float(v['/BBox'][0]))*(float(v['/BBox'][3])-float(v['/BBox'][1])))
  x0,y0,x1,y1=map(float,vp['/BBox']);m=vp['/Measure'];height=float(p.mediabox.height)
  crs=CRS.from_wkt(str(m['/GCS']['/WKT']));project=Transformer.from_crs('EPSG:4326',crs,always_xy=True);inverse=Transformer.from_crs(crs,'EPSG:4326',always_xy=True)
  gps=np.array(m['/GPTS'],float).reshape(-1,2); lp=np.array(m['/LPTS'],float).reshape(-1,2)
  src=np.c_[x0+lp[:,0]*(x1-x0),height-(y0+lp[:,1]*(y1-y0)),np.ones(len(lp))]
  dest=np.array([project.transform(lon,lat) for lat,lon in gps])
  fit=np.linalg.lstsq(src,dest,rcond=None)[0]; residual=np.max(np.linalg.norm(src@fit-dest,axis=1));assert residual<5,residual
  page=pymupdf.open(f)[0]
  candidates=[d for d in page.get_drawings() if d['color'] and len(d['color'])==3 and d['color'][0]>.8 and d['color'][1]<.35 and d['color'][2]<.35 and len(d['items'])>100 and d['rect'].y1<height-y0+2]
  print(mu,'candidate paths',[(len(d['items']),str(d['rect'])) for d in candidates],flush=True)
  lines=[]
  for d in candidates:
   for it in d['items']:
    if it[0]=='l':
     a,b=it[1:]; pts=np.array([[a.x,a.y,1],[b.x,b.y,1]])@fit
     if np.linalg.norm(pts[1]-pts[0])>0.01:lines.append(LineString(pts))
  poly=list(polygonize(unary_union(lines))); assert poly,'red boundary not closed'
  geom=max(poly,key=lambda g:g.area); assert geom.is_valid and geom.area>1e6
  # Cross-check the extracted polygon against the official WMU geometry where available.
  geo=json.load(open('site/map-tiles/bc-success-boundaries.json'))['bc']['index']
  # index is simplified geometry; use only if polygon coordinates exist.
  feature=next(x for x in geo['features'] if x['properties']['wmu_id']==mu)
  if feature.get('geometry') and feature['geometry']['type'] in ('Polygon','MultiPolygon'):
   w=transform(project.transform,shape(feature['geometry'])); overlap=geom.intersection(w).area/geom.area
   print(mu,'WMU overlap',overlap,flush=True); assert overlap>.90
  simplified=geom.simplify(15,preserve_topology=True)
  result={'type':'Feature','properties':{'wmu':mu,'species':species,'zone':zone,'source':url+filename,'sourceSha256':hashlib.sha256(f.read_bytes()).hexdigest(),'status':'draft-source' if draft else 'digitized-source','areaKm2':round(geom.area/1e6,2),'georefResidualM':round(float(residual),2)},'geometry':mapping(transform(inverse.transform,simplified))}
  results.append(result);print(mu,'area km2',result['properties']['areaKm2'],'georef residual',residual,flush=True)
 except Exception as e:print(mu,'UNAVAILABLE',repr(e),flush=True)
(out/'zones.json').write_text(json.dumps({'type':'FeatureCollection','features':results},separators=(',',':')))
