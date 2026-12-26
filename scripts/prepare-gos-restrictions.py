"""Build the first Region 3 restriction layers from cached authoritative source files."""
import json,hashlib,sys
from pathlib import Path
import numpy as np
from pyproj import CRS, Transformer
from shapely.geometry import shape,mapping,LineString
from shapely.ops import transform,polygonize,unary_union
from shapely.validation import make_valid
import pymupdf
from pypdf import PdfReader

root=Path(__file__).resolve().parent.parent
D=Path.home()/'Library/Caches/HuntSmart/gos-sources'
out=root/'source-data/bc-harvest/gos-zone-pilot/restrictions.json'
def polygons(g):
    if g.geom_type in ('Polygon','MultiPolygon'): return g
    return unary_union([polygons(x) for x in getattr(g,'geoms',[]) if x.geom_type in ('Polygon','MultiPolygon','GeometryCollection')])
def valid(g): return polygons(make_valid(g))
src=(root/'site/bc-wmu-geojson.js').read_text()
w=shape(next(f['geometry'] for f in json.loads(src[src.index('{'):src.rindex('}')+1])['features'] if f['properties']['wmu_id']=='3-17'))
project=Transformer.from_crs(4326,3005,always_xy=True)
inverse=Transformer.from_crs(3005,4326,always_xy=True)
w=valid(transform(project.transform,w))
mvp=D/'mvp-3-17.geojson'
f,=[f for f in json.loads(mvp.read_text())['features'] if f['properties']['MAP_NUMBER']=='7-4/23' and f['properties']['MPRA_SYSID']==71]
assert f['properties']['EFFECTIVE_DESCRIPTION']=='Closed September 1 to December 10'
g=valid(transform(project.transform,shape(f['geometry'])))
a=valid(g.intersection(w)).simplify(12,preserve_topology=True)
assert a.is_valid and a.area>1e6 and a.area<w.area
mvp_law='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/18_2024'
mvp_data='https://catalogue.data.gov.bc.ca/dataset/motor-vehicle-prohibition-regulation-areas'
syn='https://www2.gov.bc.ca/assets/gov/sports-recreation-arts-and-culture/outdoor-recreation/fishing-and-hunting/hunting/regulations/hunting-trapping-synopsis-region-3-thompson.pdf#page=4'
records=[{'type':'Feature','geometry':mapping(transform(inverse.transform,a)),'properties':{'id':'C3','wmu':'3-17','category':'access','title':'Elephant Hills','label':'ATV/e-bike hunting restriction','dates':'Sept. 1 – Dec. 10','description':'Applies to hunting and related transportation using ATVs or electric bicycles, subject to regulatory exceptions. Not a general hunting closure.','status':'government-spatial-preview','source':mvp_data,'regulation':mvp_law,'reference':'Schedule 7, section 4 · Map 7-4/23','synopsis':syn,'sourceSha256':hashlib.sha256(mvp.read_bytes()).hexdigest(),'featureId':f['id'],'areaKm2':round(a.area/1e6,2)}}]
pdf=D/'nsha_marble_canyon_park.pdf';page=PdfReader(pdf).pages[0]
vp=max(page['/VP'],key=lambda v:(float(v['/BBox'][2])-float(v['/BBox'][0]))*(float(v['/BBox'][3])-float(v['/BBox'][1])))
x0,y0,x1,y1=map(float,vp['/BBox']);m=vp['/Measure']; height=float(page.mediabox.height)
crs=CRS.from_wkt(str(m['/GCS']['/WKT']))
p=Transformer.from_crs(4326,crs,always_xy=True); back=Transformer.from_crs(crs,3005,always_xy=True)
gps=np.array(m['/GPTS'],float).reshape(-1,2); lp=np.array(m['/LPTS'],float).reshape(-1,2)
xy=np.c_[x0+lp[:,0]*(x1-x0),height-(y0+lp[:,1]*(y1-y0)),np.ones(len(lp))]
dest=np.array([p.transform(lon,lat) for lat,lon in gps])
fit=np.linalg.lstsq(xy,dest,rcond=None)[0]; residual=np.max(np.linalg.norm(xy@fit-dest,axis=1)); assert residual<5,residual
doc=pymupdf.open(pdf); pg=doc[0];ds=[d for d in pg.get_drawings() if d['color'] and len(d['color'])==3 and d['color'][0]>.8 and d['color'][1]<.35 and d['color'][2]<.35 and len(d['items'])>100]
assert len(ds)==1 and ds[0]['seqno']==21493
lines=[]
for it in ds[0]['items']:
    assert it[0]=='l',it[0]
    x,y=it[1:]; pts=np.array([[x.x,x.y,1],[y.x,y.y,1]])@fit
    if np.linalg.norm(pts[1]-pts[0])>.001: lines.append(LineString(pts))
parts=list(polygonize(unary_union(lines))); assert parts
raw=valid(transform(back.transform,unary_union(parts)))
overlap=raw.intersection(w).area/raw.area
print('C14 area km2',raw.area/1e6,'WMU overlap',overlap,'registration residual m',residual,'parts',len(parts))
assert raw.is_valid and raw.area>1e5 and overlap>.90
g=valid(raw.intersection(w)).simplify(3,preserve_topology=True)
assert g.is_valid
url='https://www2.gov.bc.ca/assets/gov/sports-recreation-arts-and-culture/outdoor-recreation/motor-vehicle-prohibitions/firearms-restrictions-closed-areas/nsha_marble_canyon_park.pdf'
records.append({'type':'Feature','geometry':mapping(transform(inverse.transform,g)),'properties':{'id':'C14','wmu':'3-17','category':'closure','title':'Marble Canyon Park','label':'No shooting or hunting','dates':'Year-round','description':'Separate statutory closure, regardless of the selected GOS season. Consult the regulation and its exceptions.','status':'georeferenced-source-preview','source':url,'regulation':'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/76_84_04','reference':'Closed Areas Regulation · Schedule 3, section 66','synopsis':syn,'sourceSha256':hashlib.sha256(pdf.read_bytes()).hexdigest(),'areaKm2':round(g.area/1e6,2),'georefResidualM':round(float(residual),3)}})
# Preserve WMU boundary isolation and prevent invalid geometry from entering the app.
for r in records:
    q=valid(transform(project.transform,shape(r['geometry'])))
    assert q.is_valid and q.area>0 and q.difference(w).area/q.area<.001
    print(r['properties']['id'],r['properties']['areaKm2'],'km2',r['properties']['status'])
out.write_text(json.dumps({'type':'FeatureCollection','features':records},separators=(',',':')))

