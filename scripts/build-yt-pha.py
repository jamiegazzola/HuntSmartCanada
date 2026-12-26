#!/usr/bin/env python3
"""Yukon Permit Hunt Authorization (PHA) lottery, 2026, for the Hunt Map (local preview).

Inputs (Government of Yukon, Environment; downloaded by the user from yukon.ca on 2026-12-21, cached in
~/Library/Caches/HuntSmart/gos-sources/yukon/user-2026-12-21/):
  env-2026-permit-hunt-authorization-data-sheet.pdf   hunt codes, subzones, season, authorizations available
  env-2026-pha-stats-{moose_0,sheep,caribou,goat,deer,elk}.pdf
      applicants and permits awarded by number of years applied; applications and permits by hunt code
Output: source-data/yukon/yt-pha-2026.json

The hunt table is transcribed from the data sheet (37 hunts); the statistics are parsed from the PDF text and cross-checked
(permits per hunt code must equal the data sheet). Yukon's draw is weighted: each applicant's weight is (years applied)^7,
so the share of applicants who drew at each "years applied" level is the useful odds figure.
"""
import json,re,hashlib
from pathlib import Path
import fitz
ROOT=Path(__file__).resolve().parents[1]
SRC=Path.home()/'Library/Caches/HuntSmart/gos-sources/yukon/user-2026-12-21'
OUT=ROOT/'source-data/yukon'
UNITS=json.load(open(OUT/'yt-gos-panel.json'))['wmus']
key=lambda u:tuple(int(x) for x in u.split('-'))
SHEET='https://yukon.ca/sites/default/files/env/env-2026-permit-hunt-authorization-data-sheet.pdf'
STATS='https://yukon.ca/sites/default/files/env/env-2026-pha-stats-{}.pdf'

def expand(txt):
  """'7-13 to 7-21 and 7-24 to 7-27', 'GMZ's 2,3,4 (except 4-03 and 4-51)', '1-25 (portion)' -> subzones."""
  t=txt.replace('–','-').replace(' and ',', ').replace("GMZ’s",'').replace("GMZ's",'')
  partial='portion' in t
  exc=set()
  m=re.search(r'\(except ([^)]*)\)',t)
  if m: exc=expand(m[1])[0]; t=t.replace(m[0],'')
  t=re.sub(r'\((portion|bow hunting only)\)','',t)
  out=set()
  for part in [p.strip() for p in t.split(',') if p.strip()]:
    m=re.fullmatch(r'(\d{1,2})-(\d{2}) to (\d{1,2})-(\d{2})',part)
    if m: a=(int(m[1]),int(m[2]));b=(int(m[3]),int(m[4]));out|={u for u in UNITS if a<=key(u)<=b};continue
    m=re.fullmatch(r'(\d{1,2})-(\d{2})',part)
    if m:
      u=f'{int(m[1])}-{m[2]}'
      if u in UNITS: out.add(u)
      continue
    if re.fullmatch(r'\d{1,2}',part): out|={u for u in UNITS if u.split('-')[0]==part};continue
    raise ValueError(part)
  return out-exc,partial

