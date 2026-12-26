"""Structural parse of the cached Hunting Regulation (B.C. Reg. 190/84) consolidation.

Every <p> gets its schedule, region, part, section, provision path and cited M.U.s.
Paragraph ids are sha256(text)[:16], the same keys the GOS census uses."""
import re,html,hashlib
from pathlib import Path
CACHE=Path.home()/'Library/Caches/HuntSmart/gos-sources'
LEVEL={'sec':0,'sub':1,'para':2,'subpara':3,'clause':4}
def plain(x):return ' '.join(html.unescape(re.sub('<[^>]*>',' ',x)).split())
def mus(t):
  t=re.sub(r'(?<=\d)\s*[–‑−]\s*(?=\d)','-',t);out=[]
  for m in re.finditer(r'\b([1-8])-(\d{1,2})(?:\s*(?:to|through)\s*\1-(\d{1,2}))?\b',t):
    for n in range(int(m[2]),int(m[3] or m[2])+1):out.append(f'{m[1]}-{n}')
  return list(dict.fromkeys(out))
def parse(path=CACHE/'regulation.html'):
  s=Path(path).read_text()
  tok=re.compile(r'<a name="(section[\w.]+)"></a>|<h4>(.*?)</h4>|<p\b([^>]*)>(.*?)</p>',re.S)
  sched='Reg';part=0;partname='';region='';sec='';head='';path={};rows=[]
  for m in tok.finditer(s):
    if m[1]:sec=m[1];continue
    if m[2] is not None:head=plain(m[2]);continue
    t=plain(m[4])
    if not t:continue
    if 'align="center"' in m[3]:
      q=re.match(r'Schedule (\d+)$',t)
      if q:sched='Sch '+q[1];part=0;partname='';region='';continue
      q=re.match(r'Part (\d+) — (.*)',t)
      if q:part=int(q[1]);partname=q[2];continue
      q=re.match(r'Region (\w+) — (.*)',t)
      if q:region=q[1];continue
    cls=re.search(r'class="([^"]*)"',m[3]);cls=(cls[1] if cls else '').split()
    num=re.search(r'<span class="holder">([^<]*)</span>',m[4]);num=num[1].strip() if num else ''
    kind=next((c for c in cls if c in LEVEL),'cont')
    if kind in LEVEL:
      L=LEVEL[kind];path={k:v for k,v in path.items() if k<L};path[L]=num
    rows.append(dict(id=hashlib.sha256(t.encode()).hexdigest()[:16],i=len(rows),schedule=sched,region=region,part=part,partname=partname,section=sec[7:],heading=head,kind=kind,path={str(k):v for k,v in path.items()},text=t,mus=mus(t)))
  return rows
def depth(r):
  d=max([int(k) for k in r['path']]+[0])
  if r['kind']=='sec' and re.match(r'[\d.]+\s*\(1\)',r['text']):d=1  # "N (1) ..." is subsection (1), a sibling of (2)
  return d+(1 if r['kind']=='cont' else 0)
def _scope(a,b):return (a['schedule'],a['part'],a['section'])==(b['schedule'],b['part'],b['section'])
def ancestors(rows,r):
  out=[];d=depth(r);i=r['i']-1
  while i>=0 and _scope(rows[i],r) and d>0:
    if depth(rows[i])<d:out.append(rows[i]);d=depth(rows[i])
    i-=1
  return out
def descendants(rows,r):
  out=[];d=depth(r);i=r['i']+1
  while i<len(rows) and _scope(rows[i],r) and depth(rows[i])>d:out.append(rows[i]);i+=1
  return out
