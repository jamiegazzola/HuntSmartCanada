"""Province-wide BC geographic restriction ledger (local research build; not legal advice).

Every restriction source is broken into (restriction, WMU) assignments with one status:
  verified-mapped      text confirmed in a current official source, WMU confirmed, shape drawn
  verified-not-mapped  text and WMU confirmed, no official boundary drawn
  conflicting          official sources disagree (WMU, map edition, name or boundary)
  unresolved           cannot be confirmed from the sources checked
Sources (cached, hash-checked against live copies on 2026-12-20):
  Hunting Regulation B.C. Reg. 190/84 (consolidated to Dec 1, 2026), MVP Regulation B.C. Reg. 18/2024
  (consolidated to Dec 15, 2026), the nine 2026-2028 regional synopses, BC WFS layers
  (WMUs, MVPR areas/routes, TANTALIS parks/conservancies, CLAB national parks, BC Geographical Names,
  Freshwater Atlas named watersheds). The Closed Areas Regulation (B.C. Reg. 76/84) is not cached;
  no-shooting areas are therefore confirmed against the synopsis only (flagged per entry).
Writes source-data/bc-harvest/gos-zone-pilot/restriction-ledger.json, unassigned-resolutions.json and
docs/bc-restriction-reconciliation.md."""
import json,re,sys,hashlib,html,urllib.parse
from pathlib import Path
from collections import Counter,defaultdict
import pymupdf
root=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(root/'scripts'))
import gos_regulation_structure as reg
base=root/'source-data/bc-harvest/gos-zone-pilot';cache=reg.CACHE
VM,VN,CF,UR='verified-mapped','verified-not-mapped','conflicting','unresolved'
STATUSES=[VM,VN,CF,UR]
CATS=['No hunting','No shooting','Species-specific','Weapon restriction','Vehicle closure · year-round','Vehicle closure · seasonal','Access route','Protected area']
REGIONS=['1','2','3','4','5','6','7A','7B','8']
HUNT_LAW='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/190_84_00_multi'
MVP_LAW='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/18_2024'
def region(u):
  r,n=map(int,u.split('-'))
  return ('7A' if 1<=n<=18 or 23<=n<=30 or 37<=n<=41 else '7B') if r==7 else str(r)
def units_named(t):
  t=re.sub(r'(?<=\d)\s*[–‑−]\s*(?=\d)','-',t or '');out=[]
  for m in re.finditer(r'\b([1-8])-(\d{1,2})(?:\s*(?:to|through)\s*\1-(\d{1,2}))?\b',t):
    out+=[f'{m[1]}-{n}' for n in range(int(m[2]),int(m[3] or m[2])+1)]
  return list(dict.fromkeys(out))
src=(root/'site/bc-wmu-geojson.js').read_text()
UNITS=sorted((f['properties']['wmu_id'] for f in json.loads(src[src.index('{'):src.rindex('}')+1])['features']),key=lambda u:tuple(map(int,u.split('-'))))
assert len(UNITS)==225;US=set(UNITS)
census=json.loads((base/'census.json').read_text())
PDF={r['region']:r['url'] for r in census['rows'] if r['group']=='Regional PDFs'}
pages={}
for r in REGIONS:
  raw=(cache/f'current-{r}.pdf').read_bytes()
  assert hashlib.sha256(raw).hexdigest()==census['sources'][r],'Synopsis changed: '+r
  pages[r]=[' '.join(p.get_text().split()) for p in pymupdf.open(stream=raw,filetype='pdf')]
def squash(s):return re.sub(r'[^a-z0-9]','',s.lower())
SQ={r:[squash(p) for p in pp] for r,pp in pages.items()}
def in_synopsis(r,text):
  k=squash(text)[:60]
  return next((i+1 for i,p in enumerate(SQ[r]) if k and k in p),None)
rows=reg.parse();BY={x['id']:x for x in rows}
ledger=[]
def add(**e):
  e.setdefault('notes',[]);e.setdefault('mapped',[]);e['region']=region(e['wmu']);ledger.append(e)

# ---------- Map layers already built ----------
areas=json.loads((base/'restrictions-province.json').read_text())['features']
routes=json.loads((base/'routes.json').read_text())['features']
parks=json.loads((base/'park-closures.json').read_text())
national=json.loads((base/'national-context.json').read_text())
species=json.loads((base/'species-closures.json').read_text()) if (base/'species-closures.json').exists() else []
geopdf=json.loads((base/'closed-area-geopdfs.json').read_text());geopdf_audit=json.loads((base/'closed-area-geopdf-audit.json').read_text())
pkw=json.loads((base/'park-weapon-closures.json').read_text());pkw_audit=json.loads((base/'park-weapon-audit.json').read_text())
carb=json.loads((base/'closed-areas-rebuilt.json').read_text());car_audit=json.loads((base/'closed-areas-rebuilt-audit.json').read_text())
CARX={(r['schedule'],r['section']):r for r in json.loads((base/'closed-areas-regulation.json').read_text())}
CAR_CURRENT=next(iter({r['current'] for r in CARX.values()}))
synref=json.loads((base/'synopsis-georef.json').read_text());synref_audit=json.loads((base/'synopsis-georef-audit.json').read_text())
# An official geoPDF supersedes a synopsis-map estimate of the same area.
_gk={f['properties']['synopsisId'] for f in geopdf if f['properties']['synopsisId']}
synref=[f for f in synref if f['properties']['synopsisId'] not in _gk]
GEOPDF_UNITS=defaultdict(set)
for f in geopdf:GEOPDF_UNITS[f['properties']['synopsisId']].add(f['properties']['wmu'])
VALIDATION='Validation: for Map F38 the synopsis estimate differed from the official geoPDF by up to 3.1 km (IoU 0.63) against a 1.2 km checkpoint error, so true boundary error can be several times the checkpoint figure'
coverage=json.loads((base/'restriction-coverage.json').read_text())
feat_by=defaultdict(list)
for f in areas+routes+parks+national+species+geopdf+synref+pkw+carb:
  p=f['properties']
  for k in filter(None,[p.get('featureId'),p.get('synopsisId'),p.get('lawKey'),p.get('id')]):feat_by[(k,p['wmu'])].append(p['id'])

# ---------- WMU 2-1 re-check (2026-12-20) ----------
# No Region 2 synopsis map label, MVPR record or Hunting Regulation clause cites or falls in 2-1. 98.9% of 2-1 is
# E.C. Manning Park (TANTALIS 645); s.19(1) closes Manning Jun 16 - Sep 9 for "that portion in M.U. 2-17 only".
EXTRA_21=dict(key='WMU-2-1-MANNING',source='Hunting Regulation s.19(1) + TANTALIS + Region 2 synopsis maps',title='E.C. Manning Park (98.9% of M.U. 2-1)',category='Protected area',categories=['Protected area'],
  detail='s.19(1) seasonal closure is limited to the 2-17 portion; no stated restriction for the 2-1 portion',wmu='2-1',status='unresolved',mapped=[],
  evidence=['https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/190_84#section19','TANTALIS TA_PARK_ECORES_PA_SVW 645',],
  notes=['Spatial re-check: none of the Region 2 synopsis map labels (B1–B33) match a named place inside 2-1','Park Act / Park, Conservancy and Recreation Area Regulation rules for the 2-1 portion not checked (bclaws unavailable 2026-12-20)'])
# ---------- 1. MVPR areas (vehicle closures, permitted-use areas, road-only closures) ----------
A=json.loads((cache/'mvp-province.geojson').read_bytes());R=json.loads((cache/'mvp-routes-province.geojson').read_bytes())
review=defaultdict(list)
for x in coverage['review']:
  for u in x['units']:review[(x['kind'],x['id'],u)].append(x['reason'])
REASON={'GIS WMU list differs from written regulation; excluded unmatched units':CF,'No concordant WMU in source and legal text':CF,
 'Map index and written section cite different editions; preview only':CF,'Negligible or no intersection; check source and boundary':CF,
 'No polygon intersects listed WMU':CF,'Unmatched regulation map or section':UR,'Written regulation does not independently confirm GIS WMU; review route':CF,
 'Road-only source has no matching imported line; verify official map':VN,'Permitted-use polygon, not a closure; separate mapping review required':VN}
