import json,hashlib
from shapely.geometry import shape,mapping
from shapely.ops import unary_union
from shapely.validation import make_valid
def reserve(root,cache,pdf):
 raw=(cache/'gulf-reserve.json').read_bytes()
 data=json.loads(raw);fs=data['features']
 assert len(fs)==int(data['totalFeatures'])==96 and all(f['properties']['CLAB_ID']=='SGI' for f in fs)
 src=(root/'site/bc-wmu-geojson.js').read_text()
 unit=next(shape(f['geometry']) for f in json.loads(src[src.index('{'):src.rindex('}')+1])['features'] if f['properties']['wmu_id']=='1-1')
 g=unary_union([make_valid(shape(f['geometry'])) for f in fs]).intersection(make_valid(unit))
 assert g.is_valid and g.geom_type=='MultiPolygon' and g.area>0
 print('Reserve parts',len(g.geoms),g.bounds)
 url='https://openmaps.gov.bc.ca/geo/pub/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=pub:WHSE_ADMIN_BOUNDARIES.CLAB_NATIONAL_PARKS&outputFormat=json&srsName=EPSG:4326&bbox=-123.8,48.4,-123.0,49.1,EPSG:4326'
 return dict(type='Feature',geometry=mapping(g),properties=dict(wmu='1-1',id='GINPR',title='Gulf Islands National Park Reserve',category='closure',label='No hunting · park reserve',dates='Year-round',description='Park reserve parcels only. Parks Canada identifies an exception to the firearms prohibition for First Nations engaged in traditional hunting. Verify boundaries with Parks Canada.',status='government-spatial-preview',source='https://parks.canada.ca/pn-np/bc/gulf',regulation='https://parks.canada.ca/pn-np/bc/gulf/securite-safety/reglements-regulations',sourceData=url,reference='BC national park boundaries · SGI',sourceSha256=hashlib.sha256(raw).hexdigest(),synopsis=pdf))
