#!/usr/bin/env python3
"""2026 Alberta Guide to Hunting Regulations -> big game general season rows, unit by unit.

Source: ~/Library/Caches/HuntSmart/gos-sources/alberta/2026-Alberta-Hunting-Regulations.pdf
(https://albertaregulations.ca/2026-Alberta-Hunting-Regulations.pdf).
Reads the Big Game Seasons tables (pages 47-57) by position, plus the cougar (p57) and black bear (p58) tables.
Output: source-data/alberta-harvest/ab-seasons-2026.json

Each table row: Species | Type | Archery-only | General | WMUs. A Wingdings 'n' before a date marks a season
that applies only to special licence (draw) holders. Size-5 spans are footnote markers.
Run with the scratch venv (pymupdf): venv/bin/python -I scripts/parse-alberta-seasons.py
"""
import json,re,hashlib,sys
from pathlib import Path
import fitz

ROOT=Path(__file__).resolve().parents[1]
PDF=Path.home()/'Library/Caches/HuntSmart/gos-sources/alberta/2026-Alberta-Hunting-Regulations.pdf'
URL='https://albertaregulations.ca/2026-Alberta-Hunting-Regulations.pdf'
TABLE_PAGES=[47,50,51,52,53,54,55,56,57]
ZONES={47:'Prairie',50:'Prairie',51:'Parkland',52:'Foothills',53:'Foothills',54:'Mountain',55:'Mountain',56:'Boreal',57:'Boreal'}
MON={'A':'Aug','S':'Sept','O':'Oct','N':'Nov','D':'Dec','J':'Jan','F':'Feb','M':'Mar'}
SPECIES={'White-tailed deer':'White-tailed Deer','White- tailed deer':'White-tailed Deer','Mule deer':'Mule Deer','Moose':'Moose','Elk':'Elk','Class 1 sheep':'Bighorn Sheep','Class 2 sheep':'Bighorn Sheep','Pronghorn':'Pronghorn'}

def lines(page):
  out=[]
  for b in page.get_text('dict')['blocks']:
    for l in b.get('lines',[]):
      spans=[s for s in l['spans'] if s['text'].strip()]
      if not spans:continue
      text='';draw=False;foot=[]
      for s in spans:
        t=s['text']
        if s['font'].startswith('Wingdings') and t.strip()=='n':draw=True;continue
        if s['size']<6:foot.append(t.strip());text+='^'+t.strip();continue
        text+=t
      x0,y0,x1,y1=l['bbox']
      out.append(dict(x=x0,y=y0,x1=x1,y1=y1,yc=(y0+y1)/2,text=re.sub(r'\s+',' ',text.replace('\t',' ')).strip(),draw=draw,size=spans[0]['size'],font=spans[0]['font']))
  return out

def footnotes(page):
  """Numbered footnotes printed on a page: '1<tab>text' lines (plus continuation lines)."""
  notes={};cur=None
  raw=page.get_text()
  for ln in raw.split('\n'):
    m=re.match(r'^\s*(\d)\s*\t\s*(.+)',ln)
    if m:cur=m[1];notes[cur]=m[2].strip();continue
    if cur and ln.strip() and not re.match(r'^(Additional|Species|l\t|Cougar|Report|page|2026)',ln.strip()):
      if len(notes[cur])<400 and not ln.strip().startswith(('l ','●')):notes[cur]+=' '+ln.strip()
      else:cur=None
    elif not ln.strip():cur=None
  return {k:re.sub(r'\s+',' ',v).strip() for k,v in notes.items()}

def parse_dates(text):
  """'S1 - O31' / 'D21 - J31, 2027' -> (open, close) labels; returns list of (open,close,extra)."""
  out=[]
  for m in re.finditer(r'([ASONDJFM])(\d{1,2})\s*-\s*([ASONDJFM])(\d{1,2})(?:,\s*2027)?',text):
    out.append((MON[m[1]]+' '+m[2],MON[m[3]]+' '+m[4]))
  return out