route_keys={(f['properties']['wmu'],f['properties']['reference'].split('Map ')[-1]) for f in routes}
# Current MVP Regulation text by schedule and section (consolidation in mvp-law-current.html).
_law=' '.join(html.unescape(re.sub(r'<[^>]+>',' ',(cache/'mvp-law-current.html').read_text())).split())
LAWCURRENT=re.findall(r'current to ([A-Z][a-z]+ \d+, \d{4})',_law)[0]
_heads={}
for m in re.finditer(r'Schedule (\d+) (?=\[|Areas)',_law):_heads[m.group(1)]=m.start()
_order=sorted(_heads.items(),key=lambda x:x[1])
def law_section(sch,sec):
  i=_heads.get(str(sch))
  if i is None:return None
  nxt=[q for k,q in _order if q>i];S=_law[i:nxt[0] if nxt else None]
  m=re.search(r'(?<![\d/.-])%s (The closure|\(1\) The closure|Repealed)'%sec,S)
  if not m:return None
  n=re.search(r'(?<![\d/.-])%d (The closure|\(1\) The closure|Repealed)'%(int(sec)+1),S[m.end():])
  seg=S[m.start():m.end()+n.start() if n else m.end()+900]
  if n and not seg.split(' ',1)[1].startswith('Repealed'):
    k=seg.rfind('. ');seg=seg[:k+1] if k>0 else seg   # drop the next section's heading
  return seg
def law_clause(text,desc):
  """Pick the subsection whose period matches the GIS record's effective description."""
  parts=re.split(r'\(\d\) (?=The closure)',text)
  if len(parts)<=2:return text
  parts=parts[1:]
  if desc.startswith('Closed Year Round'):return next((x for x in parts if 'year-round' in x),text)
  m=re.search(r'([A-Z][a-z]+ \d+) to ([A-Z][a-z]+ \d+)',desc)
  if m:
    f1=lambda x:re.sub(r'^(\w{3})\w*',r'\1',x)
    a,b=f1(m.group(1)),f1(m.group(2))
    for x in parts:
      for c,d in re.findall(r'([A-Z][a-z]+ \d+) to ([A-Z][a-z]+ \d+)',x):
        if f1(c)==a and f1(d)==b:return x
  return text
REPEALED=[]
for f in A['features']:
  p=f['properties'];i=p['MPRA_SYSID'];d=p['EFFECTIVE_DESCRIPTION'];mn=p['MAP_NUMBER']
  cat='Access route' if d=='Road Closure' or d.startswith('Open ') else 'Vehicle closure · year-round' if d.startswith('Closed Year Round') else 'Vehicle closure · seasonal'
  mapped_units={q['properties']['wmu'] for q in areas if q['properties'].get('featureId')==f['id']}
  us=sorted(mapped_units|{u for (k,j,u) in review if k=='area' and j==i}|(set(units_named(p['MU_NUMBER']))&US),key=UNITS.index)
  unmatched=any('Unmatched regulation map or section' in review.get(('area',i,u),[]) for u in us)
  lawtext=law_section(p['SCHEDULE'],p['SECTION']) if unmatched else None
  if unmatched and lawtext and lawtext.split(' ',1)[1].startswith('Repealed'):
    REPEALED.append(dict(key=f'MVPR-A{i}',title=p['REGULATION_GEOGRAPHIC_NAME'],units=us,map=mn,
      citation=f"MVP Reg. Schedule {p['SCHEDULE']} s.{p['SECTION']}: "+lawtext[:160],current=LAWCURRENT,source='WAA_MVPR_AREAS_SP '+f['id']))
    continue
  for u in us:
    reasons=review.get(('area',i,u),[]);ids=feat_by.get((f['id'],u),[])
    if lawtext and 'Unmatched regulation map or section' in reasons:
      cl=law_clause(lawtext,d);lm=re.findall(r'Map No\. ([\w-]+/\d+)',cl)
      lawmus=set(units_named(re.sub(r'Map No\. [\w-]+/\d+','',cl)))&US
      if u in lawmus:
        reasons=[x for x in reasons if x!='Unmatched regulation map or section']+[
          f"FLAGGED: current MVP Regulation (to {LAWCURRENT}) confirms the closure in {u} but cites Map No. {', '.join(sorted(set(lm)))}; the GIS polygon is Map {mn}, a different edition, so it is not drawn as the legal boundary"]
        add(key=f'MVPR-A{i}',source='MVP Regulation + MVPR areas (BC WFS)',title=p['REGULATION_GEOGRAPHIC_NAME'],category=cat,
            detail=f"{p['PROHIBITION_TYPE']} · {d}",wmu=u,status=VN,mapped=[],
            evidence=[f"MVP Reg. Schedule {p['SCHEDULE']} s.{p['SECTION']} (current to {LAWCURRENT})",f'GIS map {mn}','WAA_MVPR_AREAS_SP '+f['id']],notes=reasons)
        continue
      reasons=reasons+[f"Current MVP Regulation (to {LAWCURRENT}) Schedule {p['SCHEDULE']} s.{p['SECTION']} does not list {u} for this period; GIS-only"]
    if d=='Road Closure' and (u,mn) in route_keys:ids=ids or ['route line '+mn]
    st=VM if ids else VN
    for x in reasons:
      s2=REASON.get(x,UR)
      if STATUSES.index(s2)>STATUSES.index(st):st=s2
    if not ids and not reasons:st=UR;reasons=['WMU named in GIS record but not processed into the map']
    add(key=f'MVPR-A{i}',source='MVP Regulation + MVPR areas (BC WFS)',title=p['REGULATION_GEOGRAPHIC_NAME'],category=cat,
        detail=f"{p['PROHIBITION_TYPE']} · {d}",wmu=u,status=st,mapped=ids,
        evidence=[f"MVP Reg. Schedule {p['SCHEDULE']} s.{p['SECTION']} · Map {mn}",'WAA_MVPR_AREAS_SP '+f['id']],notes=reasons)

# ---------- 2. MVPR routes ----------
lawhtml=(cache/'mvp-law-current.html').read_text()
lawmaps={m for m,_ in re.findall(r'Map No\.\s*([\w/-]+)</td>\s*<td[^>]*>\s*<a href="([^"]+)"',lawhtml)}
for f in R['features']:
  p=f['properties'];i=p['MPRR_SYSID'];mn=p['MAP_NUMBER']
  for u in [u for u in units_named(p['MU_NUMBER']) if u in US]:
    ids=feat_by.get((f['id'],u),[]);reasons=list(review.get(('route',i,u),[]))
    if ids:
      st=CF if any(REASON.get(x)==CF for x in reasons) else VM
    elif mn not in lawmaps and any(m.split('/')[0]==mn.split('/')[0] for m in lawmaps):
      # Decision 2026-12-20: the current MVP Regulation governs. The GIS line belongs to another map edition: flagged, not mapped.
      st=UR;reasons=[f"FLAGGED: GIS route cites Map {mn}; current MVP Regulation lists {', '.join(sorted(m for m in lawmaps if m.split('/')[0]==mn.split('/')[0]))}. Current regulation governs; line not shown"]
    elif mn not in lawmaps:
      lt=law_section(p['SCHEDULE'],p['SECTION'])
      if lt and lt.split(' ',1)[1].startswith('Repealed'):
        if not any(x['key']==f'MVPR-R{i}' for x in REPEALED):
          REPEALED.append(dict(key=f'MVPR-R{i}',title=p['REGULATION_GEOGRAPHIC_NAME'],units=[x for x in units_named(p['MU_NUMBER']) if x in US],map=mn,
            citation=f"MVP Reg. Schedule {p['SCHEDULE']} s.{p['SECTION']}: "+lt[:160],current=LAWCURRENT,source='WAA_MVPR_ROUTES_SP '+f['id']))
        continue
      st=UR;reasons=[f'FLAGGED: Map {mn} is not in the current MVP Regulation, which governs; line not shown']
    else:st=UR;reasons=reasons or ['Route not clipped into this WMU']
    add(key=f'MVPR-R{i}',source='MVP Regulation + MVPR routes (BC WFS)',title=p['REGULATION_GEOGRAPHIC_NAME']+(' · '+p['ROAD_NAME'].strip() if (p['ROAD_NAME'] or '').strip() else ''),
        category='Access route',detail=f"{p['ACCESS_STATUS']} · {p['ACCESS_RANGE'] or ''}".strip(' ·'),wmu=u,status=st,mapped=ids,
        evidence=[f"MVP Reg. Schedule {p['SCHEDULE']} s.{p['SECTION']} · Map {mn}",'WAA_MVPR_ROUTES_SP '+f['id']],notes=[x for x in reasons if REASON.get(x)!=VN])

