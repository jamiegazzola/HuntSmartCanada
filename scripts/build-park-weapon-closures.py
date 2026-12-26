"""Parks, conservancies, protected areas and recreation areas where hunting weapons may not be discharged.

Park, Conservancy and Recreation Area Regulation (B.C. Reg. 180/90) s.29(1): a person must not discharge a firearm,
bow or crossbow in a park, conservancy or recreation area except (a) during an open season in those listed in
Schedule B, for hunting, or (b) as authorized by a park officer.  So every Park Act area NOT in Schedule B is closed
to hunting with weapons year-round.  s.29(2) (400 m of park roads and highways) is not drawn.

Sources (bclaws.gov.bc.ca returned 502 on 2026-12-20; Internet Archive copies of bclaws):
  s.29  - consolidation current to April 21, 2026 (180_90_01)
  Sch B - consolidation current to November 11, 2025 (180_90_03)
Boundaries: TANTALIS TA_PARK_ECORES_PA_SVW (PP, PA, RC) and TA_CONSERVANCY_AREAS_SVW, BC WFS, 2026-12-20.
Ecological reserves are a different statute and are handled separately.
Writes park-weapon-closures.json and park-weapon-audit.json."""
import json,glob,re,unicodedata,hashlib
from pathlib import Path
import shapely
from shapely.geometry import shape,mapping
from shapely.ops import unary_union,transform
from shapely.validation import make_valid
from pyproj import Transformer
root=Path(__file__).resolve().parent.parent;base=root/'source-data/bc-harvest/gos-zone-pilot'
D=Path.home()/'Library/Caches/HuntSmart/gos-sources'
INV=Transformer.from_crs(3005,4326,always_xy=True).transform;FWD=Transformer.from_crs(4326,3005,always_xy=True).transform
src=(root/'site/bc-wmu-geojson.js').read_text()
W={f['properties']['wmu_id']:make_valid(transform(FWD,shape(f['geometry']))) for f in json.loads(src[src.index('{'):src.rindex('}')+1])['features']}
S29='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/180_90_01#section29'
SCHB='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/180_90_03'
s29=(D/'wayback/180_90_01.txt').read_text()
assert 'must not discharge a firearm, bow or crossbow in a park, conservancy or recreation area except' in s29
assert 'current to April 21, 2026' in s29 and 'current to November 11, 2025' in (D/'wayback/180_90_03.txt').read_text()
def norm(s):
  s=''.join(c for c in unicodedata.normalize('NFKD',s) if not unicodedata.combining(c)).replace('`',"'").upper()
  s=re.sub(r'\s*[\[(]A\.?\s?K\.?\s?A\.?[^\])]*[\])]?','',s)
  s=s.replace('(PARK ACT SECTION 6)','')
  return ' '.join(re.sub(r'[^A-Z0-9 ]',' ',s).split())
units=[];eco=[]
ER='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/196_2023#section6'
er=(D/'wayback/196_2023.txt').read_text()
assert '(j) hunt or trap in, catch fish in, or take fish or wildlife from, an ecological reserve' in er and 'current to January 20, 2026' in er
for x in sorted(glob.glob(str(D/'registry/TA_PARK_ECORES_PA_SVW-*.json'))):
  for f in json.loads(Path(x).read_text())['features']:
    p=f['properties']
    if p['PROTECTED_LANDS_CODE']=='OI':eco.append(dict(sid=p['ADMIN_AREA_SID'],name=p['PROTECTED_LANDS_NAME'],kind='Ecological Reserve',g=f['geometry']));continue
    units.append(dict(sid=p['ADMIN_AREA_SID'],name=p['PROTECTED_LANDS_NAME'],kind=p['PROTECTED_LANDS_DESIGNATION'].title(),g=f['geometry']))
for x in sorted(glob.glob(str(D/'registry/TA_CONSERVANCY_AREAS_SVW-*.json'))):
  for f in json.loads(Path(x).read_text())['features']:
    p=f['properties'];units.append(dict(sid=p['ADMIN_AREA_SID'],name=p['CONSERVANCY_AREA_NAME'],kind='Conservancy',g=f['geometry']))