# Data sheet, transcribed: species, code, subzones as printed, season, authorizations available, notes.
H=[('Thinhorn Sheep','SH 102','7-22','Aug 1 – Oct 31',22,''),('Thinhorn Sheep','SH 103','7-23','Aug 1 – Oct 31',7,''),
 ('Thinhorn Sheep','SH 105','7-27','Aug 1 – Oct 31',2,''),('Thinhorn Sheep','SH 108','7-32','Aug 1 – Oct 31',7,''),
 ('Thinhorn Sheep','SH 109','9-03 (bow hunting only)','Aug 1 – Oct 31',10,'Bow hunting only'),
 ('Thinhorn Sheep','SH 110','1-25 (portion), 1-28','Aug 1 – Sept 15',2,'Except Mt. Dennis (Richardson management unit)'),
 ('Thinhorn Sheep','SH 112','5-50','Aug 1 – Oct 31',6,'Pilot Mountain management unit'),('Thinhorn Sheep','SH 113','7-14','Aug 1 – Oct 31',15,''),
 ('Thinhorn Sheep','SH 114','7-16','Aug 1 – Oct 31',15,''),('Thinhorn Sheep','SH 115','7-13','Aug 1 – Oct 31',4,''),
 ('Thinhorn Sheep','SH 116','7-17','Aug 1 – Oct 31',7,''),('Thinhorn Sheep','SH 117','7-20','Aug 1 – Oct 31',7,''),
 ('Thinhorn Sheep','SH 118','7-21, 7-26','Aug 1 – Oct 31',2,''),('Thinhorn Sheep','SH 119','7-24, 7-25','Aug 1 – Oct 31',12,''),
 ('Thinhorn Sheep','SH 120','7-30, 7-31','Aug 1 – Oct 31',16,''),
 ('Thinhorn Sheep','KS 111','6-04 (portion), 6-06 (portion), 6-07 (portion), 6-08 (portion)','Aug 1 – Oct 31',1,'Kluane Wildlife Sanctuary sheep (Special Sheep Guiding Opportunity Area)'),
 ('Mountain Goat','GO 201','7-34','Aug 1 – Oct 31',1,''),('Mountain Goat','GO 202','7-35','Aug 1 – Oct 31',2,''),
 ('Moose','MO 301','7-01, 7-02, 7-04, 7-05, 7-06','Aug 1 – Oct 31',8,''),('Moose','MO 302','7-03','Aug 1 – Oct 31',2,''),
 ('Moose','MO 303','7-07 to 7-12','Aug 1 – Oct 31',5,''),('Moose','MO 304','7-13 to 7-21 and 7-24 to 7-27','Aug 1 – Oct 31',3,''),
 ('Moose','MO 304-P','7-13 to 7-17, 7-20 and 7-24 to 7-27','Aug 1 – Oct 31',4,''),('Moose','MO 305-P','7-22, 7-28, 7-29','Aug 1 – Oct 31',4,''),
 ('Moose','MO 306','9-01, 9-02 and 9-04 to 9-07','Aug 1 – Oct 31',4,''),('Moose','MO 306-P','9-01, 9-02 and 9-05 to 9-07','Aug 1 – Oct 31',4,''),
 ('Moose','MO 307','5-30, 5-33, 5-35, 5-40, 5-42, 5-45 to 5-47','Aug 1 – Oct 31',10,''),('Moose','MO 308','5-36 to 5-39','Aug 1 – Oct 31',4,''),
 ('Moose','MO 309','5-41','Aug 1 – Oct 31',1,''),('Moose','MO 310','5-28, 5-31, 5-32, 5-34','Aug 1 – Oct 31',3,''),
 ('Moose','MO 311','8-19, 8-20, 8-22, 10-01 to 10-03','Aug 1 – Oct 31',10,''),('Moose','MO 312','5-48, 5-49, 5-50','Aug 1 – Oct 31',24,''),
 ('Caribou','CA 401','5-11, 5-13, and 5-22 to 5-26','Aug 1 – Oct 31',12,'Klaza herd'),('Caribou','CA 404','5-27 and 5-29 to 5-41','Aug 1 – Oct 31',24,'Aishihik herd'),
 ('Caribou','CA 405','5-42 to 5-48','Aug 1 – Oct 31',8,'Aishihik herd'),
 ('Deer','DE 602','1-15, 1-17 to 1-19, 1-21 to 1-72, 2, 3, 4 (except 4-03 and 4-51), 5, 7, 8, 9, 10, 11','Aug 1 – Nov 30',4,'Youth 14–15 years'),
 ('Deer','DE 603','5, 7, 8, 9','Aug 1 – Nov 30',10,''),
 ('Deer','DE 604','1-15, 1-17 to 1-19, 1-21 to 1-72, 2, 3, 4 (except 4-03 and 4-51), 10, 11','Aug 1 – Nov 30',6,''),
 ('Elk','EL 23','5-47, 5-50 (portion), 7-02 (portion), 7-04 (portion), 7-05 (portion), 7-13, 7-14 (portion), 7-15, 7-18, 8-04 (portion)','Sept 1 – Mar 31',4,'Takhini herd'),
 ('Elk','EL 24','5-47, 5-50 (portion), 7-02 (portion), 7-04 (portion), 7-05 (portion), 7-13, 7-14 (portion), 7-15, 7-18, 8-04 (portion)','Sept 1 – Mar 31',8,'Takhini herd · Wildlife Act permits (adaptive)'),
]
FILES={'Moose':'moose_0','Thinhorn Sheep':'sheep','Caribou':'caribou','Mountain Goat':'goat','Deer':'deer','Elk':'elk'}
norm=lambda c:re.sub(r'\s+','',c).upper()
stats={};by_code={}
for sp,f in FILES.items():
  p=SRC/f'env-2026-pha-stats-{f}.pdf'
  t=' '.join(''.join(pg.get_text() for pg in fitz.open(p)).split())
  head=t.split('Total')[0].split('Permits awarded')[1]
  years=[dict(years=float(a),applicants=int(b),awarded=int(c),note='Youth' if y else '') for a,b,c,y in re.findall(r'(\d+(?:\.5)?) (\d+) (\d+)( \(Youth\))?',head)]
  tot=re.search(r'Total (\d+) (\d+)',t)
  wo=re.search(r'There were (\d+) applications for \w+ for weighting only',t)
  codes=re.findall(r'\b((?:SH|GO|MO|CA|DE|EL) ?\d+(?:-P)?)(?: \((?:adaptive)\))? (\d+|Closed) (\d+|Closed)',t)
  for c,a,n in codes:
    if a!='Closed': by_code[norm(c)]=dict(applications=int(a),permits=int(n))
  # Deer: the 4 youth permits (DE 602) are printed in the 4-years row but left out of the total.
  assert sum(y['applicants'] for y in years)==int(tot[1]) and sum(y['awarded'] for y in years if not y['note'])==int(tot[2]),(sp,tot)
  stats[sp]=dict(years=years,applicants=int(tot[1]),awarded=int(tot[2]),weightingOnly=int(wo[1]) if wo else None,
    jointRule='Joint applications are not accepted.' if 'not accepted' in t else 'Joint applications count as two applicants; weight = (average years applied)^7.',
    url=STATS.format(f),sha256=hashlib.sha256(p.read_bytes()).hexdigest())