# Official shapes that a synopsis map can be linked to by the place name in its caption.
GENERIC=r'\b(provincial|park|protected area|conservancy|ecological reserve|forest service road|fsr|etc\.?|and|the|of|island|lake|lakes|road|highway)\b'
def namecore(t):return squash(re.sub(GENERIC,' ',re.sub(r'\bto\b|/',' ',t.lower())))
OFFICIAL=[]
for f in pkw+carb:
  p=f['properties'];core=namecore(p['title'])
  if len(core)>=5:OFFICIAL.append((p['wmu'],core,p['id'],('Park regulation s.29 / Ecological Reserve Regulation · ' if p['id'].startswith('PKW') else 'Closed Areas Regulation rebuilt from its description · ')+p['title']))
CARCORE=[(namecore(r['name']),f"Sch {r['schedule']} s.{r['section']}") for r in CARX.values()]
def car_by_name(cap):
  c=namecore(re.sub(r'^Map [A-J]\d+\s*','',cap))
  return sorted({ref for core,ref in CARCORE if len(core)>=5 and core in c})
def official_by_name(cap,u):
  c=namecore(re.sub(r'^Map [A-J]\d+\s*','',cap))
  return [(i,w) for wmu,core,i,w in OFFICIAL if wmu==u and core in c]

# ---------- 3. Regional synopsis maps ----------
MONTH_RANGE=r'\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}\s*[-–]\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)'
def caption_cats(t,status):
  t=t.lower();c=[]
  # "Motor Vehicle Closed Area" / "ATV for Hunting Closed Area" restrict vehicles, not hunting.
  th=re.sub(r'(motor vehicle|atv|snowmobile|vehicle|e-bike|conveyance)[a-z ,/&-]{0,40}closed area','',t)
  if re.search(r'no (shooting,? (or |and )?)?hunting|hunting (is )?(prohibited|closed)|closed to hunting|no open season|closed area|closed season|hunting of [a-z ]+ is prohibited',th):c.append('No hunting')
  if re.search(r'no shooting|no hunting,? (or |and )?shooting|discharge of firearms? (is )?prohibited|firearms? restricted area',t):c.append('No shooting')
  if re.search(r'\b(deer|elk|moose|goat|sheep|caribou|bear|bison|wolf|grouse|pheasant|turkey|waterfowl|duck|geese|snipe|antlerless)\b',t):c.append('Species-specific')
  if re.search(r'bow only|bow or|shotgun|shot only|rifle|single projectile|archery|firearm',t):c.append('Weapon restriction')
  if status=='Access' or re.search(r'motor vehicle|atv|snowmobile|vehicle|conveyance|access',t):c.append('Vehicle closure · year-round' if re.search(r'year.?round',t) else 'Vehicle closure · seasonal' if re.search(MONTH_RANGE,t) else 'Access route' if re.search(r'road|trail|route',t) and 'closed area' not in t else 'Vehicle closure · year-round')
  if re.search(r'park|reserve|protected area|sanctuary|conservancy|wildlife management area|\bwma\b',t):c.append('Protected area')
  # A species named only as an LEH/season qualifier inside a closure caption is still species-specific.
  if 'No hunting' in c and 'Species-specific' in c and re.search(r'\b(deer|elk|moose|goat|sheep|caribou|bear|bison)\b[^.]{0,40}(closed|closure|prohibited)',t):c.remove('No hunting')
  return c or ['No hunting' if status=='Closure' else 'Species-specific']
RECOVERED={'A1':(['1-1'],'Synopsis p.2: "No Shooting or Hunting areas in MU 1-1, Maps A1…"'),'D21':(['4-25'],'Map caption p.6 "(MU 4-25)"; text p.3 lists the WMA in MUs 4-25, 4-26, 4-34, 4-35'),
 'E10':(['5-4','5-5'],'Synopsis p.5: "400m of the portion of the Chilko-Newton Road … (MU 5-4…"'),'J22':(['8-3'],'Synopsis p.2: "Crater Mountain Area (MU 8-3). See Map J22."')}
conflict_keys={r['key']:r['detail'] for r in census['rows'] if r['group']=='Review queue' and r['status']=='Conflict'}
for r in [r for r in census['rows'] if r['group']=='Synopsis maps']:
  k=r['key'];cap=re.split(r'\s+Map [A-J]\d',r['detail'].split(' · PDF pages')[0])[0];rg=r['region']
  us=[u for u in units_named(cap) if u in US and region(u)==rg]
  notes=[]
  if k in RECOVERED:us,why=RECOVERED[k];notes.append(why)
  # Captions extracted across columns sometimes cite only the WMU as "M.U. x-y" in the body; census already holds those.
  if not us:us=[u for u in units_named(r['units']) if u in US and region(u)==rg]
  pg=in_synopsis(rg,re.sub(r'^Map [A-J]\d+\s*','',cap)[:80]) or in_synopsis(rg,cap[:60])
  cats=caption_cats(cap,r['status'])
  vehicle=any(c.startswith('Vehicle') or c=='Access route' for c in cats) and not any(c in cats for c in ['No hunting','No shooting'])
  if k in GEOPDF_UNITS:
    extra=sorted(GEOPDF_UNITS[k]-set(us))
    if extra:notes=notes+[f"Official closed-area map places the area in M.U. {', '.join(extra)}"+(f"; caption cites {', '.join(us)}" if us else '')];us=list(us)+extra
  for u in us or ['?']:
    if u=='?':
      add(key='SYN-'+k,source=f'Region {rg} synopsis',title=cap,category=cats[0],detail=r['status'],wmu=f"{rg[0]}-0",status=UR,evidence=[PDF[rg]],notes=['No WMU stated in caption or text'],categories=cats);continue
    ids=feat_by.get((k,u),[]);nl=list(notes)  # notes for this WMU only; maps can span several WMUs
    off=official_by_name(cap,u) if any(c in cats for c in ['No hunting','No shooting','Weapon restriction']) else []
    if off:
      est=[i for i in ids if any(f['properties']['id']==i and f['properties']['wmu']==u for f in synref)]
      ids=[i for i in ids if i not in est]+[i for i,_ in off if i not in ids]
      nl=nl+['Mapped through the official boundary: '+'; '.join(sorted({w for _,w in off}))]
    if vehicle and not ids:
      # Synopsis vehicle maps reproduce MVPR records; link by geographic name.
      # "and" is dropped on both sides: "Joss-Tsuius-Mabel" vs "Joss, Tsuius and Mable Mountains".
      sq=lambda s:squash(re.sub(r'\band\b','',s,flags=re.I))
      nm=sq(re.sub(r'^Map [A-J]\d+\s*','',cap).split('(')[0].replace('Motor Vehicle Closed Area',''))[:18]
      ids=[q['properties']['id'] for q in areas+routes if q['properties']['wmu']==u and nm and nm[:12] in sq(q['properties']['title'])]
      if ids:nl=nl+['Mapped through the matching MVPR record']
    st=VM if ids else VN
    un=list(nl)
    gp=[a for a in geopdf_audit if a['synopsisKey']==k]
    if gp and ids:un.append(f"Boundary from the official georeferenced closed-area map {gp[0]['file']} (registration residual {gp[0]['georefResidualM']} m)")
    elif k in synref_audit and synref_audit[k].get('result')=='accepted' and ids:
      a=synref_audit[k];un+=[f"Boundary estimated by georeferencing synopsis Map {k}: {len(a['controls'])} named-feature controls ({', '.join(c['label'] for c in a['controls'])}); checkpoint error {a['checkM']:,} m (largest leave-one-out)",VALIDATION]
    elif k in synref_audit and st==VN and any(c in cats for c in ['No hunting','No shooting','Weapon restriction']):
      a=synref_audit[k];un.append('Synopsis map georeferencing: '+a.get('result','')+(f" (checkpoint error {a['checkM']:,} m)" if a.get('checkM') and 'Checkpoint' not in a.get('result','') else ''))
    if u in GEOPDF_UNITS.get(k,()) and not ids:un.append('Official map shows no part of the area in this M.U.')
    notes_u=un
    if not pg:st=UR;notes_u=notes_u+['Caption text not found in the current synopsis PDF']
    if k in conflict_keys:st=CF;notes_u=notes_u+[conflict_keys[k]]
    if any(c in cats for c in ['No shooting','No hunting','Weapon restriction']) and st in (VM,VN):
      m=car_by_name(cap)
      notes_u=notes_u+(['Matches Closed Areas Regulation '+', '.join(m)+' (consolidation current to '+CAR_CURRENT+')'] if m else ['No Closed Areas Regulation section matched by name (consolidation current to '+CAR_CURRENT+'); may be a Hunting Regulation or Park Act closure'])
    add(key='SYN-'+k,source=f'Region {rg} synopsis',title=cap,category=cats[0],categories=cats,detail=r['status'],wmu=u,status=st,mapped=ids,
        evidence=[PDF[rg]+(f'#page={pg}' if pg else '')]+([gp[0]['url']] if gp else []),notes=notes_u)
