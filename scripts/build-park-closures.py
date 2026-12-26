"""Seasonal park hunting closures, Hunting Regulation s.19(1)-(4) and (6).

Boundaries are the official TANTALIS park / conservancy polygons, clipped to the
M.U.s cited in each clause. s.19(5) is a permission (hunting only during open
seasons), not a closure, so it is not drawn here.
Writes source-data/bc-harvest/gos-zone-pilot/park-closures.json and
park-closure-audit.json. Preview only; not a legal boundary determination."""
import json,re,sys,hashlib,unicodedata
from pathlib import Path
from shapely.geometry import shape,mapping
from shapely.ops import transform,unary_union
from shapely.validation import make_valid
from pyproj import Transformer
root=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(root/'scripts'))
import gos_regulation_structure as reg
base=root/'source-data/bc-harvest/gos-zone-pilot'
cache=reg.CACHE
parks_raw=(cache/'s19-park-polygons.json').read_bytes();cons_raw=(cache/'s19-conservancy-polygons.json').read_bytes()
registry=json.loads((cache/'park-ids.json').read_text())['features']
geoms={}
for raw,layer,name in [(parks_raw,'park','PROTECTED_LANDS_NAME'),(cons_raw,'cons','CONSERVANCY_AREA_NAME')]:
  for f in json.loads(raw)['features']:
    geoms[(layer,f['properties']['ADMIN_AREA_SID'])]=(make_valid(shape(f['geometry'])),f['properties'][name])
src=(root/'site/bc-wmu-geojson.js').read_text()
units={f['properties']['wmu_id']:make_valid(shape(f['geometry'])) for f in json.loads(src[src.index('{'):src.rindex('}')+1])['features']}
assert len(units)==225
P=Transformer.from_crs(4326,3005,always_xy=True).transform;INV=Transformer.from_crs(3005,4326,always_xy=True).transform
import shapely
def simplified(q,w):
  # Same 12 m tolerance as the MVPR previews; re-clip so the shape never leaves the WMU.
  a=make_valid(make_valid(transform(P,q).simplify(12,preserve_topology=True)).intersection(transform(P,w)))
  a=unary_union([x for x in getattr(a,'geoms',[a]) if x.geom_type in('Polygon','MultiPolygon')])
  return shapely.set_precision(transform(INV,a),1e-6)
def km2(g):return transform(P,g).area/1e6
def norm(s):
  s=''.join(c for c in unicodedata.normalize('NFKD',s) if not unicodedata.combining(c)).replace('`',"'").upper()
  return ' '.join(re.sub(r'[^A-Z0-9 ]',' ',s).split())
byname={}
for f in registry:byname.setdefault(norm(f['properties']['PROTECTED_LANDS_NAME']),[]).append(f['properties']['ADMIN_AREA_SID'])
# Names in the regulation that differ from the registry. Each was checked by name and cited M.U.
ALIAS={'Chilliwack Lake Park':('park',['Sx̱ótsaqel / CHILLIWACK LAKE PARK'],'Registry name: Sx̱ótsaqel / Chilliwack Lake Park'),
 'Indian Arm Park':('park',['SAY NUTH KHAW YUM PARK [A.K.A. INDIAN ARM PARK]'],'Registry name: Say Nuth Khaw Yum Park [a.k.a. Indian Arm Park]'),
 'Upper Lillooet River Park':('park',['UPPER LILLOOET PARK'],'Regulation: Upper Lillooet River Park; registry: Upper Lillooet Park'),
 'Eneas Lake Park':('park',['ENEAS LAKES PARK'],'Regulation: Eneas Lake Park; registry: Eneas Lakes Park'),
 "Tā Ch'Ilā Park":('park',["TA CH'ILA PARK [A.K.A. BOYA LAKE PARK]"],''),
 'Nunsti Park':('park',['NUNTSI PARK'],'Regulation spells Nunsti; registry spells Nuntsi'),
 'Calvert Island Conservancy':('cons',[5164],''),'Fiordland Conservancy':('cons',[5166],''),'Koeye Conservancy':('cons',[5173],''),
 'T́sa-latĺ/Smokehouse Conservancy':('cons',[5184],'Registry name: Tsa-Latĺ / Smokehouse Conservancy')}
DATES={'(1)':'Jun 16 – Sep 9','(2)':'Apr 16 – Sep 19','(3)':'Jul 1 – Aug 31','(4)':'Jul 1 – Aug 31'}
synopsis={r['region']:r['url'] for r in json.loads((base/'census.json').read_text())['rows'] if r['group']=='Regional PDFs'}
def region(u):
  r,n=map(int,u.split('-'))
  return ('7A' if 1<=n<=18 or 23<=n<=30 or 37<=n<=41 else '7B') if r==7 else str(r)