def units(text):
  t=re.sub(r'\^\d','',text)
  out=[]
  for m in re.finditer(r'\d{3}',t):out.append(m[0])
  return out

carry={}
def parse_table_page(pg,page,notes):
  L=lines(page)
  hdr=[l for l in L if l['text']=='Archery-only']
  if not hdr:return []
  rows=[]
  for h in hdr:
    top=h['y1']
    gen=next(l for l in L if l['text']=='General' and abs(l['y']-h['y'])<3)
    x_arch=h['x']-12;x_gen=(h['x1']+gen['x'])/2;x_unit=gen['x1']+18
    # table body: lines below the header down to the next header or the footer
    later=[o['y'] for o in hdr if o['y']>h['y']+5]
    foot=min([l['y'] for l in L if l['y']>700 and l['text'].startswith(('page ','Report A Poacher','2026 Alberta Guide'))]+[775])
    nxt=min(later) if later else foot+20  # the last table on a page runs down to the footer
    body=[l for l in L if top<l['y']<nxt-20 and l['size']>=8.5 and not l['text'].startswith(('Cougar, black bear','Cougar and black bear','Note:'))]
    hl=sorted({round(dr['rect'].y0) for dr in page.get_drawings() if dr['rect'].height<2 and dr['rect'].width>200 and top-2<dr['rect'].y0<nxt})
    if not hl:continue
    bands=[(hl[i],hl[i+1]) for i in range(len(hl)-1)]
    raw=[]
    for a,b in bands:
      cell=[l for l in body if a-1<=l['yc']<b+1]
      if not cell:continue
      xc=lambda l:(l['x']+l['x1'])/2
      s=' '.join(l['text'] for l in cell if l['x1']<90)
      t=' '.join(l['text'] for l in cell if l['x1']>=90 and xc(l)<x_arch+4 and l['x']<x_arch)
      arch=[l for l in cell if x_arch+4<=xc(l)<x_gen]
      genl=[l for l in cell if x_gen<=xc(l) and l['x']<x_unit-10]
      uni=[l for l in cell if l['x']>=x_unit-10 and re.match(r'^[\d(]',l['text'])]
      def seg(ls):
        out=[];prev=None;pend=None
        for l in sorted(ls,key=lambda l:l['y']):
          txt=l['text']
          if prev and (prev['text'].rstrip().endswith(',') and not re.search(r',\s*2027,?$',prev['text'])) :
            prev['text']+=' '+txt;continue
          if txt.startswith('(') and not parse_dates(txt):
            if prev:prev['note']=txt.strip('()')
            else:pend=dict(note=txt.strip('()'),draw=l['draw'])
            continue
          prev=dict(text=txt,draw=l['draw'] or bool(pend and pend['draw']));
          if pend:prev['note']=pend['note'];pend=None
          out.append(prev)
        return [dict(dates=parse_dates(o['text']),text=o['text'],draw=o['draw'],note=o.get('note','')) for o in out if parse_dates(o['text'])]
      us_text=' '.join(l['text'] for l in sorted(uni,key=lambda l:l['y']))
      raw.append(dict(s=s,t=t,arch=seg(arch),gen=seg(genl),us_text=us_text))
    # Species and type cells are merged across rows and wrap: 'White-tailed' / 'deer', 'Antlered' / '(3-point or larger)'.
    def groups(key):
      lab=[];cur=None;members=[]
      def flush():
        for i in members:lab[i]=cur
      lab=[None]*len(raw)
      for i,r in enumerate(raw):
        v=r[key].strip()
        cont=v and (v[0].islower() or v[0]=='(' or (cur or '').rstrip().endswith((' and',' or','(3-point or','(6-point or')))
        if v and not cont:
          flush();cur=v;members=[i]
        elif v and cont and cur is not None:
          cur=cur+' '+v;members.append(i)
        else:
          members.append(i)
      flush()
      return lab
    sps=groups('s');tys=groups('t')
    for r,spx,tyx in zip(raw,sps,tys):
      us=units(r['us_text'])
      if not us:continue
      ty=tyx or '';sp=spx or carry.get(ZONES[pg])
      tyfoot=re.findall(r'\^(\d)',ty);ufoot={}
      for m in re.finditer(r'(\d{3})\^(\d)',r['us_text']):ufoot.setdefault(m[1],[]).append(m[2])
      typ=re.sub(r'\)(?=\w)',') ',re.sub(r'\s+',' ',re.sub(r'\^\d','',ty))).strip()
      spn=re.sub(r'\s+',' ',re.sub(r'\^\d','',sp or '')).strip()
      carry[ZONES[pg]]=spn
      rows.append(dict(page=pg,zone=ZONES[pg],species=SPECIES.get(spn,spn),speciesText=spn,type=typ,
        archery=r['arch'],general=r['gen'],units=us,unitsText=re.sub(r'\^\d','',r['us_text']),
        notes=[notes[n] for n in tyfoot if n in notes],unitNotes={u:[notes[n] for n in ns if n in notes] for u,ns in ufoot.items()}))
  return rows