# Closed areas new in 2026 that the synopsis describes in text only (no map key)
for a in geopdf_audit:
  if a['synopsisKey']:continue
  rg=region(a['units'][0]);note=next(f['properties']['synopsisNote'] for f in geopdf if f['properties']['source']==a['url'])
  DET_TEXT={'Shaman Island':'no shooting, no hunting area on Shaman Island','Highway 113':'Highway 113'}
  if a['title'] not in DET_TEXT:continue  # e.g. 5.1-13 Squamish River Valley: mapped through its Closed Areas section by map number (section 7)
  pg=in_synopsis(rg,DET_TEXT[a['title']])
  for u in a['units']:
    ids=feat_by.get((next(f['properties']['id'] for f in geopdf if f['properties']['source']==a['url']),u),[])
    add(key='DET-'+a['file'].split('.')[0],source='Closed Areas Regulation map (official geoPDF)',title=a['title']+' — '+a['label'],category=a['cls'],categories=[a['cls']],detail=a['label'],wmu=u,
        status=VM if ids and pg else VN if pg else UR,mapped=ids,evidence=[a['url'],PDF[rg]+(f'#page={pg}' if pg else '')],
        notes=[note,f"Registration residual {a['georefResidualM']} m"]+(['Not found in synopsis text'] if not pg else []))

# 2-1: the Manning Park portion outside the Snass Creek addition is closed to hunting weapons (Park regulation s.29(1)).
_m=[f['properties']['id'] for f in pkw if f['properties']['wmu']=='2-1' and 'Manning' in f['properties']['title']]
if _m:
  EXTRA_21.update(status=VM,mapped=_m,category='No hunting',categories=['No hunting','Protected area'],
    detail='No discharge of firearms, bows or crossbows (Park, Conservancy and Recreation Area Regulation s.29(1)); Schedule B allows hunting only in the Snass Creek addition',
    evidence=EXTRA_21['evidence']+['https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/180_90_01#section29 (live consolidation current to Dec 15, 2026; s.29 unchanged by B.C. Reg. 68/2026)','https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/180_90_03 Schedule B (live consolidation current to Dec 15, 2026)'],
    notes=['Spatial re-check: no Region 2 synopsis map label falls inside 2-1','Schedule B lists only "E.C. Manning Park (Snass Creek addition)"; the addition is not delineated in the registry, so the M.U. 2-17 portion (where Hunting Regulation s.19(1) places Manning hunting) is taken as the addition — boundary inferred'])
add(**EXTRA_21)
# ---------- 6. Park Act areas closed to hunting weapons, and ecological reserves ----------
for a in pkw_audit['units']:
  # 'conflict': not in Schedule B, but BC Parks says hunting is allowed (build-park-weapon-closures.py). Not a verified closure.
  if a['status']=='schedule-b':continue
  if a['status']=='conflict':
    bp=a.get('bcparks',{})
    for u in a.get('unitsAll',[]):
      add(key='PKW-'+str(a['sid']),source='Park, Conservancy and Recreation Area Regulation',title=a['name'].title(),category='Protected area',categories=['Protected area'],
          detail='Not listed in Schedule B (s.29(1)), but BC Parks says hunting is allowed'+(' (text hidden on the park page)' if bp.get('state')=='hidden-says-open' else ''),wmu=u,status=CF,
          evidence=['https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/180_90_03 Schedule B (current to Dec 22, 2026): not listed',bp.get('url','')+' : '+bp.get('text','')[:160],f"TANTALIS {a['sid']}"],
          notes=['Not drawn as a closure. Possibly a park-officer authorization (s.29(1)(b)); confirm with BC Parks (parkinfo@gov.bc.ca) before hunting.'])
    continue
  isER=a['status']=='ecological-reserve'
  title=a['name'].title() if a['name'].isupper() else a['name']
  ev=['https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/196_2023#section6 (live consolidation current to Dec 15, 2026; not amended)'] if isER else ['https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/180_90_01#section29 (live consolidation current to Dec 15, 2026; s.29 unchanged by B.C. Reg. 68/2026)','https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/180_90_03 Schedule B (live consolidation current to Dec 15, 2026)']
  ev.append(f"TANTALIS {a['sid']}")
  if a['status']=='partial' and not a.get('units'):
    continue  # partial parks: recorded below once per park without a WMU-level shape
  for x in a.get('units',[]):
    if x['wmu'] in('2-1',) and 'MANNING' in a['name']:continue  # recorded as WMU-2-1-MANNING
    add(key='PKW-'+str(a['sid']),source='Ecological Reserve Regulation' if isER else 'Park, Conservancy and Recreation Area Regulation',title=title,category='No hunting',categories=['No hunting','Protected area'],
        detail=('No hunting or trapping without a permit (s.6(2)(j))' if isER else 'No discharge of firearms, bows or crossbows; not in Schedule B (s.29(1))'),wmu=x['wmu'],status=VM,mapped=['PKW '+str(a['sid'])],evidence=ev,
        notes=([a['inferred']+' — boundary inferred'] if a.get('inferred') else [])+(['Hunting Regulation s.19(5) (current Dec 2026) is consistent: it does not list this park'] if not isER else []))
# Partial Schedule B parks: hunting allowed only in an addition/site that the registry does not delineate.
for a in pkw_audit['units']:
  if a['status']!='partial' or a.get('units'):continue
  for u in a.get('unitsAll',[]):
    add(key='PKW-'+str(a['sid']),source='Park, Conservancy and Recreation Area Regulation',title=a['name'].title(),category='Protected area',categories=['Protected area','No hunting'],
        detail='Schedule B allows hunting only in: '+a['scheduleB'],wmu=u,status=VN,evidence=['https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/180_90_03 Schedule B (live consolidation current to Dec 15, 2026)',f"TANTALIS {a['sid']}"],
        notes=['The addition or site where hunting is allowed is not delineated in the registry, so the closed remainder is not drawn'])
# ---------- 7. Closed Areas Regulation (B.C. Reg. 76/84), every current section ----------
GNP={}
for n,t,cat,pos,x,y in json.loads((cache/'bc-geographic-names-3005.json').read_text()):
  if pos!='MOUTH':GNP.setdefault(n,[]).append((x,y))
