#!/usr/bin/env python3
"""Reviewed 2026 Alberta Special Licence geometry import. Python: pyshp, shapely>=2, pyproj."""
import argparse, hashlib, io, json, re, zipfile
from collections import defaultdict
from pathlib import Path
import shapefile
from shapely import make_valid
from shapely.geometry import shape, mapping
from shapely.ops import transform, unary_union
from pyproj import CRS, Transformer
SOURCE_SHA = 'f6f1f6ad1b0ffad53bca54548f5a2e8642fdbffbf77fbed009ea6e0c99c6efb0'
SOURCE_URL = 'https://open.alberta.ca/opendata/gda-7383f3fd-bc20-4448-8f15-d9969c291a73'
EDITION = 2026
def choices(value):
    text = str(value).strip()
    if text.upper() == 'CLOSED': return []
    text = re.sub(r'\s*-\s*Archery Only$', '', text, flags=re.I)
    text = re.sub(r'\bor\b', '', text, flags=re.I)
    parts = [p.strip() for p in text.split(',') if p.strip()]
    if not parts or any(not re.fullmatch(r'\d{3}', p) for p in parts): raise ValueError(f'Unexpected choice {value!r}')
    return list(dict.fromkeys(parts))
def polygons(g):
    if g.geom_type in ('Polygon', 'MultiPolygon'): return g
    if g.geom_type == 'GeometryCollection':
        return unary_union([polygons(p) for p in g.geoms if p.geom_type in ('Polygon','MultiPolygon','GeometryCollection')])
    raise ValueError(f'Non-polygon geometry: {g.geom_type}')
def dump(path,obj):
    path.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf-8')
def main():
    ap=argparse.ArgumentParser();ap.add_argument('source',type=Path);ap.add_argument('out',type=Path);args=ap.parse_args()
    sha=hashlib.sha256(args.source.read_bytes()).hexdigest()
    if sha!=SOURCE_SHA: raise ValueError('Source hash differs from reviewed 2026 ZIP')
    args.out.mkdir(parents=True,exist_ok=True)
    groups=defaultdict(list);record_count=0;closed=0;layers=0
    with zipfile.ZipFile(args.source) as z:
        for name in sorted(n for n in z.namelist() if n.endswith('.shp')):
            stem=name[:-4];layers+=1
            r=shapefile.Reader(shp=io.BytesIO(z.read(name)),shx=io.BytesIO(z.read(stem+'.shx')),dbf=io.BytesIO(z.read(stem+'.dbf')),encoding='utf-8')
            crs=CRS.from_wkt(z.read(stem+'.prj').decode())
            convert=Transformer.from_crs(crs,'EPSG:4326',always_xy=True).transform
            for sr in r.iterShapeRecords():
                record_count+=1;a=sr.record.as_dict();codes=choices(a['DRAW_CHOIC'])
                if not codes: closed+=1;continue
                geom=polygons(make_valid(shape(sr.shape.__geo_interface__)))
                if geom.is_empty or not geom.is_valid: raise ValueError(f'Invalid geometry {a["GlobalID"]}')
                for ch in codes: groups[(int(a['DRAW_CODE']),ch)].append((geom,a,convert))
    index={};max_bytes=0;max_error=0
    for (code,ch),rows in sorted(groups.items()):
        geom=polygons(make_valid(unary_union([r[0] for r in rows])))
        candidate=geom.simplify(15,preserve_topology=True)
        error=abs(candidate.area-geom.area)/geom.area
        if candidate.is_empty or not candidate.is_valid or error>0.001: candidate=geom;error=0
        max_error=max(max_error,error)
        projected=transform(rows[0][2],candidate)
        if projected.is_empty or not projected.is_valid: raise ValueError(f'Invalid output {code}:{ch}')
        x0,y0,x1,y1=projected.bounds
        if not (-121<x0<=x1<-109 and 48<y0<=y1<61): raise ValueError(f'Unexpected extent {code}:{ch}')
        props={'drawCode':code,'drawChoice':ch,'edition':EDITION,'licence':rows[0][1]['TYPE'],'areas':list(dict.fromkeys(str(r[1]['WMU']) for r in rows)),'descriptions':list(dict.fromkeys(str(r[1]['DESCRIPTIO']) for r in rows)),'sourceRecordCount':len(rows)}
        key=f'{code}-{ch}';filename=key+'.geojson'
        dump(args.out/filename,{'type':'FeatureCollection','features':[{'type':'Feature','properties':props,'geometry':mapping(projected)}]})
        max_bytes=max(max_bytes,(args.out/filename).stat().st_size)
        index[key]={**props,'file':filename,'bbox':list(projected.bounds)}
    assert (layers,record_count,closed,len(index))==(19,883,4,977)
    summary={'edition':EDITION,'source':SOURCE_URL,'sourceSha256':sha,'licence':'Open Government Licence - Alberta','layers':layers,'sourceRecords':record_count,'closedRecordsExcluded':closed,'drawChoices':len(index),'maxAreaChangeFraction':max_error,'maxGeometryBytes':max_bytes}
    dump(args.out/'index.json',{'metadata':summary,'choices':index});print(json.dumps(summary,indent=2))
if __name__=='__main__':main()