def bear(page):
  """Black bear table, p58: season label | archery | general | WMUs, full month names.
  Each date goes to the column its centre falls in (a date centred under 'Archery-only' is archery only)."""
  L=[]
  for bl in page.get_text('dict')['blocks']:
    for l in bl.get('lines',[]):
      t=''.join(sp['text'] for sp in l['spans']).replace('\u2008',' ').strip()
      if t:L.append((round(l['bbox'][1]),(l['bbox'][0]+l['bbox'][2])/2,t))
  hy=next(y for y,x,t in L if t=='Black Bear')
  ax=next(x for y,x,t in L if t=='Archery-only' and y>hy-5);gx=next(x for y,x,t in L if t=='General' and y>hy-5)
  mid=(ax+gx)/2
  L=sorted([r for r in L if r[0]>hy],key=lambda r:(r[0],r[1]))
  M={'Aug.':'Aug','Sept.':'Sept','Oct.':'Oct','Nov.':'Nov','Apr.':'Apr','May':'May','June':'June'}
  def d(s):
    m=re.match(r'(\w+\.?) (\d+) – (\w+\.?) (\d+)',s);return (M.get(m[1],m[1])+' '+m[2],M.get(m[3],m[3])+' '+m[4])
  rows=[];season=None;cur=None
  def flush():
    if cur and cur['buf']:
      first=(cur['a']+cur['g'])[0][0].split()[0]
      rows.append(dict(page=58,zone='All',species='Black Bear',speciesText='Black bear',type=('Spring' if first in('Apr','May','June') else 'Fall')+' season',
        archery=[dict(dates=[x],text='',draw=False,note='') for x in cur['a']],general=[dict(dates=[x],text='',draw=False,note='') for x in cur['g']],
        units=units(cur['buf']),unitsText=cur['buf'].strip(),notes=[],unitNotes={}))
  for y,x,t in L:
    if t.startswith('Fall 2026'):season='Fall'
    elif t.startswith('Spring 2027'):season='Spring'
    if season is None or x>gx+60 and not re.match(r'^\d{3}',t):continue
    if re.match(r'^(Aug|Sept|Oct|Nov|Apr|May|June)\.? \d',t):
      if cur is None or cur['buf']:
        flush();cur=dict(a=[],g=[],buf='',y=y)
      (cur['a'] if x<mid else cur['g']).append(d(t))
    elif re.match(r'^\d{3}',t) and cur is not None:cur['buf']+=(', ' if cur['buf'] else '')+t.rstrip(',')
  flush()
  return rows

def expand(spec):
  out=[]
  for part in re.split(r',\s*',spec):
    m=re.match(r'^(\d{3})-(\d{3})$',part.strip())
    if m:out+=[str(n) for n in range(int(m[1]),int(m[2])+1)]
    elif re.match(r'^\d{3}$',part.strip()):out.append(part.strip())
  return out