raw=b''.join(Path(x).read_bytes() for x in sorted(glob.glob(str(D/'registry/*.json'))))
B=json.loads((D/'wayback/scheduleB.json').read_text())
# The Nisga'a Memorial Lava Bed Park entry prints over three lines.
i=B.index("Anhluut'ukwsim Laxmihl");B[i:i+3]=[' '.join(B[i:i+3])]
# Schedule B name -> registry name (registry truncates names at 50 characters and splits marine parks into sites).
ALIAS={"Anhluut'ukwsim Laxmihl Angwinga'asanskwhl Nisg̱a'a [Nisg̱a'a Memorial Lava Bed Park]":'ANHLUUT',
 'Babine Mountains Trails':'BABINE MOUNTAINS TRAILS','Dune Za Keyih Protected Area':'DUNE ZA KEYIH PROTECTED AREA','Ed Bird-Estella Park':'ED BIRD ESTELLA LAKES PARK',
 'Forward Harbour/ƛǝxwǝyǝm Conservancy':'FORWARD HARBOUR YEXEWEYEM CONSERVANCY','Gitxaała Nii Łuutiksm/Kitkatla Conservancy':'GITXAALA NII LUUTIKSM KITKATLA CONSERVANCY',
 'Height of the Rockies':'HEIGHT OF THE ROCKIES PARK','Indian Arm Park':'SAY NUTH KHAW YUM PARK',"Jáji7em and Kw'ulh Marine Park [a.k.a. Sandy Island Marine Park]":'JAJI7EM AND KW ULH MARINE PARK',
 'Khutzeymateen Park':'KHUTZEYMATEEN PARK','Little Andrews Bay Park':'LITTLE ANDREWS BAY MARINE PARK','Monckton Nii Łuutiksm Conservancy':'MONCKTON NII LUUTIKSM CONSERVANCY',
 'Mquqwin/Brooks Peninsula Park':'MUQQIWN BROOKS PENINSULA PARK','Nakina — Inklin Rivers (Kuthai Area)/Yáwu Yaa Conservancy':'NAKINA INKLIN RIVERS KUTHAI AREA YAWU YAA CONSER',
 'Nakina — Inklin Rivers/Yáwu Yaa Conservancy':'NAKINA INKLIN RIVERS YAWU YAA CONSERVANCY','Nilkitwa Lake Park':'NILKITKWA LAKE PARK','Nooseneck Conservancy':'NOOSESECK CONSERVANCY','Nunsti Park':'NUNTSI PARK',
 'Prophet River Hotsprings Park':'PROPHET RIVER HOT SPRINGS PARK','Purcell Wilderness Conservancy Corridor Protected Area':'PURCELL WILDERNESS CONSERVANCY PARK CORRIDOR PROTE',
 'Qudǝs/Gillard — Jimmy Judd Island Conservancy':'QUDES GILLARD JIMMY JUDD ISLAND CONSERVANCY','Smith River-Fort Halkett Park':'SMITH RIVER FALLS FORT HALKETT PARK',
 'Three Sisters Lake Park':'THREE SISTERS LAKES PARK',"Thunderbird's Nest (T'iitsk'in Paawats) Protected Area":'THUNDERBIRD S NEST T IITSK IN PAAWATS PROTECTED',
 'Toad River Hotsprings Park':'TOAD RIVER HOT SPRINGS PARK','Ugwiwey/Cape Caution — Blunden Bay Conservancy':'UGWIWA CAPE CAUTION BLUNDEN BAY CONSERVANCY',
 'Ugwiwey/Cape Caution Conservancy':'UGWIWA CAPE CAUTION CONSERVANCY','Upper Seymour Park':'UPPER SEYMOUR RIVER PARK','Ẁaẁley/Seymour Estuary Conservancy':'WAWA SEYMOUR ESTUARY CONSERVANCY',
 "Tā Ch'Ilā Park (a.k.a. Boya Lake Park)":'TA CH ILA PARK'}
SITES={'Takla Lake Marine Park — Takla West Site and White Bluff Site':['TAKLA WEST','WHITE BLUFF']}
byn={}
for u in units:
  n=norm(u['name']);u['n']=n;byn.setdefault(n,[]).append(u)