from shapely.geometry import Point as _Pt,shape as _shape
from shapely.ops import transform as _tr,unary_union
from pyproj import Transformer as _T
_F=_T.from_crs(4326,3005,always_xy=True).transform
WG={f['properties']['wmu_id']:_tr(_F,_shape(f['geometry'])).buffer(0) for f in json.loads(src[src.index('{'):src.rindex('}')+1])['features']}
# Named features fixing the WMU of Closed Areas sections that cite no M.U. (BC Geographical Names; TANTALIS parks).
PLACE_ANCHOR={
 '1-1':[('Moberly',None)],'1-4':[('Reifel Island',None),('Westham Island',None)],'1-10':[('Nicomekl River',None)],
 '2-1':[('park','WHITE PELICAN PARK')],'3-26':[('Nekite River',None)],'3-43':[('park','BEATTON PARK')],'3-6':[('Swan Lake','Vernon')],
 '3-64':[('Callaghan Creek',None)],'5-120':[('park','NAIKOON PARK')],'5-130':[('Roberts Bank',None)],'5-14':[('McLeese Lake',None)],
 '5-34':[('Rose Lake','Williams Lake')],'5-35':[('Mayo Lake','Duncan')],'5-55':[('Yale',None)],'5-63':[('Nicomen Island',None)],
 '5-85':[('Deroche',None)],'5-86':[('York Lake','Nanaimo')],'5-87':[('Nickel Plate Lake',None),('Cahill Creek',None)],'5-99':[('100 Mile House',None)],
 '9-7':[('Cultus Lake','Chilliwack')],'9-9':[('Nicomen Island',None)],'11-1':[('Squawkum Creek',None),('Nicomen Island',None)],
 '9-27':[('Campbell River','Courtenay'),('Courtenay',None),('Qualicum Beach',None),('Parksville',None),('Nanaimo',None)],
 '9-29':[('Nanaimo',None),('Ladysmith',None)],'9-30':[('Ladysmith',None),('Chemainus',None),('Duncan',None),('Malahat','Mill Bay')],
 '5-16':[('Chilliwack River',None),('Tamihi Creek',None)],
}
_PARKS={}
for _x in sorted((cache/'registry').glob('TA_PARK*.json')):
  for _f in json.loads(_x.read_text())['features']:_PARKS.setdefault(_f['properties']['PROTECTED_LANDS_NAME'],[]).append(_shape(_f['geometry']))
GNALL={}
for n,t,cat,pos,x,y in json.loads((cache/'bc-geographic-names-3005.json').read_text()):GNALL.setdefault(n,[]).append((x,y))
def place_anchor(k):
  us=set();used=[]
  for name,near in PLACE_ANCHOR[k]:
    if name=='park':
      g=unary_union(_PARKS[near]);hit={u for u in US if WG[u].intersection(g).area>0.01*g.area};used.append(near.title()+' (TANTALIS)')
    else:
      pts=GNALL.get(name,[])
      if near:
        q=GNALL[near][0];pts=[min(pts,key=lambda p:(p[0]-q[0])**2+(p[1]-q[1])**2)]
      assert pts and max(((a[0]-b[0])**2+(a[1]-b[1])**2)**.5 for a in pts for b in pts)<5000,(k,name,len(pts))  # one place (lake and community may share a name)
      hit={u for u in US for q in pts if WG[u].contains(_Pt(*q))};used.append(name)
    us|=hit
  return sorted(us,key=UNITS.index),'the BC Geographical Names / TANTALIS position of '+', '.join(used)
GEONUM={}
for _f in json.loads((base/'closed-area-geopdfs.json').read_text()):
  # Lettered maps ("9-22t/26", "9-22u/26") are parts of one section's map set.
  _m=re.search(r'Closed Area No\. ([\d.]+-\d+)[a-z]?/',_f['properties']['reference'])
  if not _m:continue
  _n=_m[1]
  # GeoBC numbers Schedule 5.1 maps without the "5." ("Closed Area No. 1-14/22" is the attached map 'Closed Area 5.1-14/22').
  if any(r['schedule']+'-'+r['section']=='5.'+_n and f"Closed Area 5.{_n}/" in r['text'] for r in CARX.values()):_n='5.'+_n
  GEONUM[_f['properties']['id']]=_n
GEO_BY_SEC={}
for _f in json.loads((base/'closed-area-geopdfs.json').read_text()):
  _n=GEONUM.get(_f['properties']['id'])
  if _n:GEO_BY_SEC.setdefault(_n,[]).append((_f['properties']['wmu'],_f['properties']['id']))
CAR_PROVINCE={'3-19':'(a)-(c) apply province-wide (100 m of churches, schools, playgrounds, dwellings and occupied farm buildings); (d) regional district parks applies in M.U.s 1-1 to 1-15 and 2-1 to 2-19'}
for a in car_audit:
  r=CARX[tuple(a['key'].split('-',1))] if '-' in a['key'] else None
  r=r or next(x for x in CARX.values() if f"{x['schedule']}-{x['section']}"==a['key'])
  cat=r['category'];label=r['kind']
  ev=[r['url']+' (consolidation current to '+r['current']+')']
  if a.get('rebuilt'):
    for u in a['units']:
      ids=feat_by.get(('CAR '+a['key'],u),[])
      add(key='CAR-'+a['key'],source='Closed Areas Regulation',title=f"{r['name']} — {label}",category=cat,categories=[cat],detail=f"Sch {r['schedule']} s.{r['section']} · rebuilt: {a['how']}",
          wmu=u,status=VM if ids else VN,mapped=ids,evidence=ev,notes=[n for n in [a.get('caveat'),a.get('note')] if n])
    # Cited M.U.s the GIS rebuild does not reach, drawn by the section's own official GeoBC map (e.g. 9-22t/26, West Fraser Road).
    for u,gid in sorted({(w,i) for w,i in GEO_BY_SEC.get(a['key'],[]) if w not in a['units']}):
      add(key='CAR-'+a['key'],source='Closed Areas Regulation',title=f"{r['name']} — {label}",category=cat,categories=[cat],detail=f"Sch {r['schedule']} s.{r['section']}",
          wmu=u,status=VM,mapped=[gid],evidence=ev+[f"GeoBC georeferenced map attached to Sch {r['schedule']} s.{r['section']}"],notes=['Mapped from the official GeoBC closed-area map attached to this section (registration residual under 1 m)'])
    continue
  us=[m.replace('-0','-') for m in r['mus'] if m.replace('-0','-') in US]
  how='cited M.U.'
  if a['key'] in CAR_PROVINCE:us=units_named('1-1 to 1-15')+units_named('2-1 to 2-19');how=CAR_PROVINCE[a['key']]
  if not us:
    core=squash(re.sub(GENERIC,' ',r['name'].lower()))
    syn=sorted({e['wmu'] for e in ledger if e['key'].startswith('SYN-') and len(core)>=5 and core in squash(e['title']) and not e['wmu'].endswith('-0')})
    if syn:us=syn;how='the synopsis map caption that names "'+r['name']+'"'
  if not us:
    v=re.search(r'vicinity of (?:the )?(?:City of |Town of |Village of |District of |Municipality of )?([A-Z][\w\'.]+(?: [A-Z][\w\'.]+)*)',r['text'])
    pts=GNP.get(v[1],[]) if v else []
    cand_u=sorted({u for x,y in pts for u in US if WG[u].contains(_Pt(x,y))})
    if len(cand_u)==1:us=cand_u;how=f'"in the vicinity of {v[1]}" (BC Geographical Names) lies in {cand_u[0]}'
  if not us:
    nm=re.sub(r'\s*(etc\.?|—.*)$','',r['name']).strip()
    pts=[]
    for cand in [nm,nm+' Lake',nm+' Island']:
      pts+=GNP.get(cand,[])
    cand_u=sorted({u for x,y in pts for u in US if WG[u].contains(_Pt(x,y))})
    if len(cand_u)==1:us=cand_u;how=f'named place "{nm}" (BC Geographical Names) lies in {cand_u[0]}'
  if not us and a['key'] in PLACE_ANCHOR:
    us,how=place_anchor(a['key'])
  # A section that names no M.U. (e.g. 3-69 Nisga'a Highway, B.C. Reg. 97/2026) takes the WMUs of its attached GeoBC map.
  if not us and GEO_BY_SEC.get(a['key']):
    us=sorted({w for w,_ in GEO_BY_SEC[a['key']]},key=UNITS.index);how=f"the WMUs of its attached official map Closed Area No. {a['key']}"
  why=a.get('why') or ('Metes-and-bounds or lot-based description; not rebuilt from GIS' if 'thence' in r['text'].lower() or re.search(r'\b[Ll]ots?\b|District Lot|Township|Section \d',r['text']) else 'Description ends at points or features not in official GIS; not rebuilt')
  if not us:
    add(key='CAR-'+a['key'],source='Closed Areas Regulation',title=f"{r['name']} — {label}",category=cat,categories=[cat],detail=f"Sch {r['schedule']} s.{r['section']}",
        wmu=(r['mus'][0].replace('-0','-')[0] if r['mus'] else '1')+'-0',status=UR,evidence=ev,notes=[why,'No M.U. cited and the named place is not unique to one WMU'])
    continue
  core=namecore(r['name'])
  geo=GEO_BY_SEC.get(a['key'],[])
  if geo:us=sorted(set(us)|{w for w,_ in geo},key=UNITS.index)
  for u in us:
    gid=[i for w,i in geo if w==u]
    if gid:
      add(key='CAR-'+a['key'],source='Closed Areas Regulation',title=f"{r['name']} — {label}",category=cat,categories=[cat],detail=f"Sch {r['schedule']} s.{r['section']}",
          wmu=u,status=VM,mapped=gid,evidence=ev+[f"GeoBC georeferenced map Closed Area No. {a['key']} (the section's attached map)"],notes=[f"Mapped from the official GeoBC closed-area map attached to this section (registration residual under 1 m)"])
      continue
    # A synopsis title that names several sections belongs to the most specific (longest) name it contains.
    best=lambda t:max((c for c,_ in CARCORE if len(c)>=5 and c in namecore(t)),key=len,default='')
    syn=[e for e in ledger if e['key'].startswith('SYN-') and e['wmu']==u and e['status']==VM and len(core)>=5 and core in namecore(e['title']) and best(e['title'])==core]
    # Only the synopsis map's own shape (georeferenced estimate or GeoBC geoPDF), never an official feature it was itself linked to.
    syn=[e for e in syn if e['mapped'] and not any(i.startswith(('PKW ','CAR ')) for i in e['mapped'])]
    mism=[e for e in syn if any(GEONUM.get(i) and GEONUM[i]!=a['key'] for i in e['mapped'])]
    syn=[e for e in syn if e not in mism]
    ids=[i for e in syn for i in e['mapped']]
    if mism and not ids:
      why2=f"Synopsis {mism[0]['key'][4:]} shows a matching area, but its GeoBC map is numbered Closed Area No. {GEONUM[mism[0]['mapped'][0]]}, not {a['key']}; not used as this section's boundary"
    else:why2=None
    add(key='CAR-'+a['key'],source='Closed Areas Regulation',title=f"{r['name']} — {label}",category=cat,categories=[cat],detail=f"Sch {r['schedule']} s.{r['section']}",
        wmu=u,status=VM if ids else VN,mapped=ids,evidence=ev+[e['evidence'][0] for e in syn[:1]],
        notes=[why]+([f'WMU from {how}'] if how!='cited M.U.' else [])+([f"Mapped through synopsis {', '.join(sorted({e['key'][4:] for e in syn}))}, the regional synopsis reproduction of this area (georeferenced estimate; see its checkpoint error)"] if ids else [])+([why2] if why2 else []))

