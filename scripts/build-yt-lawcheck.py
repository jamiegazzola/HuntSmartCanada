#!/usr/bin/env python3
"""Booklet vs law check for Yukon general seasons.

Law: Wildlife Regulation, O.I.C. 2012/084, Schedule B (Open seasons), Part 1, English text, as consolidated on laws.yukon.ca
  (amendments up to O.I.C. 2023/41). Downloaded by the user from laws.yukon.ca on 2026-12-21 (the site blocks automated
  downloads); cached at ~/Library/Caches/HuntSmart/gos-sources/yukon/user-2026-12-21/2012-0084.pdf (PDF pp. 72-75, read as images).
  Plus the Wildlife Adaptive Management (General) Order (2025), M.O. 2025/10 (same folder, 2025-M010.pdf): PHA numbers per area
  (0 = none issued), Mayo moose opens Sept 1, wood bison and elk areas.
  PHA hunts actually offered in 2026: source-data/yukon/yt-pha-2026.json (scripts/build-yt-pha.py).
Booklet: source-data/yukon/yt-seasons-2026.json (2026-27 Yukon Hunting Regulations Summary).
Compares, for each species and subzone: general season (any licence holder) with dates / PHA or permit only / none.
Writes the 'lawcheck' block into source-data/yukon/yt-gos-panel.json (run after build-yt-gos.py).
"""
import json,re
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'source-data/yukon'
LAW_URL='https://laws.yukon.ca/cms/images/LEGISLATION/SUBORDINATE/2012/2012-0084/2012-0084_1.pdf'
ARCHIVE=LAW_URL
MO_2025_10='https://laws.yukon.ca/cms/images/LEGISLATION/SUBORDINATE/2025/2025-M010/2025-M010_1.pdf'
PHA=json.load(open(OUT/'yt-pha-2026.json'))
panel=json.load(open(OUT/'yt-gos-panel.json'))
UNITS=panel['wmus']
key=lambda u:tuple(int(x) for x in u.split('-'))

def expand(txt):
  out=set()
  for part in [p.strip() for p in txt.replace('–','-').split(',') if p.strip()]:
    m=re.fullmatch(r'(\d{1,2})-(\d{2}) to (\d{1,2})-(\d{2})',part)
    if m:
      a=(int(m[1]),int(m[2]));b=(int(m[3]),int(m[4]))
      out|={u for u in UNITS if a<=key(u)<=b};continue
    m=re.fullmatch(r'(\d{1,2})-(\d{2})',part)
    if m:
      u=f'{int(m[1])}-{m[2]}'
      if u in UNITS: out.add(u)
      continue
    m=re.fullmatch(r'\d{1,2}',part)
    if m: out|={u for u in UNITS if u.split('-')[0]==part};continue
    raise ValueError(part)
  return out