def find(b):
  if b in ALIAS:
    k=ALIAS[b];return [u for u in units if u['n']==k or u['n'].startswith(k+' ') or (k=='ANHLUUT' and u['n'].startswith('ANHLUUT'))] or [u for u in units if u['n'].startswith(k)]
  base=norm(re.sub(r'\s*\([^)]*addition[s]?\)','',b))
  if b in SITES:
    base=norm(b.split(' — ')[0]);return [u for u in units if u['n'].startswith(base) and any(s in u['n'] for s in SITES[b])]
  hit=byn.get(base,[])
  if not hit:hit=[u for u in units if u['n'].startswith(base+' ') and (' SITE' in u['n'] or u['n'].endswith(' SIT'))]  # marine park sites (registry truncates names at 50 chars: '... SOUTH SIT')
  if not hit:hit=[u for u in units if any(norm(part)==base for part in re.split(r'\s*/\s*',u['name']))]
  if not hit:hit=[u for u in units if len(u['n'])>=45 and base.startswith(u['n'])]  # truncated registry name
  return hit
allowed={};partial={};unmatched=[]
for b in B:
  h=find(b)
  if not h and b in SITES:h=[u for u in units if u['n']==norm(b.split(' — ')[0])];b=b+' (sites not delineated in the registry)'
  if not h:unmatched.append(b);continue
  for u in h:(partial if re.search(r'addition|sites not delineated',b) else allowed)[u['sid']]=b
assert not unmatched,unmatched
def prec(g):
  try:return shapely.set_precision(g,1e-6)
  except shapely.errors.GEOSException:return make_valid(shapely.set_precision(make_valid(g),1e-6,mode='pointwise'))
# ---- Verification (2026-12-24): a park is drawn as closed only when every official source agrees. ----
# 1. Current Schedule B (live bclaws, current to Dec 22, 2026) must equal the archived list used above.
import html as _html
CUR=D/'bclaws-2026-12-24'
def _sched(h):
  body=h[h.find('Use of Hunting Weapons'):]
  return [_html.unescape(re.sub('<[^>]+>','',m)).strip() for m in re.findall(r'<p[^>]*>(.*?)</p>',body,re.S)]
_cur=[x for x in _sched((CUR/'180_90_03.html').read_text(encoding='utf-8')) if x and len(x)<200]
_old=[x for x in _sched((D/'wayback/180_90_03.html').read_text(encoding='utf-8')) if x and len(x)<200]
assert 'current to December 22, 2026' in (CUR/'180_90_03.html').read_text(encoding='utf-8')
assert set(_cur)==set(_old),('Schedule B changed since the archived copy',set(_cur)^set(_old))
_s29=_html.unescape(re.sub('<[^>]+>',' ',(CUR/'180_90_01.html').read_text(encoding='utf-8')))
assert 'must not discharge a firearm, bow or crossbow in a park, conservancy or recreation area except' in ' '.join(_s29.split())
# 2. BC Parks' own record for the park (bcparks.ca page data, fetched 2026-12-24), joined on ORCS number.
ORCS={}
for x in sorted(glob.glob(str(D/'registry/TA_*.json'))):
  for f in json.loads(Path(x).read_text())['features']:
    q=f['properties'];ORCS[q['ADMIN_AREA_SID']]=int(q['ORCS_PRIMARY']) if q.get('ORCS_PRIMARY') else None
BCP={}
for x in glob.glob(str(D/'bcparks/*.json')):
  if x.endswith('_fetch-status.json'):continue
  r=json.loads(Path(x).read_text());BCP[r['orcs']]=r
