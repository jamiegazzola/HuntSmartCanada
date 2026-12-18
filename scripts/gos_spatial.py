"""Local BC Albers inputs and cached provincial WFS downloads."""
import os
import json,re,pathlib,hashlib
D=pathlib.Path(os.environ.get('GOS_MAPS',str(pathlib.Path.home()/'Library/Caches/HuntSmart/gos-sources')))
D.mkdir(parents=True,exist_ok=True)
P=pathlib.Path('source-data/bc-harvest/gos-zone-pilot')
from shapely.geometry import shape,Polygon,mapping
from shapely.ops import transform,unary_union
from pyproj import Transformer
import numpy as np
proj=Transformer.from_crs(4326,3005,always_xy=True).transform
z=json.load(open('leh_zones.json'))['zones']
w={f['properties']['wmu_id']:transform(proj,shape(f['geometry'])).buffer(0) for f in json.load(open('site/map-tiles/bc-success-boundaries.json'))['bc']['index']['features'] if f['properties']['wmu_id'] in ['2-11','3-32','6-20','6-19','7-20','3-17','7-42','7-57','7-58','4-3','4-4','4-5','4-20']}
def zone(k):return transform(proj,shape(z[k]['g'])).buffer(0)
import subprocess, urllib.parse
def fetch(layer,condition,name):
 url='https://openmaps.gov.bc.ca/geo/pub/ows?'+urllib.parse.urlencode(dict(service='WFS',version='1.0.0',request='GetFeature',typeName='pub:WHSE_BASEMAPPING.'+layer,outputFormat='json',srsName='EPSG:3005',CQL_FILTER=condition))
 f=D/(name+'.geojson')
 if not f.exists():
  data=subprocess.check_output(['curl','-fsSL','--retry','2','--max-time','60',url])
  assert json.loads(data)['features']
  f.write_bytes(data)
 return json.loads(f.read_bytes())['features']