BEARS='1-15, 1-17 to 1-19, 1-21 to 1-38, 1-40 to 1-52, 1-55 to 1-72, 2-01 to 2-25, 2-29 to 2-93, 3, 4-01, 4-02, 4-04 to 4-50, 4-52, 5, 7, 8, 9, 10, 11'
FUR='1-15, 1-17 to 1-19, 1-21 to 1-72, 2, 3, 4-01, 4-02, 4-04 to 4-50, 4-52, 5, 7, 8, 9, 10, 11'
MOOSE_ANY='1-04, 1-05, 1-12 to 1-15, 1-17 to 1-19, 1-21 to 1-72, 2-01 to 2-55, 2-57, 2-60, 2-61, 2-64 to 2-93, 3, 4-01, 4-02, 4-07 to 4-41, 4-47 to 4-50, 4-52, 5-01 to 5-21, 5-25, 5-27, 5-29, 5-43, 5-44, 5-51, 8-01 to 8-18, 8-21, 8-23 to 8-27, 9-08 to 9-11, 10-04 to 10-32, 11'
# Schedule B Part 1 transcribed from the regulation (item, who may hunt, subzones, dates). kind: general = any person / any resident;
# draw = holder of a permit hunt authorization (PHA) or Wildlife Act permit.  page = PDF page of the consolidation.
LAW=[
 dict(item='2(a)',species='Grizzly Bear',cls='Spring',kind='general',units=BEARS,dates=['Apr 15 – June 21'],page=72),
 dict(item='2(a)',species='Grizzly Bear',cls='Fall',kind='general',units=BEARS,dates=['Aug 1 – Nov 15'],page=72),
 dict(item='3(a)',species='Black Bear',cls='Spring',kind='general',units='1-04, 1-05, 1-12 to 1-15, 1-17 to 1-19, 1-21 to 1-72, 2, 3, 4-01, 4-02, 4-04 to 4-50, 4-52, 5, 7, 8, 9, 10, 11',dates=['Apr 15 – June 21'],page=72),
 dict(item='3(a)',species='Black Bear',cls='Fall',kind='general',units='1-04, 1-05, 1-12 to 1-15, 1-17 to 1-19, 1-21 to 1-72, 2, 3, 4-01, 4-02, 4-04 to 4-50, 4-52, 5, 7, 8, 9, 10, 11',dates=['Aug 1 – Nov 15'],page=72),
 dict(item='4(a)',species='Wolf',cls='',kind='general',units=FUR,dates=['Aug 1 – Mar 31'],page=72),
 dict(item='5(a)',species='Coyote',cls='',kind='general',units=FUR,dates=['Aug 1 – Mar 31'],page=72),
 dict(item='6(a)',species='Wolverine',cls='',kind='general',units=FUR,dates=['Aug 1 – Oct 31'],page=72),
 dict(item='7(a)',species='Thinhorn Sheep',cls='',kind='general',units='2, 4-01, 4-02, 4-04 to 4-45, 4-48 to 4-50, 5-01 to 5-20, 5-21, 5-22 to 5-49, 5-51, 7-01 to 7-12, 7-28, 7-29, 7-33, 8, 10-01 to 10-21, 10-23 to 10-27, 10-29 to 10-32, 11',dates=['Aug 1 – Oct 31'],page=72),
 dict(item='7(b)',species='Thinhorn Sheep',cls='',kind='draw',units='5-50, 7-13 to 7-17, 7-19 to 7-27, 7-30 to 7-32',dates=['Aug 1 – Oct 31'],page=72),
 dict(item='7(c)',species='Thinhorn Sheep',cls='',kind='draw',units='9-03',dates=['Aug 1 – Oct 31'],page=72),
 dict(item='7(d)',species='Thinhorn Sheep',cls='',kind='draw',units='1-25, 1-28',dates=['Aug 1 – Sept 15'],page=72),
 dict(item='8(a)',species='Mountain Goat',cls='',kind='draw',units='7-10 to 7-12, 7-28, 7-34, 7-35, 11-01 to 11-03',dates=['Aug 1 – Oct 31'],page=72),
 dict(item='8(b)',species='Mountain Goat',cls='',kind='general',units='11-04 to 11-24, 11-26 to 11-46',dates=['Aug 1 – Oct 31'],page=72),
 dict(item='9(b)',species='Moose',cls='',kind='general',units=MOOSE_ANY,dates=['Aug 1 – Oct 31'],page=73),
 dict(item='9(c)',species='Moose',cls='',kind='draw',units='5-22 to 5-24, 5-26, 5-28, 5-30 to 5-42, 5-45 to 5-50, 7, 8-19, 8-20, 8-22, 9-01 to 9-07, 10-01 to 10-03',dates=['Aug 1 – Oct 31'],page=73),
 # 9(g): Wildlife Act permit (Mayo threshold hunt), Aug 1 - Oct 31 or as determined by the Minister; M.O. 2025/10 s. 9 opens it Sept 1.
 dict(item='9(g)',species='Moose',cls='',kind='general',units='2-56, 2-58, 2-59, 2-62, 2-63, 4-04 to 4-06',dates=['Sept 1 – Oct 31'],page=73,note='Wildlife Act permit; opens Sept 1 under M.O. 2025/10'),
 dict(item='9(i)',species='Moose',cls='',kind='general',units='4-42 to 4-46',dates=['Aug 1 – Oct 31'],page=73,note='PHA or Wildlife Act permit, or as determined by the Minister'),
 dict(item='10(a)',species='Deer',cls='',kind='draw',units=FUR,dates=['Aug 1 – Nov 30'],page=73),
 dict(item='13(2)(a)(i)',species='Caribou',cls='Porcupine',kind='general',units='1-04, 1-05, 1-12 to 1-15, 1-17 to 1-19, 1-21 to 1-72, 2-01 to 2-15, 2-17, 2-18, 2-22, 2-26, 2-30 to 2-38, 2-42 to 2-44, 2-66 to 2-69',dates=['Aug 1 – Jan 31'],page=74),
 dict(item='13(2)(a)(ii)',species='Caribou',cls='Porcupine',kind='general',units='2-16, 2-23, 2-27, 2-28, 2-39',dates=['Aug 1 – Oct 31'],page=74,note='or as determined by the Minister'),
 dict(item='13(2)(b)(i)',species='Caribou',cls='Woodland',kind='general',units='2-45, 2-52 to 2-65, 2-70 to 2-93, 4-01, 4-02, 4-04 to 4-50, 4-52, 8-01 to 8-11, 8-18 to 8-25, 10-01 to 10-04, 10-10 to 10-16, 10-20 to 10-32, 11-01, 11-19, 11-24 to 11-46',dates=['Aug 1 – Oct 31'],page=74),
 dict(item='13(2)(b)(ii)',species='Caribou',cls='Woodland',kind='draw',units='5-06, 5-07, 5-08, 5-11, 5-13, 5-15 to 5-17, 5-22 to 5-27, 5-29 to 5-48, 5-51, 8-12 to 8-17, 8-26, 8-27',dates=['Aug 1 – Oct 31'],page=74,note='5-06 south of about 62°10′23″ only'),
 dict(item='13(2)(d)',species='Caribou',cls='Hart River',kind='draw',units='2-16, 2-23, 2-25, 2-27 to 2-29, 2-39 to 2-41, 2-46 to 2-51, 2-60, 2-61',dates=['Aug 1 – Oct 31'],page=75,note='or as determined by the Minister'),
 dict(item='13(2)(e)',species='Caribou',cls='Nelchina',kind='draw',units='5-04, 5-05, 5-06',dates=['As determined by the Minister'],page=75,note='5-06 north of about 62°10′23″ only; season and area as determined by the Minister'),
 dict(item='13(2)(b)(iii)',species='Caribou',cls='Woodland',kind='draw',units='10-05 to 10-09, 10-17 to 10-19, 11-02 to 11-18, 11-20 to 11-23',dates=['Aug 1 – Sept 24'],page=74),
]
# Species the law leaves wholly to the Minister (wood bison, elk, Fortymile caribou): no fixed season to compare.
SEASON_PART={'Spring':lambda d:d.startswith('Apr'),'Fall':lambda d:not d.startswith('Apr')}
COMPARE=['Moose','Caribou','Thinhorn Sheep','Mountain Goat','Deer','Black Bear','Grizzly Bear','Wolf','Wolverine','Coyote']