OPEN_RE=re.compile(r'open (?:to|for) hunting|hunting is (?:permitted|allowed)|hunting (?:is )?only (?:permitted|allowed)|discharge and carrying of firearms is permitted|permitted for hunting|portions? of this park (?:are|may) open',re.I)
SHUT_RE=re.compile(r'closed to hunting|no hunting|hunting is (?:not|prohibited)',re.I)
def bcparks(u):
  r=BCP.get(ORCS.get(u['sid']))
  if not r:return dict(state='no-page')
  url=f"https://bcparks.ca/{r['slug']}/"
  hs=[a for a in r.get('parkActivities') or [] if (a.get('activityType') or {}).get('activityCode')=='hunting']
  texts=[]
  for a in hs:
    t=_html.unescape(re.sub('<[^>]+>','',(a.get('description') or {}).get('data') or '')).strip()
    if a.get('isActive') and not t:t=_html.unescape(re.sub('<[^>]+>','',((a.get('activityType') or {}).get('defaultDescription') or {}).get('data') or '')).strip()
    texts.append((bool(a.get('isActive')),t))
  shown=[t for act,t in texts if act];hidden=[t for act,t in texts if not act]
  if any(SHUT_RE.search(t) and not OPEN_RE.search(t.split('.')[0]) for t in shown+hidden):return dict(state='says-closed',url=url,text=(shown+hidden)[0][:300])
  if shown:return dict(state='says-open',url=url,text=shown[0][:300])
  if any(OPEN_RE.search(t) for t in hidden):return dict(state='hidden-says-open',url=url,text=hidden[0][:300])
  return dict(state='silent',url=url)
# 3. 2026-2028 regional synopses (text extracted from the cached official PDFs): park name mentioned with "open".
SYN={}
for x in sorted(glob.glob(str(D/'synopsis-text/region-*.txt'))):SYN[Path(x).stem]=' '.join(Path(x).read_text().split())
def synopsis(u):
  nm=(u['name'].title() if u['name'].isupper() else u['name']).replace(' Park','').strip()
  hits=[]
  for reg,t in SYN.items():
    for m in re.finditer(re.escape(nm),t,re.I):
      ctx=t[max(0,m.start()-120):m.end()+160];hits.append(dict(region=reg,text=ctx,open=bool(re.search(r'open(?:ed)? to hunting|hunting (?:is )?(?:permitted|allowed)',ctx,re.I))))
  return hits
SCHB_LABEL='Schedule B, B.C. Reg. 180/90 (consolidation current to Dec 22, 2026): not listed'
S29_LABEL='Park, Conservancy and Recreation Area Regulation s.29(1): no discharge of firearms, bows or crossbows except in Schedule B areas or as authorized by a park officer'
feats=[];audit=[]
MANNING=next(u['sid'] for u in units if u['n']=='E C MANNING PARK')
def SOURCES(isER,bp):
  out=[dict(label='Ecological Reserve Regulation, B.C. Reg. 196/2023 s.6(2)(j)',url=ER)] if isER else [dict(label=S29_LABEL,url=S29),dict(label=SCHB_LABEL,url=SCHB)]
  if bp.get('url'):out.append(dict(label='BC Parks: '+{'silent':'no hunting listed for this park','says-closed':'says closed to hunting','open-only-in-another-part':'hunting allowed only in another part of the park'}.get(bp['state'],bp['state']),url=bp['url']))
  return out
