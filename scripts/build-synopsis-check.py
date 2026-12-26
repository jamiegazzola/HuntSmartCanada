#!/usr/bin/env python3
"""Synopsis vs Hunting Regulation mismatches -> warning-card data for the local GOS preview, and a by-region list.

Reads source-data/bc-harvest/synopsis-law-audit.json (scripts/audit-synopsis-vs-law.py).
Writes source-data/bc-harvest/synopsis-check-cards.json and docs/synopsis-vs-law-mismatches.md.
"""
import json,re
from collections import defaultdict
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
REGIONS={'1':'Vancouver Island','2':'Lower Mainland','3':'Thompson','4':'Kootenay','5':'Cariboo','6':'Skeena','7A':'Omineca','7B':'Peace','8':'Okanagan'}
CLASS={'Bulls+':'Antler-restricted bulls (Haines Highway area)'}
SYN_ONLY='The 2026–2028 synopsis lists this season, but the Hunting Regulation (current to Dec 15, 2026) does not. The regulation may change, or the synopsis may be wrong. Confirm with FrontCounter BC before hunting.'
LAW_ONLY='The Hunting Regulation (current to Dec 15, 2026) lists this season, but the 2026–2028 synopsis does not. The regulation may change, or the synopsis may be wrong. Confirm with FrontCounter BC before hunting.'
DIFFER='The 2026–2028 synopsis and the Hunting Regulation (current to Dec 15, 2026) do not agree on this season. The regulation may change, or the synopsis may be wrong. Confirm with FrontCounter BC before hunting.'
# Plain-language reasons (for people new to hunting). The legal references stay in the bclaws link.
N346='In 3-46 the booklet says Dec 11 – 20 is bow only and adds a youth hunt in November. The law allows any legal weapon Dec 11 – 20 and has no November hunt in 3-46.'
HAINES='The booklet limits which bulls you can take near the Haines Highway. The law has no such limit and already allows any bull Aug 23 – Oct 31.'
NOTES={
 ('3-46','dates'):N346,('3-46','synopsis-only'):N346,
 ('2-16','method'):'The booklet says bow only on Bowen and Texada Islands. The law has the same dates but no bow-only limit.',
 ('6-28','synopsis-only'):HAINES,('6-29','synopsis-only'):HAINES,
}

def unit_key(u):
  a,b=u.split('-');return int(a),int(b)

def ranges(units):
  units=sorted(set(units),key=unit_key);out=[];run=[]
  for u in units:
    if run and unit_key(u)[0]==unit_key(run[-1])[0] and unit_key(u)[1]==unit_key(run[-1])[1]+1:run.append(u)
    else:
      if run:out.append(run)
      run=[u]
  if run:out.append(run)
  return ', '.join(r[0] if len(r)==1 else r[0]+' to '+r[-1] for r in out)

MONTHS=['Apr','May','June','July','Aug','Sept','Oct','Nov','Dec','Jan','Feb','Mar']
def season_order(p):
  m=re.match(r'(\w+) (\d+)',p)
  return (MONTHS.index(m[1]),int(m[2])) if m and m[1] in MONTHS else (99,0)
def strip_cls(text,cls):
  # "3 Point Bulls Sept 1 – Oct 31; ..." -> "Sept 1 – Oct 31; ...", in season order
  if text=='No season':return text
  return '; '.join(sorted((re.sub('^'+re.escape(cls)+r'\s+','',p.strip()) for p in text.split(';')),key=season_order))
SPECIES={'Elk':'Rocky Mountain Elk'}
# Plain reason for each mismatch, from the regulation text (Part 1 rows in current-regulation-reference.json; Part 2 from bclaws).
WHY={
 ('California Quail','Any'):'The booklet lists quail in all of Region 1, but the law only lists units 1-1 to 1-5.',
 ('Coyote','Any'):'The booklet lists coyote up to unit 3-44, but the law stops at 3-40.',
 ('Cougar','Any'):'The booklet includes 4-32, but the law lists every Region 4 unit except 4-32.',
 ('Elk','3 Point Bulls'):'The booklet lists this hunt in 7-32, 7-33 and 7-34, but the law leaves these units out of its list for this elk hunt.',
 ('Elk','Antlerless'):'The booklet lists this hunt in 7-32, 7-33 and 7-34, but the law leaves these units out of its list for this elk hunt.',
 ('Black Bear','Any'):'The booklet says the spring bear season ends June 30. The law says June 20.',
}
R5DEER=dict(kind='class',species='Mule Deer (Black-tailed)',cls='Bucks',method='',
 synopsis='Any buck Sept 10 – Nov 30',
 law='4 point or better only: Sept 10 – 30, Nov 1 – 10, Nov 21 – 30 · any buck: Oct 1 – 31, Nov 11 – 20',
 why='The booklet says any buck Sept 10 – Nov 30. But the law says that across Region 5, a buck must have at least 4 points on one antler on Sept 10 – 30, Nov 1 – 10 and Nov 21 – 30. HuntSmart follows the stricter rule.',
 note='',synopsisPage=3,lawRef='Schedule 5 · item 3.1, Part 2 s.9(5)',region5Deer=True)
