#!/usr/bin/env python3
"""Alberta 'Booklet vs law': 2026 Alberta Guide season tables vs Wildlife Regulation Schedule 15.

Inputs:  source-data/alberta-harvest/ab-seasons-2026.json  (scripts/parse-alberta-seasons.py)
         source-data/alberta-harvest/ab-law-schedule15.json (scripts/parse-alberta-law.py)
Outputs: source-data/alberta-harvest/ab-lawcheck.json and docs/alberta-guide-vs-law-mismatches.md

Same rules as BC (user decision): agree -> normal; guide-only -> show with warning; law-only -> keep, with warning;
dates/class/draw differ -> show both with the warning. Never remove a legal season.
The law copy is current to June 11, 2025, so its Wed-Sat style dates are for the 2025 calendar. A difference of exactly one day
earlier in the 2026 guide (the same weekday a year later) is treated as agreeing.
"""
import json,re,datetime
from pathlib import Path
from collections import defaultdict
ROOT=Path(__file__).resolve().parents[1]
H=ROOT/'source-data/alberta-harvest'
GUIDE=json.loads((H/'ab-seasons-2026.json').read_text())
LAW=json.loads((H/'ab-law-schedule15.json').read_text())
PANEL=json.loads((H/'ab-gos-panel.json').read_text())
MAPU=set(PANEL['wmus'])
GUIDE_URL='https://albertaregulations.ca/2026-Alberta-Hunting-Regulations.pdf'
LAW_URL=LAW['source']
MI={'Aug':8,'Sept':9,'Oct':10,'Nov':11,'Dec':12,'Jan':1,'Feb':2,'Mar':3,'Apr':4,'May':5,'June':6}

def doy(lbl):
  m,d=lbl.split();m=MI[m];d=int(d)
  y=2025 if m>=4 else 2026  # season year Apr 2025 - Mar 2026 (Feb 28 anchor)
  if m==2 and d==29:d=28
  return (datetime.date(y,m,d)-datetime.date(2025,4,1)).days
def fmt(a,b):
  return a+' – '+(b.split()[1] if a.split()[0]==b.split()[0] else b)

def sexes(sp,t):
  t=t.lower()
  if sp in('Black Bear','Cougar'):return ['any']
  if sp=='Bighorn Sheep':return ['non-resident' if 'non-resident' in t else 'resident']
  if 'calf' in t:return ['antlerless']
  if 'antlerless' in t and 'antlered' in t:return ['antlered','antlerless']
  if 'antlerless' in t:return ['antlerless']
  return ['antlered']
def pts_guide(t):
  m=re.search(r'(\d)-point',t);return int(m[1]) if m else 0

def lawfn(table):
  out={}
  for n,t in LAW['footnotes'].get(table,{}).items():
    if 'three-point' in t:out[int(n)]=3
    if 'six-point' in t:out[int(n)]=6
  return out

def windows(rows,src):
  """{(species,unit,cls): [ (method,start,end,draw,pts,label) ]} plus page refs"""
  W=defaultdict(list);P={}
  for r in rows:
    sp=r['species']
    if sp not in('White-tailed Deer','Mule Deer','Moose','Elk','Black Bear','Cougar','Bighorn Sheep'):continue
    if 'Class 2 sheep' in r['type']:continue  # class 2 sheep areas are not WMUs; law Table 4 items 8-10 are not compared
    ptf=lawfn(r.get('table','')) if src=='law' else {}
    for method in('archery','general'):
      for s in r[method]:
        if s.get('closed') or not s['dates']:continue
        pts=pts_guide(r['type']) if src=='guide' else s['pts'] if 'pts' in s else max([ptf.get(n,0) for n in (s.get('fn') or [])]+[0])
        for a,b in s['dates']:
          for c in sexes(sp,r['type']):
            if sp=='Black Bear':c='spring' if MI[a.split()[0]] in(4,5,6) else 'fall'
            for u in r['units']:
              if u not in MAPU:continue
              W[(sp,u,c)].append((method,doy(a),doy(b),bool(s['draw']),pts if c=='antlered' else 0,fmt(a,b)))
              P[(sp,u,c)]=r['page']
  return W,P