for u in units+eco:
  isER=u['kind']=='Ecological Reserve'
  st='ecological-reserve' if isER else 'schedule-b' if u['sid'] in allowed else 'partial' if u['sid'] in partial else 'closed'
  rec=dict(sid=u['sid'],name=u['name'],kind=u['kind'],status=st,scheduleB=allowed.get(u['sid']) or partial.get(u['sid']))
  g=make_valid(shape(u['g']))
  note=''
  if st=='partial':
    if u['sid']!=MANNING:
      rec['unitsAll']=[w for w,wg in W.items() if wg.intersects(g) and wg.intersection(g).area>0.01*g.area];audit.append(rec);continue
    # Schedule B allows hunting only in the Snass Creek addition. The registry does not delineate the addition; Hunting
    # Regulation s.19(1) limits the Manning seasonal closure to "that portion in M.U. 2-17 only", which places hunting there.
    g=make_valid(g.difference(W['2-17']));note=' Schedule B allows hunting only in the Snass Creek addition; the registry has no separate boundary for it, so the M.U. 2-17 portion (where Hunting Regulation s.19(1) places Manning hunting) is left out. Boundary of the closed part is therefore inferred.'
    rec['inferred']='Snass Creek addition taken as the M.U. 2-17 portion'
  rec['units']=[]
  if st=='schedule-b':audit.append(rec);continue
  bp=bcparks(u);syn=synopsis(u);rec['bcparks']=bp;rec['synopsis']=[h for h in syn][:3]
  if st=='partial' and bp['state']=='says-open' and re.search(r'\bonly\b|parts? of|portions? of',bp.get('text',''),re.I):bp['state']='open-only-in-another-part'  # agrees with a partial closure
  # Partial parks (only Manning is drawn) are open in part by design; BC Parks' 'only in ...' wording agrees.
  if st!='partial' and (bp['state'] in('says-open','hidden-says-open') or any(h['open'] for h in syn)):
    # Official sources disagree: the law does not list this area, but BC Parks or the synopsis says hunting is allowed
    # (possibly a park-officer authorization, s.29(1)(b)). Not drawn as closed; listed for confirmation.
    rec['status']='conflict';rec['unitsAll']=[w for w,wg in W.items() if wg.intersects(g) and wg.intersection(g).area>0.01*g.area];audit.append(rec);continue
  rec['verified']='2026-12-24'
  for w,wg in W.items():
    if not wg.intersects(g):continue
    q=make_valid(g.intersection(wg));q=unary_union([x for x in getattr(q,'geoms',[q]) if x.geom_type in('Polygon','MultiPolygon')]) if not q.is_empty else q
    if q.is_empty or q.area<500:continue
    a=q.area
    q=make_valid(make_valid(q.simplify(12,preserve_topology=True)).intersection(wg))
    q=unary_union([x for x in getattr(q,'geoms',[q]) if x.geom_type in('Polygon','MultiPolygon')])
    if q.is_empty:continue
    rec['units'].append(dict(wmu=w,areaKm2=round(a/1e6,3)))
    title=u['name'].title() if u['name'].isupper() else u['name']
    feats.append(dict(type='Feature',geometry=mapping(prec(transform(INV,q))),properties=dict(id='PKW '+str(u['sid']),wmu=w,category='closure',title=title,
      label='No hunting · '+u['kind'].lower()+(' · boundary inferred' if note else ''),dates='Year-round',
      description=('No hunting or trapping in an ecological reserve without a permit (Ecological Reserve Regulation, B.C. Reg. 196/2023, s.6(2)(j); consolidation current to Jan 20, 2026, archived copy).' if isER else f'Firearms, bows and crossbows may not be discharged in this {u["kind"].lower()} (Park, Conservancy and Recreation Area Regulation s.29(1)); it is not listed in Schedule B, so there is no hunting with weapons here unless a park officer authorizes it.'+note+' Checked 2026-12-24 against Schedule B (current to Dec 22, 2026), the park\'s BC Parks page and the 2026-2028 synopsis.'),
      status='government-spatial-preview',source=ER if isER else SCHB,regulation=ER if isER else S29,reference=(f'B.C. Reg. 196/2023 s.6(2)(j) · TANTALIS {u["sid"]}' if isER else f'B.C. Reg. 180/90 s.29(1), not in Schedule B · TANTALIS {u["sid"]}'),
      featureId=f'pkw:{u["sid"]}',sourceSha256=hashlib.sha256(raw).hexdigest(),areaKm2=round(a/1e6,3),
      sources=SOURCES(isER,bp),verification=dict(checked='2026-12-24',scheduleB=None if isER else 'not listed (current to Dec 22, 2026)',bcparks=bp['state'],synopsis='no statement that it is open'))))
  audit.append(rec)
(base/'park-weapon-closures.json').write_text(json.dumps(feats,separators=(',',':'),ensure_ascii=False))
(base/'park-weapon-audit.json').write_text(json.dumps(dict(scheduleB=len(B),units=audit),indent=1,ensure_ascii=False))
from collections import Counter
print('Schedule B entries',len(B),'registry units',len(units),'ecological reserves',len(eco),Counter(a['status'] for a in audit),'features',len(feats))
print('partial',[a['name'] for a in audit if a['status']=='partial'])
