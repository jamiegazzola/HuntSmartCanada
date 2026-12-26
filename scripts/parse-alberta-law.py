#!/usr/bin/env python3
"""Parse Alberta Wildlife Regulation (AR 143/97) Schedule 15 big game tables 1A-1G into JSON.

Source: Office Consolidation 'current as of June 11, 2025' (amendments up to AR 142/2025).
The King's Printer site (kings-printer.alberta.ca) returned HTTP 503 on 2026-12-21, so the copy used is the
Internet Archive capture of the official PDF:
  https://web.archive.org/web/20250808194829/https://kings-printer.alberta.ca/documents/Regs/1997_143.pdf
  cached at ~/Library/Caches/HuntSmart/gos-sources/alberta/law/AR-143-1997-wayback-20250808.pdf
When the King's Printer is back, download the current consolidation and pass its path as argv[1].
Superscript footnote markers are told apart from text by font size.
Run: venv/bin/python -I scripts/parse-alberta-law.py [pdf]
"""
import json,re,sys,hashlib
from pathlib import Path
import fitz
ROOT=Path(__file__).resolve().parents[1]
PDF=Path(sys.argv[1]) if len(sys.argv)>1 else Path.home()/'Library/Caches/HuntSmart/gos-sources/alberta/law/AR-143-1997-wayback-20250808.pdf'
URL='https://web.archive.org/web/20250808194829/https://kings-printer.alberta.ca/documents/Regs/1997_143.pdf'
MON={'A':'Aug','S':'Sept','O':'Oct','N':'Nov','D':'Dec','J':'Jan','F':'Feb','M':'Mar','Ap':'Apr','Ma':'May','Ju':'June'}
TOK=r'(Ap|Ma|Ju|[ASONDJFM])'
SPECIES={'White-tailed Deer':'White-tailed Deer','Mule Deer':'Mule Deer','Moose':'Moose','Elk':'Elk','Class 1 Sheep':'Bighorn Sheep','Class 2 Sheep':'Bighorn Sheep',
         'Black Bear':'Black Bear','Cougar':'Cougar','Bighorn Sheep':'Bighorn Sheep','Antelope':'Pronghorn','Pronghorn':'Pronghorn'}

def cell_lines(page,bbox,base):
  """Lines of a table cell: (text without superscripts, [footnote numbers])."""
  x0,y0,x1,y1=bbox;out=[]
  for b in page.get_text('dict',clip=fitz.Rect(x0-1,y0-1,x1+1,y1+1))['blocks']:
    for l in b.get('lines',[]):
      t='';fn=[]
      for s in l['spans']:
        cx=(s['bbox'][0]+s['bbox'][2])/2;cy=(s['bbox'][1]+s['bbox'][3])/2
        if not(x0<=cx<=x1 and y0<=cy<=y1):continue
        if s['size']<base*0.8 and re.fullmatch(r'[\d,.\s]+',s['text'].strip() or 'x'):
          nums=re.findall(r'\d+(?:\.\d+)?',s['text'])
          fn+=[int(float(n)) for n in nums];t+='^'+','.join(nums)+' ';continue
        t+=s['text']
      t=' '.join(t.replace('\u2013','-').replace('\u2011','-').split())
      if t:out.append((t,fn))
  return out

def parse_dates(text):
  out=[]
  for m in re.finditer(TOK+r'(\d{1,2})\s*-\s*'+TOK+r'(\d{1,2})(?:\s*or\s*F29)?',re.sub(r'\^[\d,.]+','',text)):
    out.append([MON[m[1]]+' '+m[2],MON[m[3]]+' '+m[4]])
  return out

def units(text):
  t=re.sub(r'\^[\d,.]+','',text);out=[]
  for m in re.finditer(r'(\d{3})(?:\s*-\s*(\d{3}))?',t):
    a=int(m[1]);b=int(m[2]) if m[2] else a
    out+=[str(i) for i in range(a,b+1)] if b-a<80 else [m[1]]
  return out