def cougar(page):
  """Cougar table, p57. Ranges like '124-130' are inclusive WMU number ranges; only real WMUs are kept later."""
  t=page.get_text().replace('\u2008',' ');i=t.index('General Season\nWMUs');body=t[i:]
  ents=[('Sept 1','Mar 31','Fall and winter (residents only; no dogs)',False,r'September 1, 2026 –\nMarch 31, 20271\nResidents only\n([\d,\- \n]+?)\n(?=September|August|December)'),
        ('Aug 25','Nov 30','Fall (residents only; no dogs)',False,r'August 25 – November 301\nResidents only\n([\d,\- \n]+?)\n(?=December)'),
        ('Dec 1','Mar 31','Winter (dogs allowed; call the cougar hotline daily)',False,r'December 1, 2026 –\nMarch 31, 20272\n([\d,\- \n]+)$')]
  arch=[('Sept 1','Mar 31',r'September 1, 2026 – March 31, 20271,3\n([\d,\- \n]+?)\n'),('Dec 1','Mar 31',r'December 1, 2026 – March 31, 20272,3\n([\d,\- \n]+?)\n')]
  rows=[]
  for o,c,label,_,rx in ents:
    m=re.search(rx,body)
    if not m:sys.exit('cougar parse failed: '+label)
    rows.append(dict(page=57,zone='All',species='Cougar',speciesText='Cougar',type=label,archery=[],general=[dict(dates=[(o,c)],text='',draw=False,note='')],
      units=expand(m[1].replace('\n',' ')),unitsText=re.sub(r'\s+',' ',m[1]).strip(),notes=[],unitNotes={},rangeExpanded=True))
  for o,c,rx in arch:
    m=re.search(rx,body)
    if not m:sys.exit('cougar archery parse failed')
    rows.append(dict(page=57,zone='All',species='Cougar',speciesText='Cougar',type='Archery only (residents only)',archery=[dict(dates=[(o,c)],text='',draw=False,note='')],general=[],
      units=expand(m[1].replace('\n',' ')),unitsText=re.sub(r'\s+',' ',m[1]).strip(),notes=[],unitNotes={},rangeExpanded=True))
  return rows