rows=reg.parse();features=[];audit=[]
law='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/190_84_00_multi#section19'
catalogue={'park':'https://catalogue.data.gov.bc.ca/dataset/bc-parks-ecological-reserves-and-protected-areas','cons':'https://catalogue.data.gov.bc.ca/dataset/conservancy-areas'}
for x in rows:
  if x['schedule']!='Reg' or x['section']!='19' or x['kind']!='para' or 'Repealed' in x['text']:continue
  sub=x['path'].get('1','(1)')
  if sub not in DATES and sub!='(6)':continue
  t=x['text'].rstrip('.,; and')
  m=re.match(r'(?:\([a-f]\) between (.+?) in )?(.+?)(?:\s*\[a\.k\.a\. (.+?)\])?\s*(?:\(M\.U\.s? .*\)|,? — that portion.*|, that portion.*)?$',t)
  name=m[2].strip();dates=DATES.get(sub) or m[1].replace(' and ',' – ')
  if name in ALIAS:
    layer,keys,note=ALIAS[name]
    sids=keys if layer=='cons' else [s for k in keys for s in byname[norm(k)]]
  elif name=='Shuswap Lake Marine Park':
    layer,note='park','Multi-site marine park: every registry site named Shuswap Lake Marine Park is included'
    sids=[s for k,v in byname.items() if k.startswith(norm('SHUSWAP LAKE MARINE PARK')) for s in v]
  else:
    layer,note,sids='park','',byname.get(norm(name),[])
  row=dict(lawKey=x['id'],subsection=sub,name=name,dates=dates,units=x['mus'],registry=sids,layer=layer,nameNote=note,mapped=[],issues=[])
  audit.append(row)
  if len(sids)!=1 and name!='Shuswap Lake Marine Park':row['issues'].append('Registry match count %d'%len(sids));continue
  g=make_valid(unary_union([geoms[(layer,s)][0] for s in sids]));total=km2(g)
  inside=0
  def piece(u):
    q=make_valid(g.intersection(units[u]))
    q=unary_union([p for p in getattr(q,'geoms',[q]) if p.geom_type in('Polygon','MultiPolygon')]) if not q.is_empty else q
    return q,(km2(q) if not q.is_empty else 0)
  portion='portion' in x['text']
  # Decision 2026-12-20: map a whole park where its official polygon actually lies; record citation mismatches.
  # Portion-only clauses stay limited to the cited M.U.s. Pieces under 1% of the park are boundary slivers.
  actual=[u for u in units if units[u].intersects(g) and piece(u)[1]>=0.01*total] if not portion else list(x['mus'])
  row['actualUnits']=actual
  missing=[u for u in x['mus'] if u not in actual];extra=[u for u in actual if u not in x['mus']]
  if missing or extra:
    row['citationMismatch']=('Regulation cites M.U. '+', '.join(x['mus'])+'; official park boundary lies in '+', '.join(actual))
  for u in actual:
    q,a=piece(u)
    if a<0.01:row['issues'].append(f'Park does not intersect cited M.U. {u}');continue
    inside+=a;row['mapped'].append(dict(wmu=u,areaKm2=round(a,3)))
    desc=f'No open season (no hunting) in this {"conservancy" if layer=="cons" else "park"} from {dates}, each year. Hunting Regulation s.19{sub}. Outside these dates, other park, season and weapon rules still apply.'
    if note:desc+=' '+note+'.'
    if row.get('citationMismatch'):desc+=' Citation mismatch: '+row['citationMismatch']+'. Mapped where the park actually is.'
    if 'portion' in x['text']:desc+=f' Applies only to the portion in M.U. {u}.'
    features.append(dict(type='Feature',geometry=mapping(simplified(q,units[u])),properties=dict(id='S19 '+name,wmu=u,category='closure',title=name,label='Seasonal no hunting · park',dates=dates,description=desc,status='government-spatial-preview',source=law,regulation=law,reference=f'Hunting Regulation s.19{sub} · TANTALIS {",".join(map(str,sids))}',synopsis=synopsis[region(u)],synopsisId='',lawKey=x['id'],sourceData=catalogue[layer],sourceSha256=hashlib.sha256(parks_raw if layer=='park' else cons_raw).hexdigest(),featureId=f'{layer}:{",".join(map(str,sids))}',areaKm2=round(a,3))))
issues={r['lawKey']:r['issues'] for r in audit if r['issues']}
for f in features:
  mm=next((r.get('citationMismatch') for r in audit if r['lawKey']==f['properties']['lawKey'] and r.get('citationMismatch')),None)
  if mm:f['properties']['reviewNote']='Citation mismatch: '+mm+'. Mapped where the official park boundary lies.'
  if f['properties']['lawKey'] in issues:f['properties']['reviewNote']='Sources disagree: '+'; '.join(issues[f['properties']['lawKey']])+'. Drawn only inside the M.U.s the regulation cites.'
(base/'park-closures.json').write_text(json.dumps(features,separators=(',',':'),ensure_ascii=False))
(base/'park-closure-audit.json').write_text(json.dumps(audit,indent=1,ensure_ascii=False))
print('park clauses',len(audit),'features',len(features),'clauses with issues',sum(1 for r in audit if r['issues']))
for r in audit:
  if r['issues']:print(' ',r['name'],r['units'],r['issues'])