def law_state(sp,part=None):
  st={}
  for r in LAW:
    if r['species']!=sp or (part and r['cls']!=part): continue
    for u in expand(r['units']):
      s=st.setdefault(u,dict(general=set(),draw=set(),items=[],page=r['page']))
      (s['general'] if r['kind']=='general' else s['draw']).update(r['dates']); s['items'].append(r['item'])
  return st
def book_state(sp,part=None):
  st={}
  for r in panel['rows']:
    if r['species']!=sp: continue
    if part and not r['cls'].startswith(part): continue
    if sp=='Caribou' and 'Fortymile' in r['cls']+r['unitsText']: continue  # law: Minister decides
    for u in r['units']:
      s=st.setdefault(u,dict(general=set(),draw=set(),page=r['bookPage'],pdf=r['page']))
      for x in r['seasons']:
        for d in x['dates']:
          (s['draw'] if (x['draw'] or x['permit']) else s['general']).add(d)
  return st

def say(s):
  if not s or (not s['general'] and not s['draw']): return 'No season (closed)'
  g=' and '.join(sorted(s['general'])); d=' and '.join(sorted(s['draw']))
  return ('General season '+g if g else '')+(' · ' if g and d else '')+('PHA / permit only '+d if d else '')
cards=[]
for sp in COMPARE:
  parts=['Spring','Fall'] if sp in ('Black Bear','Grizzly Bear') else [None]
  for part in parts:
    L,B=law_state(sp,part),book_state(sp,part)
    for u in sorted(set(UNITS),key=key):
      if u in panel.get('parkUnits',[]): continue
      l,b=L.get(u),B.get(u)
      lg=l['general'] if l else set(); bg=b['general'] if b else set()
      ld=bool(l and l['draw']); bd=bool(b and b['draw'])
      if lg==bg and (ld==bd or lg): continue   # same general season (draw details only matter when there is no general season)
      if bg and not lg: kind='guide-only'; why='The booklet lists a general season here, but Schedule B of this copy of the law does not.'
      elif lg and not bg: kind='law-only'; why='Schedule B of the law lists a general season here, but the booklet does not' + (' (the booklet has a PHA lottery or permit hunt instead).' if bd else ' (the booklet shows it closed).')
      elif lg and bg: kind='dates'; why='Both list a general season, but the dates differ.'
      else: kind='draw'; why=('The law allows a PHA / permit hunt here, but the booklet shows it closed.' if ld else 'The booklet lists a PHA / permit hunt here that this copy of Schedule B does not.')
      note=[r.get('note') for r in LAW if r['species']==sp and r.get('note') and u in expand(r['units'])]
      if note: why+=' Schedule B adds "'+note[0]+'", so a Minister\'s order may explain it.'
      cards.append(dict(species=sp,cls=part or '',unit=u,kind=kind,guide=say(b),law=say(l),why=why,
        openGeneral=bool(lg),guidePage=(b or {}).get('pdf'),lawPage=(l or {}).get('page') or (72 if sp not in ('Moose','Deer','Caribou') else 73 if sp!='Caribou' else 74),
        items=(l or {}).get('items',[])))