def describe(ws):
  if not ws:return 'No season'
  out=[]
  for m in('archery','general'):
    x=sorted([w for w in ws if w[0]==m],key=lambda w:w[1])
    if not x:continue
    seen=[];[seen.append(w) for w in x if w not in seen]
    draw=[w for w in seen if w[3]];gen=[w for w in seen if not w[3]]
    for grp,tag in((gen,''),(draw,' (draw only)')):
      if not grp:continue
      p=('Archery only: ' if m=='archery' else 'General: ')+', '.join(w[5] for w in grp)+tag
      pts={w[4] for w in grp if w[4]}
      if pts:p+=' · '+'/'.join(str(x) for x in sorted(pts))+'-point or larger'
      out.append(p)
  return ' · '.join(out)

def merge(ws):
  """Join back-to-back blocks (Nov 1-30, Dec 1-31 ... = Nov 1 - Feb 28) with the same method, draw and point rule."""
  out=[]
  for w in sorted(set(ws),key=lambda w:(w[0],w[3],w[4],w[1])):
    if out and out[-1][0]==w[0] and out[-1][3]==w[3] and out[-1][4]==w[4] and w[1]<=out[-1][2]+1:
      p=out[-1];out[-1]=(p[0],p[1],max(p[2],w[2]),p[3],p[4],p[5])
    else:out.append(w)
  return out
def near(g,l):
  """Same date, or the same weekday one year later: one day earlier, or six days later in the week after Labour Day."""
  d=g-l
  return d in(0,-1) or (d==6 and 149<=l<=161)  # Aug 28 - Sept 9: Labour Day weekend / the week after
def same(g,l):
  """Exact or calendar-shift match; returns (ok, kind)"""
  g=sorted(merge(g),key=lambda w:(w[0],w[1]));l=sorted(merge(l),key=lambda w:(w[0],w[1]))
  if len(g)!=len(l):
    return False,('dates' if {w[3] for w in g}=={w[3] for w in l} else 'draw')
  shift=False
  for a,b in zip(g,l):
    if a[0]!=b[0]:return False,'dates'
    if not near(a[1],b[1]) or not near(a[2],b[2]):return False,'dates'
    if a[1]!=b[1] or a[2]!=b[2]:shift=True
    if a[3]!=b[3]:return False,'draw'
    if a[4]!=b[4]:return False,'class'
  return True,'shift' if shift else 'exact'

WHY={'guide-only':'The 2026 guide lists this season, but the law copy we have (current to June 11, 2025) does not. It may have been added for 2026, or the guide may be wrong.',
     'law-only':'The law (June 2025 copy) has this season, but the 2026 guide does not list it. It may have been taken out for 2026, or left out of the guide. HuntSmart keeps it, with this warning.',
     'dates':'That is more than the normal one-day shift from one year\'s calendar to the next.',
     'draw':'One says you need a draw (special licence) and the other says a general licence is enough.',
     'class':'They disagree on which bulls are legal (for example 3-point vs 6-point or larger).'}
SPECIAL={('Bighorn Sheep','non-resident'):'Non-resident sheep hunting needs a guide and an allocation, so the guide table and the law are laid out differently.'}

def lbl(d):
  x=datetime.date(2025,4,1)+datetime.timedelta(days=d)
  return ['Jan','Feb','Mar','Apr','May','June','July','Aug','Sept','Oct','Nov','Dec'][x.month-1]+' '+str(x.day)
def diff_why(g,l):
  """Plain words for which date blocks differ (after joining back-to-back blocks and allowing the calendar shift)."""
  g=merge(g);l=merge(l)
  go=[a for a in g if not any(a[0]==b[0] and near(a[1],b[1]) and near(a[2],b[2]) for b in l)]
  lo=[b for b in l if not any(a[0]==b[0] and near(a[1],b[1]) and near(a[2],b[2]) for a in g)]
  w=lambda x:('archery-only ' if x[0]=='archery' else '')+lbl(x[1])+' – '+lbl(x[2])+(' (draw)' if x[3] else '')
  parts=[]
  if go:parts.append('the booklet has '+', '.join(w(x) for x in go))
  if lo:parts.append('the law has '+', '.join(w(x) for x in lo))
  if go and lo and len(go)==len(lo)==1 and go[0][1]==lo[0][1]:
    return 'Both open on '+lbl(go[0][1])+', but the booklet runs it to '+lbl(go[0][2])+' and the law to '+lbl(lo[0][2])+'.'
  return ('Where they differ: '+'; '.join(parts)+'.') if parts else 'The dates line up, but the law lists the seasons under different licences (for example the same dates once for a general licence and once for a special licence).'