def special60(page):
  """p60 'Season dates and locations' for special licences (all draw-only)."""
  t=re.sub(r'\.{4,}',' ..... ',page.get_text().replace('\u2008',' '))
  t=' '.join(t[:t.index('ADDITIONAL SPECIAL LICENCE')].split())
  rows=[]
  def add(sp,ty,gen,us,note='',arch=None,txt=None):
    mk=lambda d:[dict(dates=[x],text=x[0].split()[0][0]+'… ',draw=True,note=note) for x in d]
    rows.append(dict(page=60,zone='Special licence',species=sp,speciesText=sp,type=ty,archery=mk(arch or []),
      general=[dict(dates=parse_dates(g),text=g,draw=True,note=n) for g,n in gen if parse_dates(g)],units=us,unitsText=txt or ', '.join(us),notes=[],unitNotes={}))
  def grab(after,before):
    a=t.index(after)+len(after);b=t.index(before,a);return t[a:b]
  for sp,label,nxt in (('Deer','CFB Wainwright deer special licence (WMUs 728 and 730)','CFB Wainwright moose'),('Moose','CFB Wainwright moose special licence (WMUs 728 and 730)','*Refer to')):
    seg=grab(label,nxt);bow=re.search(r'muzzle loader \.{5} (.*?) Rifle',seg)[1];rif=seg.split('Rifle ..... ')[1]
    for s2 in (['White-tailed Deer','Mule Deer'] if sp=='Deer' else ['Moose']):
      add(s2,'Antlered and antlerless (CFB Wainwright special licence)',[(bow.replace('*',''),'Bow and arrow or muzzle loader'),(rif.replace('*',''),'Rifle')],['728','730'],txt='728, 730 (CFB Wainwright)')
  seg=grab('Either sex elk special licence','WMU 300 elk')
  add('Elk','Antlered and antlerless (CFB Wainwright special licence)',[(re.search(r'muzzle loader (.*?), Rifle',seg)[1],'Bow and arrow or muzzle loader'),(seg.split('Rifle ')[1],'Rifle')],['728','730'],txt='728, 730 (CFB Wainwright)')
  seg=grab('WMU 300 elk special licence (3-point or larger) ..... ','Mountain goat')
  add('Elk','Antlered (3-point or larger) (WMU 300 elk special licence)',[(x.strip(),'') for x in re.split(r',\s*(?=[ASONDJFM]\d)',seg)],['300'])
  for ty,label,nxt in (('Archery special licence','Pronghorn archery special licence','Class 1 pronghorn'),('Class 1 (buck) special licence','Class 1 pronghorn special licence','Class 2 pronghorn'),('Class 2 (doe/fawn) special licence','Class 2 pronghorn special licence','Either sex elk')):
    for us,dates in re.findall(r'WMUs ([\d, ]+?) \.{5} ([ASONDJFM][\d ,A-Z-]+?)(?= WMUs| Class| Either|$)',grab(label,nxt)):
      u=re.findall(r'\d{3}',us)
      if ty.startswith('Archery'):rows.append(dict(page=60,zone='Special licence',species='Pronghorn',speciesText='Pronghorn',type=ty,archery=[dict(dates=parse_dates(dates),text=dates,draw=True,note='')],general=[],units=u,unitsText=', '.join(u),notes=[],unitNotes={}))
      else:add('Pronghorn',ty,[(dates.strip(),'')],u)
  seg=grab('Class 2 sheep special licence','*These areas')
  areas,dates=seg.split(' ..... ')
  whole=[];part=[]
  for a in re.findall(r'\(\d{3}[^)]*\)\*?|\d{3}[A-Z]?(?: – \d{3})?\*?',areas):
    m=re.match(r'\(?(\d{3})',a);(part if '*' in a else whole).append((m[1],a.strip('*')))
  add('Bighorn Sheep','Class 2 sheep (ewe) special licence',[(dates.strip(),'')],sorted({u for u,_ in whole}),txt=', '.join(a for _,a in whole))
  pu=sorted({u for u,_ in part})
  add('Bighorn Sheep','Class 2 sheep (ewe) special licence, part of the WMU',[(dates.strip(),'Only in the class 2 sheep areas named in the 2026 Alberta Hunting Draws booklet')],pu,txt=', '.join(a for _,a in part))
  return rows

def main():
  doc=fitz.open(PDF)
  rows=[]
  for pg in TABLE_PAGES:
    page=doc[pg-1];notes=footnotes(page)
    # a spread shares footnotes: fall back to the facing page
    facing=footnotes(doc[pg-2 if pg%2 else pg]) if pg not in(47,) else {}
    rows+=parse_table_page(pg,page,{**facing,**notes})
  rows+=cougar(doc[56])+bear(doc[57])+special60(doc[59])
  for r in rows:
    r['archery']=[dict(s,dates=[list(x) for x in s['dates']]) for s in r['archery']]
    r['general']=[dict(s,dates=[list(x) for x in s['dates']]) for s in r['general']]
  out=dict(source=URL,edition='2026',sha256=hashlib.sha256(PDF.read_bytes()).hexdigest(),
    legend={'draw':'Season applies only to special licence (draw) holders','archery':'Bow and arrow only','general':'Firearm, crossbow or bow'},rows=rows)
  dst=ROOT/'source-data/alberta-harvest/ab-seasons-2026.json'
  dst.write_text(json.dumps(out,ensure_ascii=False,indent=0)+'\n')
  from collections import Counter
  print(len(rows),'rows',Counter(r['species'] for r in rows))

if __name__=='__main__':main()