def season(lines,draw_fn):
  """Cell lines -> list of {dates,text,draw,note}. A parenthetical line applies to the following dates."""
  out=[];note='';j=[]
  for t,fn in lines:  # a date split over two lines: 'S1 -' / 'N30'
    if j and re.search(r'-\s*$',j[-1][0]):j[-1]=(j[-1][0]+' '+t,j[-1][1]+fn)
    else:j.append((t,fn))
  for t,fn in j:
    if t.lower()=='closed':out.append(dict(dates=[],text='Closed',draw=False,note='',closed=True));continue
    pm=re.match(r'^\(([^)]*)\)\s*(.*)$',t)
    if pm:note=pm[1];t=pm[2]
    if not t:continue
    d=parse_dates(t)
    if not d and out and re.fullmatch(r'F29(?:\s*\^[\d,]+)?',t):  # 'F28 or' / 'F29^1,4' wrapped onto the next line
      out[-1]['fn']=sorted(set(out[-1].get('fn',[])+fn));out[-1]['draw']=bool(set(out[-1]['fn'])&draw_fn);continue
    if not d:
      if out:out[-1]['note']=(out[-1]['note']+' '+t).strip()
      else:note=(note+' '+t).strip()
      continue
    out.append(dict(dates=d,text=re.sub(r'\s*\^[\d,]+','',t),draw=bool(set(fn)&draw_fn),note=note,fn=fn));note=''
  return out

def footnotes(doc,start):
  """'Footnotes applicable to Table 1X:' blocks after the given page -> {table:{n:text}}."""
  res={}
  for i in range(start,start+16):
    x=' '.join(doc[i].get_text().split())
    for m in re.finditer(r'Footnotes applicable to Table (\w+):(.*?)(?=Footnotes applicable|Table \d+[A-G]? [A-Z]|Schedule 15 AR|$)',x):
      fns=res.setdefault(m[1],{})
      for n,txt in re.findall(r'(?:^|\s)(\d{1,2}) ((?:This|The|To|A|Repealed|From|Residents|Only|Hunting|No) .*?)(?=\s\d{1,2} (?:This|The|To|A|Repealed|From|Residents|Only|Hunting|No) |$)',m[2]):fns.setdefault(int(n),txt.strip())
  return res

def table4(doc,start):
  """Table 4 'Additional Seasons' (printed sideways: each table row is one column of the law table)."""
  out=[]
  for i in range(start,start+18):
    page=doc[i]
    if 'Table 4' not in page.get_text():continue
    for tb in page.find_tables().tables:
      if tb.col_count<3:continue
      cols=list(zip(*[[c for c in r.cells] for r in tb.rows]))
      for col in cols:
        cell=lambda k:cell_lines(page,col[k],9.0) if k<len(col) and col[k] else []
        loc=' '.join(t for t,_ in cell(0));sea=cell(1);lic=' '.join(t for t,_ in cell(2));big=' '.join(t for t,_ in cell(3))
        if not big or big.startswith('COLUMN') or 'Repealed' in loc:continue
        sp=t='';pts=0
        b=big.lower()
        if 'class 1 sheep' in b:sp='Bighorn Sheep';t='Non-resident' if lic.lower().startswith('non-resident') else 'Resident'
        elif 'elk' in b:sp='Elk';t='Antlerless' if 'antlerless' in b else 'Antlered and Antlerless';pts=3 if 'three-point' in b else 0
        elif 'moose' in b:sp='Moose';t='Antlerless' if 'antlerless' in b else 'Antlered and Antlerless'
        elif 'deer' in b and '728' in loc:sp='Deer';t='Antlered and Antlerless'  # CFB Wainwright deer (items 18-19 are licence-specific extras)
        else:continue
        u=units(loc)
        if not u:continue
        txt=' '.join(x for x,_ in sea);fn=[n for _,f in sea for n in f]
        arch='archery only' in txt.lower()
        draw='special licence' in lic.lower() and 'or resident' not in lic.lower().replace('special licence or resident','')
        draw='special licence' in lic.lower() and not re.search(r'Resident (Elk|Moose) Licence or',lic)
        sea_parts=[]
        for part in re.split(r'(?i)(?=archery only season|season one|season two)',txt):
          d=parse_dates(part)
          if d:sea_parts.append((('archery' if 'archery' in part.lower() else 'general'),d))
        a=[dict(dates=d,text=', '.join(x[0]+' - '+x[1] for x in d),draw=draw,note='',fn=fn,pts=pts) for m,d in sea_parts if m=='archery']
        g=[dict(dates=d,text=', '.join(x[0]+' - '+x[1] for x in d),draw=draw,note='',fn=fn,pts=pts) for m,d in sea_parts if m=='general']
        for sp in (['White-tailed Deer','Mule Deer'] if sp=='Deer' else [sp]):
         out.append(dict(table='4',page=i+1,species=sp,speciesText=big,type=t,typeFootnotes=[],archery=a,general=g,units=u,unitsText=loc,unitFootnotes={},licence=lic,partial=loc.lower().startswith('the portion')))
  return out

