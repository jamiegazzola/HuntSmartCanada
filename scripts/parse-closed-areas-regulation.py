"""Parse the Closed Areas Regulation (B.C. Reg. 76/84) schedules.
Source: live bclaws consolidation (current to Dec 15, 2026; last amended July 1, 2026 by B.C. Reg. 97/2026),
fetched 2026-12-21 into gos-sources/bclaws-2026-12-21. The earlier run used Internet Archive copies
(consolidation current to Nov 25, 2025) because bclaws returned 502 on 2026-12-20; those stay in gos-sources/wayback.
Writes source-data/bc-harvest/gos-zone-pilot/closed-areas-regulation.json"""
import re,html,json,hashlib
from pathlib import Path
D=Path.home()/'Library/Caches/HuntSmart/gos-sources/bclaws-2026-12-21'
out=Path(__file__).resolve().parent.parent/'source-data/bc-harvest/gos-zone-pilot/closed-areas-regulation.json'
SCHED={'76_84_02':('1','No shooting, hunting or trapping','No hunting'),'76_84_03':('2','Seasonal no shooting, hunting or trapping','No hunting'),
 '76_84_04':('3','No shooting or hunting','No hunting'),'76_84_05':('4','Seasonal no shooting or hunting','No hunting'),
 '76_84_06':('5','No shooting','No shooting'),'76_84_07':('6','Seasonal no shooting','No shooting'),'76_84_08':('7','No hunting','No hunting'),
 '76_84_09':('8','Seasonal no hunting','No hunting'),'76_84_10':('8.1','No hunting or trapping','No hunting'),
 '76_84_11':('9','Firearms using shot only','Weapon restriction'),'76_84_12':('10','Firearms using shot only (seasonal)','Weapon restriction')}
# Files that hold more than one schedule: schedule -> (kind, category)
SUB={'5.1':('No shooting (specified Crown land)','No shooting'),'11':('Prohibited discharge — rifles','Weapon restriction'),'13':('Non-toxic shot only','Weapon restriction')}
def text(s):return ' '.join(html.unescape(re.sub(r'<[^>]+>',' ',s)).split())
rows=[]
for fid,(sch,kind,cat) in SCHED.items():
  h=(D/(fid+'.html')).read_text(errors='ignore')
  cur=re.search(r'current to ([A-Z][a-z]+ \d+, \d{4})',text(h))[1]
  anchors=[(a.start(),a[1]) for a in re.finditer(r'<a name="Schedule([\d.]+)"></a>',h)]
  for m in re.finditer(r'(?s)<div class="section">(.*?)</div>',h):
    here=[n for pos,n in anchors if pos<m.start()]
    sch_here=here[-1] if here else sch
    kind_here,cat_here=SUB.get(sch_here,(kind,cat)) if sch_here!=sch else (kind,cat)
    blk=m[1];head=re.search(r'(?s)<h4>(.*?)</h4>',blk);num=re.search(r'secnumholder"><b>([\d.]+)</b>',blk)
    t=text(re.sub(r'(?s)<h4>.*?</h4>','',blk))
    if not num:continue
    t=re.sub(r'^[\d.]+\s+','',t)
    if t.startswith('Repealed') or (head and text(head[1])=='Definition'):continue
    t=re.sub(r'\[(?:en|am|rep)\. B\.C\. Reg[^\]]*\]','',t).strip()
    mus=sorted(set(re.findall(r'M\.U\.s? ?(\d-\d{1,2})',t)+[x for a,b in re.findall(r'M\.U\.s (\d-\d{1,2}) (?:and|to) (\d-\d{1,2})',t) for x in (a,b)]))
    rows.append(dict(schedule=sch_here,section=num[1],name=text(head[1]) if head else '',kind=kind_here,category=cat_here,mus=mus,text=t,current=cur,
      url=f'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/{fid}#section{num[1]}',archive=fid,id=hashlib.sha256(t.encode()).hexdigest()[:12]))
out.write_text(json.dumps(rows,indent=1,ensure_ascii=False))
from collections import Counter
print(len(rows),Counter(r['schedule'] for r in rows))