# Later orders read from the archive (laws.yukon.ca SUBORDINATE 2025-2026 captures; only Wildlife Act ones kept).
# M.O. 2026/39 (scanned PDF, read by eye): "The season for hunting moose in GMS 2-56, 2-58, 2-59, 2-62, 2-63 and 4-04 to 4-06 under
# paragraph 9(g) of Schedule B of the Wildlife Regulation is closed", Sept 16, 2026 - Mar 31, 2027. Citing 9(g) for those subzones shows
# 9(g) was amended after 2020 to make them a threshold hunt (as the booklet says), so the 'dates' cards for them are explained.
MAYO=['2-56','2-58','2-59','2-62','2-63','4-04','4-05','4-06']
ORDERS=[dict(id='M.O. 2026/39',title='Moose Hunting Season Closure Order — Mayo',species='Moose',units=MAYO,
  effective='Sept 16, 2026',until='Mar 31, 2027',closedFrom='Sept 16',
  text='Moose season closed early in GMS 2-56, 2-58, 2-59, 2-62, 2-63 and 4-04 to 4-06 (Mayo threshold hunt), September 16, 2026 to March 31, 2027.',
  url='https://web.archive.org/web/2026/https://laws.yukon.ca/cms/images/LEGISLATION/SUBORDINATE/2026/2026-0039M/2026-0039M_1.pdf',
  official='https://laws.yukon.ca/cms/images/LEGISLATION/SUBORDINATE/2026/2026-0039M/2026-0039M_1.pdf')]
cards=[c for c in cards if not (c['species']=='Moose' and c['unit'] in MAYO and c['kind']=='dates')]
# The law allows a PHA hunt in many subzones where no PHA is offered: M.O. 2025/10 sets the number of PHAs per area (several are 0,
# e.g. moose 7-23, 7-30 to 7-36, 9-03; goat 7-10 to 7-12, 7-28, 11-01 to 11-03; Finlayson caribou), and the 2026 PHA data sheet lists
# every hunt actually offered. Where the booklet shows the subzone closed and no 2026 PHA hunt covers it, booklet and law agree in practice.
offered={}
for h in PHA['hunts']: offered.setdefault(h['species'],set()).update(h['units'])
explained=[]
keep=[]
for c in cards:
  if c['kind']=='draw' and c['guide'].startswith('No season') and c['unit'] not in offered.get(c['species'],set()):
    explained.append(dict(species=c['species'],unit=c['unit'],why='The law allows a PHA hunt here, but no PHA is issued for it in 2026 (M.O. 2025/10 and the 2026 PHA data sheet), so it is closed, as the booklet says.'))
  else: keep.append(c)