# ---------- 4. Hunting Regulation clauses (incl. resolution of the 55 unassigned) ----------
recon=json.loads((root/'site/gos-zone-pilot/reconciliation.json').read_text())
NONGEO=set(re.findall(r'"([0-9a-f]{16})"',re.search(r'nonSpatial=new Set\(\[(.*?)\]\)',(root/'scripts/reconcile-area-rules.cjs').read_text())[1]))
assert len(NONGEO)==13
PROVINCE_WIDE={'3b7fef6412a5d04a':'s.18(c) baiting rule for migratory game birds applies province-wide wherever bait is deposited; not a WMU geography'}
NAMED={'(16) There is no open season for mountain goat in that part of Skip Mountain':(['6-14'],'Synopsis Region 6 p.5 "no open season for mountain goats on Skip Mountain (MU 6-14)"; BC Geographical Names 27548 lies in WMU 6-14',VN),
 '(12) There is no open season for mountain goat in that portion of the Ospika River':(['7-37'],'Freshwater Atlas named watershed “Ospika River” is 99.7% in WMU 7-37 (slivers <0.2% elsewhere are boundary artefacts); the 1 200 m elevation limit needs a DEM, so not drawn',VN),
 '(7) The open season on antlered and antlerless mule (black-tailed) deer in that portion of Sidney Island':(['1-1'],'BC Geographical Names 19519 (Sidney Island) and 10028 (James Island) lie in WMU 1-1; synopsis Region 1 p.2 names both under MU 1-1',VN)}
SPLIT={'(5) For the purpose of section 26 (1) (c) of the Act, there is no open season on mule (black-tailed) deer bucks during the period September 10 to September 30, November 1 to November 10 or November 21 to November 30 unless the buck has 4':(
  {**{u:(VN,'Synopsis Region 5 p.3 lists 4-point buck seasons for these dates') for u in units_named('5-1 to 5-6')+units_named('5-10 to 5-15')},
   **{u:(VN,'Legal text governs (decision 2026-12-20): Schedule 5 s.9(5) applies region-wide. Synopsis note: Region 5 p.3 lists an any-buck season Sept 10 - Nov 30 in 5-7 to 5-9') for u in units_named('5-7 to 5-9')}},'Schedule 5 Part 2 applies to Region 5; scope checked against synopsis season table')}
XREF={'(2) For the purpose of section 26 (1) (c) of the Act, there is no open season for bull moose in the area or during the period described in subsection (4)':(units_named('7-2 to 7-15'),'Refers to subsection (4): bow-only bull moose season in M.U.s 7-2 to 7-15')}
def clause_cats(t):
  t=t.lower();c=[]
  if re.search(r'no open season (on|for) wildlife|no open season in the following|must not hunt|no hunting',t):c.append('No hunting')
  if re.search(r'bow only|with a bow|firearm|shotgun|rifle|discharge',t):c.append('Weapon restriction')
  if re.search(r'\b(deer|elk|moose|goat|sheep|caribou|bear|bison|wolf|grouse|pheasant|turkey|duck|geese|snipe|squirrel|cougar|bobcat|raven|coyote|raccoon)',t):c.append('Species-specific')
  if re.search(r'\bpark|conservancy|protected area|recreation area|wildlife management area',t):c.append('Protected area')
  return c or ['Species-specific']
resolutions={}
UNASSIGNED_SET={r['key'] for r in census['rows'] if r['group']=='Legal text' and r['key'] not in NONGEO and not re.search(r'\b[1-8]-\d{1,2}\b',r['units']) and not re.search(r'no open season for .+? in Region [1-8]\b',r['detail'].split(' · ')[0],re.I)}
legal=[r for r in census['rows'] if r['group']=='Legal text']
s19_heads={x['id'] for x in rows if x['schedule']=='Reg' and x['section']=='19' and x['kind'] in('sec','sub')}
for r in legal:
  k=r['key'];x=BY.get(k)
  if k in NONGEO:continue
  if not x:
    add(key='LAW-'+k,source='Hunting Regulation',title=r['detail'][:200],category='Species-specific',wmu=f"{(units_named(r['units']) or ['1-0'])[0]}",status=UR,evidence=[HUNT_LAW],notes=['Paragraph not found in the current consolidation (text changed or repealed)']);continue
  t=x['text'];how='own';notes=[];split=None
  us=[u for u in x['mus'] if u in US]
  rw=re.search(r'\bin Region ([1-8])\b',t)
  if not us and rw:us=[u for u in UNITS if u.startswith(rw[1]+'-')];how='region-wide clause';notes.append(f'Clause applies to all of Region {rw[1]}')
  if k in PROVINCE_WIDE:resolutions[k]=dict(how='province-wide',units=[],provision='Reg s.18(c)',note=PROVINCE_WIDE[k]);continue
  if not us:
    named=next((v for p,v in NAMED.items() if t.startswith(p)),None);split=next((v for p,v in SPLIT.items() if t.startswith(p)),None);xr=next((v for p,v in XREF.items() if t.startswith(p)),None)
    anc=reg.ancestors(rows,x);desc=reg.descendants(rows,x)
    am=next((a['mus'] for a in anc if a['mus']),[]);dm=list(dict.fromkeys(m for q in desc for m in q['mus']))
    if x['schedule']=='Sch 9':
      cite=[q for q in rows if q['schedule']!='Sch 9' and "'"+t+"'" in q['text']]
      us=list(dict.fromkeys(m for q in cite for m in q['mus']));how='schedule 9 map cited by '+'; '.join(f"{q['schedule']} s.{q['section']}{q['path'].get('1','')}" for q in cite)
    elif named:us,why,_=named;how='named place';notes.append(why)
    elif xr:us,why=xr;how='cross-reference';notes.append(why)
    elif am:us=am;how='parent clause'
    elif dm:us=dm;how='listed sub-items'
    elif not x['path'].get(str(max(int(k) for k in x['path']))) and x['i']>0 and rows[x['i']-1]['mus']:us=rows[x['i']-1]['mus'];how='preceding lead-in'
    elif split:us=list(split[0]);how='regional schedule + synopsis';notes.append(split[1])
    us=[u for u in us if u in US]
    if k in UNASSIGNED_SET:
      resolutions[k]=dict(how=how if us else 'unresolved',units=us,provision=f"{x['schedule']} {('Part '+str(x['part'])+' ') if x['part'] else ''}s.{x['section']}{''.join(v for v in x['path'].values())}",note='; '.join(notes))
  if k in s19_heads:
    resolutions.setdefault(k,{})['children']='s.19 park list; see Protected area entries per park';continue
  cats=clause_cats(t if how=='own' else t+' '+' '.join(a['text'] for a in reg.ancestors(rows,x)[:1]))
  prov=f"{x['schedule']} s.{x['section']}{''.join(x['path'].values())}"
  for u in us or [None]:
    if u is None:
      add(key='LAW-'+k,source='Hunting Regulation',title=t[:220],category=cats[0],categories=cats,wmu=(x['region'] or '1')[0]+'-0',status=UR,evidence=[HUNT_LAW+' · '+prov],notes=['No WMU stated or inferable'])
      continue
    ids=feat_by.get((k,u),[]);st=VM if ids else VN;extra=[]
    sp=next((v[0].get(u) for p,v in SPLIT.items() if t.startswith(p)),None)
    if sp:st,why=sp;extra=[why]
    add(key='LAW-'+k,source='Hunting Regulation',title=t[:220],category=cats[0],categories=cats,detail=prov,wmu=u,status=st,mapped=ids,
        evidence=[HUNT_LAW+' · '+prov],notes=([f'WMU from {how}'] if how!='own' else [])+notes+extra)