def main():
  zone={}
  for r in GUIDE['rows']:
    for u in r['units']:zone.setdefault(u,r['zone'])
  G,GP=windows(GUIDE['rows'],'guide');L,LP=windows(LAW['rows'],'law')
  cards=[];stats=defaultdict(int)
  for key in sorted(set(G)|set(L),key=lambda k:(k[0],int(k[1]),k[2])):
    sp,u,c=key;g=G.get(key,[]);l=L.get(key,[])
    if g and l:
      ok,kind=same(g,l)
      stats[kind]+=1
      if ok:continue
    else:kind='guide-only' if g else 'law-only';stats[kind]+=1
    if kind=='guide-only' and sp=='White-tailed Deer' and (u.startswith('2') or u=='936'):
      why='The law copy we have (June 2025) has no white-tailed deer rows at all in its Parkland table (Schedule 15, Table 1B), while the 2026 guide has normal seasons here. This looks like a gap in that copy of the law rather than a closed season, but confirm before relying on it.'
    else:why=WHY[kind]+(' '+SPECIAL[(sp,c)] if (sp,c) in SPECIAL else '')
    if kind in('dates','draw'):why=(diff_why(g,l)+' '+why).strip()
    cards.append(dict(species=sp,unit=u,cls=c,kind=kind,zone=zone.get(u,''),guide=describe(g),law=describe(l),why=why,
      guidePage=GP.get(key),lawPage=LP.get(key),openGeneral=any(not w[3] for w in l) and not g))
  # game birds (guide p.63 vs law Table 6)
  B=json.loads((H/'ab-birds-2026.json').read_text())
  def bw(rows):
    W=defaultdict(list)
    for r in rows:
      for se in r['seasons']:
        for a,b in se['dates']:
          for u in r['units']:W[(r['species'],u)].append(('general',doy(a),doy(b),r['draw'],0,fmt(a,b)))
    return W
  BG,BL=bw(B['rows']),bw(B['lawRows'])
  for key in sorted(set(BG)|set(BL),key=lambda k:(k[0],int(k[1]))):
    sp,u=key;g=BG.get(key,[]);l=BL.get(key,[])
    if g and l:
      ok,kind=same(g,l);stats['birds-'+kind]+=1
      if ok:continue
    else:kind='guide-only' if g else 'law-only';stats['birds-'+kind]+=1
    cards.append(dict(species=sp,unit=u,cls='',kind=kind,zone=zone.get(u,''),bird=True,guide=describe(g).replace('General: ',''),law=describe(l).replace('General: ',''),
      why=(diff_why(g,l)+' ' if kind=='dates' else '')+WHY[kind],guidePage=63,lawPage=328 if l else None,openGeneral=False))
  out=dict(guide=GUIDE_URL,law=LAW_URL,lawCurrentTo=LAW['currentTo'],lawInstrument=LAW['instrument'],stats=stats,cards=cards)
  (H/'ab-lawcheck.json').write_text(json.dumps(out,separators=(',',':'))+'\n')
  # docs list grouped by zone
  lines=['# Alberta: 2026 guide vs Wildlife Regulation','',f"Law copy: {LAW['instrument']}, current to {LAW['currentTo']} (King's Printer was down on 2026-12-21; [archived official PDF]({LAW_URL})).",
         'A one-day difference (same weekday, next year\'s calendar) counts as agreeing.','',
         f"Big game: {sum(v for k,v in stats.items() if not k.startswith('birds'))} species/class/WMU combinations compared: {stats['exact']} exact, {stats['shift']} calendar shift only, {sum(1 for c in cards if not c.get('bird'))} mismatches.",
         f"Game birds: {sum(v for k,v in stats.items() if k.startswith('birds'))} species/WMU combinations compared: {stats['birds-exact']} exact, {stats['birds-shift']} calendar shift only, {sum(1 for c in cards if c.get('bird'))} mismatches.",'']
  for z in ('Prairie','Parkland','Foothills','Mountain','Boreal',''):
    zs=[x for x in cards if x['zone']==z]
    if not zs:continue
    lines+=['## '+(z or 'Other'),'','| WMU | Species | Class | What | 2026 guide says | Law says | Why |','|---|---|---|---|---|---|---|']
    for x in zs:lines.append(f"| {x['unit']} | {x['species']} | {x['cls']} | {x['kind']} | {x['guide']} | {x['law']} | {x['why']} |")
    lines.append('')
  (ROOT/'docs/alberta-guide-vs-law-mismatches.md').write_text('\n'.join(lines))
  from collections import Counter
  print(dict(stats),len(cards),'cards');print(Counter((x['species'],x['kind']) for x in cards).most_common(30))

if __name__=='__main__':main()