hunts=[]
for sp,code,txt,season,n,note in H:
  units,partial=expand(txt)
  s=by_code.get(norm(code))
  if s: assert s['permits']==n,(code,s,n)
  hunts.append(dict(code=code,species=sp,unitsText=txt.replace('-','–'),units=sorted(units,key=key),partial=partial,season=season,
    permits=n,applications=s['applications'] if s else None,note=note,bow='bow' in txt))
missing=[h['code'] for h in hunts if h['applications'] is None]
out=dict(year=2026,deadline='May 14, 2026, 4 pm',sheet=SHEET,sheetSha256=hashlib.sha256((SRC/'env-2026-permit-hunt-authorization-data-sheet.pdf').read_bytes()).hexdigest(),
  weighting='Each applicant\'s chance is weighted by (years applied) to the power of 7, so long-time applicants are far more likely to draw.',
  hunts=hunts,stats=stats,noApplicationData=missing)
(OUT/'yt-pha-2026.json').write_text(json.dumps(out,separators=(',',':'),ensure_ascii=False))
print(len(hunts),'hunts',sum(h['permits'] for h in hunts),'permits; no application count for',missing)
for sp,s in stats.items(): print(f"  {sp}: {s['applicants']} applicants, {s['awarded']} awarded, {len(s['years'])} year levels")