# ---------- 4b. Every other Schedule 1-8 Part 2 clause ("Restrictions on Open Seasons") citing an M.U. ----------
seen={e['key'][4:] for e in ledger if e['key'].startswith('LAW-')}|set(resolutions)
for x in rows:
  if x['schedule'] in ('Reg','Sch 9','Sch 10') or x['part']!=2 or 'Repealed' in x['text'] or x['id'] in seen:continue
  us=[u for u in x['mus'] if u in US]
  if not us:continue
  anc=reg.ancestors(rows,x)
  cats=clause_cats(x['text']+' '+(anc[0]['text'] if anc else ''))
  prov=f"{x['schedule']} s.{x['section']}{''.join(x['path'].values())}"
  for u in us:
    ids=feat_by.get((x['id'],u),[])
    add(key='LAW-'+x['id'],source='Hunting Regulation',title=x['text'][:220],category=cats[0],categories=cats,detail=prov,wmu=u,status=VM if ids else VN,mapped=ids,
        evidence=[HUNT_LAW+' · '+prov],notes=['Not in the earlier census; added from the full Part 2 scan'])

# ---------- 5. Protected areas: s.19 seasonal closures (drawn) and s.19(5) in-season-only parks ----------
audit=json.loads((base/'park-closure-audit.json').read_text())
for a in audit:
  if a.get('citationMismatch'):a['nameNote']=(a['nameNote']+'; ' if a['nameNote'] else '')+'Citation mismatch: '+a['citationMismatch']+' (mapped where the park actually is, decision 2026-12-20)'
  for u in a.get('actualUnits') or a['units']:
    ids=feat_by.get((a['lawKey'],u),[]);ids=[i for i in ids if i.startswith('S19 ')]
    st=CF if a['issues'] else VM if ids else VN
    add(key='S19-'+a['lawKey'],source='Hunting Regulation s.19 + TANTALIS',title=a['name'],category='Protected area',categories=['Protected area','No hunting'],
        detail=f"Seasonal no hunting {a['dates']} · s.19{a['subsection']}",wmu=u,status=st,mapped=ids,
        evidence=[HUNT_LAW+'#section19',f"TANTALIS {a['layer']} {','.join(map(str,a['registry']))}"],notes=a['issues']+([a['nameNote']] if a['nameNote'] else []))
s195=[x for x in rows if x['schedule']=='Reg' and x['section']=='19' and x['path'].get('1')=='(5)' and x['kind']=='para' and 'Repealed' not in x['text']]
regnames={re.sub(r'[^A-Z0-9]','',f['properties']['PROTECTED_LANDS_NAME'].upper()) for f in json.loads((cache/'park-ids.json').read_text())['features']}
for x in s195:
  if '1-l5' in x['text']:x=dict(x,mus=['1-15'],typo='Consolidation prints “M.U. 1-l5” (letter l); Sch 1 s.5(d) and s.8(c) give 1-15')
  name=re.split(r'\s*\(M\.U|\s*—|,\s*that',x['text'])[0].strip()
  for u in [u for u in x['mus'] if u in US] or [None]:
    if u is None:
      add(key='S195-'+x['id'],source='Hunting Regulation s.19(5)',title=name,category='Protected area',wmu='1-0',status=UR,evidence=[HUNT_LAW+'#section19'],notes=['No WMU stated']);continue
    n=[] if re.sub(r'[^A-Z0-9]','',name.upper()) in regnames else ['Name not matched exactly in the TANTALIS registry']
    add(key='S195-'+x['id'],source='Hunting Regulation s.19(5)',title=name,category='Protected area',detail='Hunting only during open seasons (s.19(5))',wmu=u,status=VN,
        evidence=[HUNT_LAW+'#section19'],notes=n+([x['typo']] if x.get('typo') else [])+(['Portion only: '+x['text'][len(name):].strip(' —,')] if 'portion' in x['text'] else []))
# National parks / reserves: boundaries from CLAB; the hunting ban is federal law.
for f in national:
  p=f['properties']
  add(key=p['id'],source='Canada National Parks Act + CLAB (federal)',title=p['title'],category='No hunting',categories=['No hunting','Protected area'],detail=p['label']+' · year-round',wmu=p['wmu'],status=VM,mapped=[p['id']],
      evidence=['National Parks of Canada Wildlife Regulations SOR/81-401 s.4(1)(a) (consolidation current to 2026-01-19, Justice Canada XML)','Canada National Parks Act S.C. 2000, c. 32, Schedule '+('2' if 'Reserve' in p['title'] else '1'),p['sourceData']],
      notes=(['Park reserve: subject to Indigenous traditional harvesting (Act s.40'+(', s.41 Haida' if 'Gwaii' in p['title'] else '')+')'] if 'Reserve' in p['title'] else [])+['Federal NRCan service unreachable 2026-12-20; CLAB boundary via the BC WFS copy'])
gulf=[f for f in areas if f['properties']['id']=='Gulf Islands National Park Reserve' or 'reserve' in f['properties'].get('label','').lower()]
for f in gulf:
  p=f['properties']
  add(key='GINPR',source='CLAB national parks + Region 1 synopsis',title=p['title'],category='No hunting',categories=['No hunting','Protected area'],detail=p['label'],wmu=p['wmu'],status=VM,mapped=[p['id']],
      evidence=[PDF['1']+'#page=2'],notes=['Synopsis p.2: "There is no hunting within Gulf Islands National Park"'])

# ---------- Ospika River goat closure below 1 200 m (watershed x NRCan MRDEM-30) ----------
osp=json.loads((base/'ospika-goat-closure.json').read_text()) if (base/'ospika-goat-closure.json').exists() else []
ospa=json.loads((base/'ospika-goat-audit.json').read_text()) if osp else {}
for e in ledger:
  if osp and e['wmu'] in {f['properties']['wmu'] for f in osp} and (e['key'].startswith('LAW-') and 'Ospika River watershed below' in e['title'] or e['key']=='SYN-G21'):
    e['status']=VM;e['mapped']=[f['properties']['id'] for f in osp if f['properties']['wmu']==e['wmu']]
    e['notes']=[n for n in e['notes'] if 'needs a DEM' not in n]+[f"Drawn as the Freshwater Atlas Ospika River watershed below 1 200 m in NRCan MRDEM-30 ({ospa['belowKm2']} of {ospa['watershedKm2']} km²). {ospa['errorNote']}"]
    e['evidence']=e['evidence']+[ospa['source']]