def why_for(i,kind,syn,law,note):
  w=WHY.get((i['species'],i['cls']))
  if w:return w
  if note:return note
  if kind=='synopsis-only':return 'The booklet lists this hunt here, but the law does not.'
  if kind=='law-only':return 'The law lists this hunt here, but the booklet does not.'
  return 'The booklet and the law give different dates.'  # the app's elk label; every GOS elk season is Rocky Mountain elk

def main():
  a=json.loads((ROOT/'source-data/bc-harvest/synopsis-law-audit.json').read_text())
  cards=defaultdict(list);groups=defaultdict(list)
  for i in a['issues']:
    kind=i['kind'];cls=CLASS.get(i['cls'],i['cls'])
    method='' if i['method']=='General' else i['method']
    warning={'synopsis-only':SYN_ONLY,'law-only':LAW_ONLY}.get(kind,DIFFER)
    syn=strip_cls(i['synopsis'],i['cls']);law=strip_cls(i['law'],i['cls'])
    note=NOTES.get((i['unit'],kind),'')
    page=next((r['page'] for r in i['synopsis_rows'] if r.get('page')),None)
    law_ref=', '.join('item '+x if x!='Part 2' else 'Part 2' for x in i['law_items']) if i['law_items'] else ''
    sch=i['law_url'].split('#Schedule')[-1] if '#Schedule' in i['law_url'] else i['unit'].split('-')[0]
    why=why_for(i,kind,syn,law,note)
    if why==note:note=''
    card=dict(kind=kind,species=i['species'],cls=cls,method=method,synopsis=syn,law=law,warning=warning,why=why,note=note,
      synopsisUrl=i['synopsis_url'],synopsisPage=page,lawUrl=i['law_url'],lawRef=('Schedule '+sch+(' · '+law_ref if law_ref else '')),
      region5Deer=i['region5_deer'])
    cards[i['unit']].append(card)
    groups[(i['region'],SPECIES.get(i['species'],i['species']),cls,method,kind,syn,law,why)].append(i['unit'])
  for u in ('5-7','5-8','5-9'):
    c=dict(R5DEER,warning=DIFFER,synopsisUrl=a['synopsis']['5']+'#page=3',lawUrl=a['law_url'].split('#')[0]+'#Schedule5')
    cards[u].append(c)
    groups[('5',c['species'],c['cls'],'','class',c['synopsis'],c['law'],c['why'])].append(u)
  out=dict(lawCurrent='Hunting Regulation, B.C. Reg. 190/84, current to December 15, 2026',lawUrl=a['law_url'],
    synopsis='2026–2028 Hunting & Trapping Regulations Synopsis',synopsisPdfs=a['synopsis'],
    frontCounter='https://www.frontcounterbc.gov.bc.ca/',
    corrections='https://www2.gov.bc.ca/gov/content/sports-culture/recreation/fishing-hunting/hunting/regulations-synopsis/regulation-synopsis-corrections-and-updates',
    units=dict(sorted(cards.items(),key=lambda kv:unit_key(kv[0]))))
  (ROOT/'source-data/bc-harvest/synopsis-check-cards.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n')

  kinds={'synopsis-only':'Synopsis only','law-only':'Law only','dates':'Dates differ','method':'Method differs','class':'Rule differs'}
  lines=['# Synopsis vs Hunting Regulation: every GOS mismatch','',
    'Compared: every species, class and season, unit by unit. Sources: the 2026–2028 regional synopsis PDFs and the Hunting Regulation (B.C. Reg. 190/84), Schedules 1–8, Part 1 and Part 2, current to December 15, 2026 ([bclaws]('+a['law_url']+')).','',
    'Rules in the app: if both sources agree, the season shows normally. If only one lists a season, or they differ, the season shows with a warning card that links both sources. No legal season was removed.','',
    'Produced by `scripts/audit-synopsis-vs-law.py` and `scripts/build-synopsis-check.py`.','']
  total=0
  for rg in REGIONS:
    rows=[(k,v) for k,v in groups.items() if k[0]==rg]
    if not rows:continue
    lines+=['## Region '+rg+' · '+REGIONS[rg],'','| Unit | Species | Class | Type | Synopsis says | Law says | Why |','|---|---|---|---|---|---|---|']
    for (r,sp,cls,method,kind,syn,law,why),us in sorted(rows,key=lambda kv:(unit_key(sorted(kv[1],key=unit_key)[0]),kv[0][1])):
      total+=len(us)
      c=cls+(' · '+method if method else '')
      lines.append('| '+ranges(us)+' | '+sp+' | '+c+' | '+kinds[kind]+' | '+syn+' | '+law+' | '+why+' |')
    lines.append('')
  lines+=['Total: '+str(total)+' unit-level mismatches.','']
  (ROOT/'docs/synopsis-vs-law-mismatches.md').write_text('\n'.join(lines))
  print(total,'unit mismatches;',len(groups),'list rows;',len(cards),'units with warning cards')

if __name__=='__main__':main()