cards=keep
# Booklet p. 31 (PDF 35): the Nelchina threshold hunt permit is "auto-issued with the purchase of a caribou seal", which is the
# Wildlife Act permit 13(2)(e) asks for, so the booklet's season (Dec 1 - Mar 31 or until the threshold) fits the law.
# Booklet pp. 31 and 47: 2-16, 2-23, 2-27, 2-28, 2-39 close to caribou after Oct 31 unless Porcupine caribou are in the area and the
# season is extended; Schedule B 13(2)(a)(ii) is Aug 1 - Oct 31 "or as determined by the Minister". Both say the same thing.
EXPLAIN={('Caribou','5-04'):'NEL',('Caribou','5-05'):'NEL',**{('Caribou',u):'PORC' for u in ('2-16','2-23','2-27','2-28','2-39')}}
WHY={'NEL':'Nelchina threshold hunt: the law needs a Wildlife Act permit, and the booklet (p. 31) says that permit is issued automatically with your caribou seal. Check the threshold at yukon.ca/threshold-hunts.',
     'PORC':'After Oct 31 these subzones are closed unless Porcupine caribou are in the area and the season is extended (law: "or as determined by the Minister"; booklet pp. 31 and 47). Check with Environment Yukon before hunting after Oct 31.'}
explained+=[dict(species=c['species'],unit=c['unit'],why=WHY[EXPLAIN[(c['species'],c['unit'])]]) for c in cards if (c['species'],c['unit']) in EXPLAIN]
cards=[c for c in cards if (c['species'],c['unit']) not in EXPLAIN]
panel['lawcheck']=dict(orders=ORDERS,ordersChecked='Also read: the Wildlife Adaptive Management (General) Order (2025), M.O. 2025/10, which sets how many PHAs are issued in each area (several are 0) and opens Mayo moose on Sept 1, and every 2025–2026 Wildlife Act order we could find.',law=ARCHIVE,official=LAW_URL,lawName='Wildlife Regulation (O.I.C. 2012/084), Schedule B',
  adaptive=dict(id='M.O. 2025/10',title='Wildlife Adaptive Management (General) Order (2025)',url=MO_2025_10),explained=explained,
  consolidatedTo='O.I.C. 2023/41',captured='2026-12-21',cards=cards,
  notCompared=['Wood Bison','Elk','Fortymile caribou'],
  notComparedWhy='The law leaves these seasons to the Minister ("as determined by the Minister"), so there is nothing fixed to compare.')
# Per-zone counts for each species, using the same shading rule as the map (yt-open-seasons.js unitStatus): a general season = open,
# else a permit (no lottery) = permit, else PHA lottery only = draw; a law-only general season is shaded open (with its warning card).
def unit_status(sp):
  out={};rank={'open':3,'permit':2,'draw':1}
  for r in panel['rows']:
    if r['species']!=sp or not r['seasons']: continue
    k='open' if any(not x['draw'] and not x['permit'] for x in r['seasons']) else 'permit' if any(x['permit'] and not x['draw'] for x in r['seasons']) else 'draw'
    for u in r['units']:
      if u not in out or rank[k]>rank[out[u]]: out[u]=k
  for c in panel['lawcheck']['cards']:
    if c['species']==sp and c['kind']=='law-only' and c.get('openGeneral'): out[c['unit']]='open'
  return out
ST={sp:unit_status(sp) for sp in panel['species']}
for z in panel['zones']:
  z['counts']={}
  for sp in panel['species']:
    c={'open':0,'permit':0,'draw':0,'closed':0}
    for u in z['units']: c[ST[sp].get(u,'closed')]+=1
    z['counts'][sp]=c
panel['pha']=PHA  # 2026 PHA hunts and draw statistics (scripts/build-yt-pha.py)
(OUT/'yt-gos-panel.json').write_text(json.dumps(panel,separators=(',',':')))
from collections import Counter
print(len(cards),'cards',Counter(c['kind'] for c in cards),Counter(c['species']+' '+c['cls'] for c in cards))