# ---------- MVPR conflicts settled by the current MVP Regulation text ----------
# Decision 2026-12-20: the current MVP Regulation governs. A closure applies only "in any portion(s) of"
# the M.U.s its section names; GIS polygons that spill into other WMUs are not closures there.
NOT_IN_FORCE=[]
def legal_mus(text):
  text=re.sub(r'Map No\. [\w-]+/\d+','',text)
  out=set(units_named(text))&US
  for a,b in re.findall(r'M\.U\. ([1-8])(\d{1,2})\b(?!-)',text):out.add(f'{a}-{b}')   # e.g. "M.U. 328" (typo for 3-28)
  rg=re.search(r'Regions? ([\d, and]+) outlined',text)
  if rg:out|={u for u in US if u.split('-')[0] in re.findall(r'\d',rg.group(1))}
  return out
kept=[]
for e in ledger:
  m=re.match(r'MVP Reg\. Schedule (\d+) s\.(\d+)',e['evidence'][0]) if e['key'].startswith('MVPR-') else None
  if not m or e['status']!=CF:kept.append(e);continue
  txt=law_section(*m.groups())
  if not txt:kept.append(e);continue
  cl=law_clause(txt,e['detail'].split(' · ')[-1]);lawmus=legal_mus(cl);maps=sorted(set(re.findall(r'Map No\. ([\w-]+/\d+)',cl)))
  typo=re.search(r'M\.U\. ([1-8])(\d{2})\b(?!-)',cl)
  if e['wmu'] in lawmus:
    if any('cite different editions' in n for n in e['notes']):
      e['status']=VN;e['mapped']=[]
      e['notes']=[n for n in e['notes'] if 'cite different editions' not in n]+[f"FLAGGED: current MVP Regulation (to {LAWCURRENT}) confirms the closure in {e['wmu']} but cites Map No. {', '.join(maps)}; the GIS polygon is a newer map edition, so it is not drawn as the legal boundary"]
    elif typo:
      e['status']=VN
      e['notes']=[n for n in e['notes'] if 'concordant' not in n and 'differs from written' not in n and 'independently confirm' not in n]+[f"FLAGGED: the regulation reads \"M.U. {typo.group(1)}{typo.group(2)}\", read as {typo.group(1)}-{typo.group(2)} (no such unit exists otherwise); Map No. {', '.join(maps)} matches the GIS edition"]
    elif re.search(r'Regions? [\d, and]+ outlined',cl) and any(('Negligible' in n or 'No polygon' in n) for n in e['notes']):
      NOT_IN_FORCE.append(dict(key=e['key'],title=e['title'],wmu=e['wmu'],why=f"Section covers only what Map No. {', '.join(maps)} outlines; the official polygon does not reach {e['wmu']}",citation=e['evidence'][0]))
      continue
    kept.append(e);continue
  NOT_IN_FORCE.append(dict(key=e['key'],title=e['title'],wmu=e['wmu'],citation=e['evidence'][0],
    why=f"Current MVP Regulation (to {LAWCURRENT}) limits this closure to M.U.s {', '.join(sorted(lawmus,key=UNITS.index))}; the GIS polygon or route extends into {e['wmu']}, which the section does not name"))
ledger=kept
# A polygon removed from an unnamed WMU may still lie partly in a WMU the section names: keep that part.
have={(e['key'],e['wmu']) for e in ledger}
AF={f'MVPR-A{f["properties"]["MPRA_SYSID"]}':f for f in A['features']}
for x in list(NOT_IN_FORCE):
  f=AF.get(x['key'])
  if not f:continue
  m=re.match(r'MVP Reg\. Schedule (\d+) s\.(\d+)',x['citation']);p=f['properties']
  cl=law_clause(law_section(*m.groups()),p['EFFECTIVE_DESCRIPTION']);lawmus=legal_mus(cl)
  g=_tr(_F,_shape(f["geometry"])).buffer(0)
  for u in sorted(lawmus,key=UNITS.index):
    if (x['key'],u) in have:continue
    a=g.intersection(WG[u]).area if g.intersects(WG[u]) else 0
    if a<1e6:continue
    have.add((x['key'],u))
    ledger.append(dict(key=x['key'],source='MVP Regulation + MVPR areas (BC WFS)',title=x['title'],category=('Vehicle closure · year-round' if p['EFFECTIVE_DESCRIPTION'].startswith('Closed Year Round') else 'Vehicle closure · seasonal'),
      categories=['Vehicle closure · year-round' if p['EFFECTIVE_DESCRIPTION'].startswith('Closed Year Round') else 'Vehicle closure · seasonal'],detail=f"{p['PROHIBITION_TYPE']} · {p['EFFECTIVE_DESCRIPTION']}",wmu=u,region=region(u),status=VN,mapped=[],
      evidence=[x['citation'],'WAA_MVPR_AREAS_SP '+f['id']],notes=[f"{a/1e6:.1f} km² of the official polygon lies in {u}, which the current MVP Regulation names; the GIS record lists other M.U.s, so this part is not drawn"]))

# ---------- Outputs ----------
for e in ledger:
  if e['status'] in (VM,VN) and e['wmu'].endswith('-0'):e['status']=UR
  e.setdefault('categories',[e['category']])
dedupe={}
for e in ledger:dedupe[(e['key'],e['wmu'])]=e  # one assignment per restriction and WMU
ledger=sorted(dedupe.values(),key=lambda e:(REGIONS.index(e['region']),e['wmu'],e['category'],e['key']))
summary={c:{r:Counter() for r in REGIONS} for c in CATS}
for e in ledger:summary[e['category']][e['region']][e['status']]+=1
per_unit={u:Counter() for u in UNITS}
for e in ledger:
  if e['wmu'] in per_unit:per_unit[e['wmu']][e['status']]+=1
UNASSIGNED=[r['key'] for r in legal if r['key'] not in NONGEO and not re.search(r'\b[1-8]-\d{1,2}\b',r['units']) and not re.search(r'no open season for .+? in Region [1-8]\b',r['detail'].split(' · ')[0],re.I)]
unassigned=[dict(id=k) for k in UNASSIGNED]
assert len(unassigned)==55,len(unassigned)
assert all(x['id'] in resolutions for x in unassigned),[x['id'] for x in unassigned if x['id'] not in resolutions]
out=dict(scope=__doc__.strip(),generated='2026-12-21',sources=dict(huntingRegulation='Consolidated to December 1, 2026 (last amended Oct 1, 2026, B.C. Reg. 66/2026)',mvpRegulation='Consolidated to December 15, 2026',
  synopsis={r:census['sources'][r] for r in REGIONS},mvprAreasSha256=hashlib.sha256((cache/'mvp-province.geojson').read_bytes()).hexdigest(),
  bclaws='Closed Areas Regulation 76/84 read from live bclaws on 2026-12-21 (current to '+CAR_CURRENT+', last amended July 1, 2026 by B.C. Reg. 97/2026). Park, Conservancy and Recreation Area Regulation 180/90 (last amended Oct 1, 2026 by B.C. Reg. 68/2026, which repealed only s.56(c); s.29 and Schedule B unchanged) and Ecological Reserve Regulation 196/2023 (not amended) re-checked on live bclaws 2026-12-21, current to Dec 15, 2026. They were first read from Internet Archive copies on 2026-12-20, when bclaws returned HTTP 502.'),
  repealedInGis=REPEALED,notInForceInWmu=NOT_IN_FORCE,
  statuses=STATUSES,categories=CATS,summary={c:{r:dict(v) for r,v in d.items()} for c,d in summary.items()},
  units={u:dict(v) for u,v in per_unit.items()},unassignedResolutions=resolutions,nonGeographic=sorted(NONGEO|set(PROVINCE_WIDE)),entries=ledger)
(base/'restriction-ledger.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
(base/'unassigned-resolutions.json').write_text(json.dumps(resolutions,ensure_ascii=False,indent=1))
tot=Counter(e['status'] for e in ledger)
print('Ledger assignments',len(ledger),dict(tot),'distinct restrictions',len({e['key'] for e in ledger}))
print('WMUs with entries',sum(1 for v in per_unit.values() if v),'/ 225; resolutions',Counter(v.get('how','header') if v.get('units') or v.get('how')=='province-wide' else 'unresolved' for v in resolutions.values()))