def main():
  doc=fitz.open(PDF)
  start=next(i for i in range(280,doc.page_count) if 'Table 1A' in doc[i].get_text())
  fns=footnotes(doc,start)
  rows=[];table=None;sp='';ty='';tyfn=[]
  for i in range(start,start+12):
    page=doc[i];txt=page.get_text()
    titles=[(m.start(),m[1]) for m in re.finditer(r'Table (1[A-G])\s*\n',txt)]
    tabs=page.find_tables().tables
    # map each table to the nearest preceding 'Table 1X' title by y position
    tpos=[]
    for _,name in titles:
      r=page.search_for('Table '+name)
      if r:tpos.append((r[0].y0,name))
    for tb in sorted(tabs,key=lambda t:t.bbox[1]):
      if tb.col_count not in(4,5):continue
      pre=[n for y,n in tpos if y<tb.bbox[1]]
      if pre:
        if pre[-1]!=table:sp='';ty=''
        table=pre[-1]
      if table is None:continue
      draw_fn={n for n,t in fns.get(table,{}).items() if 'special licence' in t and 'only to the holder' in t}
      base=9.0
      for r in tb.rows:
        cells=r.cells
        if not cells or cells[0] is None and all(c is None for c in cells):continue
        get=lambda k:cell_lines(page,cells[k],base) if k<len(cells) and cells[k] else []
        c0=' '.join(t for t,_ in get(0))
        if c0 in('Species',) or ' '.join(t for t,_ in get(2 if tb.col_count==5 else 1)).startswith(('Archery','SEASON')):continue
        if tb.col_count==5:
          if c0:sp=c0;ty=''
          c1l=get(1);c1=' '.join(t for t,_ in c1l)
          if c1:ty=c1;tyfn=[n for _,f in c1l for n in f]
          elif c0:tyfn=[]
          arch,gen,wm=get(2),get(3),get(4)
        else:
          if c0:sp=re.sub(r'\s*[ASONDJFM]\d.*$','',c0);ty=''
          arch,gen,wm=get(1),get(2),get(3)
        ut=' '.join(t for t,_ in wm)
        u=units(ut)
        if not u:continue
        unote={}
        for t,fn in wm:
          for m in re.finditer(r'(\d{3})\^([\d,]+)',t):unote[m[1]]=[int(n) for n in m[2].split(',')]
        sa,sg=season(arch,draw_fn),season(gen,draw_fn)
        if not sa and not sg and rows and rows[-1]['table']==table:
          extra=' '.join(t for t,_ in arch+gen).strip()
          last=(rows[-1]['general'] or rows[-1]['archery'] or [None])[-1]
          if extra and last is not None:last['note']=(last['note']+' '+extra).strip()
          rows[-1]['units']+=u;rows[-1]['unitsText']+=', '+re.sub(r'\s*\^[\d,]+','',ut);rows[-1]['unitFootnotes'].update(unote);continue
        if tb.col_count==5 and tyfn:
          for se in sa+sg:se['fn']=sorted(set(se.get('fn') or [])|set(tyfn))
        rows.append(dict(table=table,page=i+1,typeFootnotes=tyfn if tb.col_count==5 else [],species=SPECIES.get(re.sub(r'\^.*','',sp).strip(),sp),speciesText=sp,type=re.sub(r'\s*\^[\d,]+','',ty),
          archery=sa,general=sg,units=u,unitsText=re.sub(r'\s*\^[\d,]+','',ut),unitFootnotes=unote))
  rows+=table4(doc,start)
  out=dict(source=URL,instrument='Alberta Regulation 143/1997, Wildlife Regulation, Schedule 15',currentTo='June 11, 2025',
           amendmentsUpTo='AR 142/2025',sha256=hashlib.sha256(PDF.read_bytes()).hexdigest(),footnotes=fns,rows=rows)
  dst=ROOT/'source-data/alberta-harvest/ab-law-schedule15.json'
  dst.write_text(json.dumps(out,indent=1)+'\n')
  from collections import Counter
  print(len(rows),'rows',Counter(r['species'] for r in rows),Counter(r['table'] for r in rows))

if __name__=='__main__':main()
