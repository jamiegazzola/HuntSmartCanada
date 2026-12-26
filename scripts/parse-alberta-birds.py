#!/usr/bin/env python3
"""Alberta game bird seasons: 2026 guide p.63 table and Wildlife Regulation Schedule 15 Table 6.

A dash between WMUs means every WMU numbered in that range (guide p.63), so ranges expand against the app's WMU map.
'■' (guide) / footnote 1 (law) marks a special-licence (draw) season. Writes source-data/alberta-harvest/ab-birds-2026.json.
Run: venv/bin/python -I scripts/parse-alberta-birds.py
"""
import json,re,hashlib
from pathlib import Path
import fitz
ROOT=Path(__file__).resolve().parents[1]
GUIDE=Path.home()/'Library/Caches/HuntSmart/gos-sources/alberta/2026-Alberta-Hunting-Regulations.pdf'
LAW=Path.home()/'Library/Caches/HuntSmart/gos-sources/alberta/law/AR-143-1997-wayback-20250808.pdf'
MON={'A':'Aug','S':'Sept','O':'Oct','N':'Nov','D':'Dec','J':'Jan','F':'Feb','M':'Mar','Ap':'Apr','Ma':'May','Ju':'June'}
NAMES={'snow':'Snow & Ross\'s Geese','canada':'Canada & White-fronted Geese','ducks':'Ducks, Coots, Snipe & Cormorants','sandhill':'Sandhill Crane',
  'male pheasant':'Pheasant (male)','ruffed':'Ruffed Grouse','spruce':'Spruce Grouse','sharp':'Sharp-tailed Grouse','ptarmigan':'Ptarmigan',
  'blue':'Blue (Dusky) Grouse','gray':'Gray Partridge','wild turkey':'Wild Turkey'}
def wmus():
  ids=set()
  for n in (1,2,3):ids|=set(re.findall(r'"WMUNIT_NUM":"(\d+)"',(ROOT/f'ab-wmu-geojson-{n}.js').read_text()))
  return sorted(ids,key=int)
MAPU=wmus()
def name(t):
  t=t.lower()
  for k,v in NAMES.items():
    if t.startswith(k):return v
  return t
def expand(text):
  t=re.sub(r'\([^)]*\)','',text).replace('\u2011','-').replace('–','-');out=[]
  for a,b in re.findall(r'(\d{3})(?:\s*-\s*(\d{3}))?',t):
    b=b or a;out+=[u for u in MAPU if int(a)<=int(u)<=int(b)] if b!=a else ([a] if a in MAPU else [])
  return sorted(set(out),key=int)
def dates(text):
  out=[]
  for m in re.finditer(r'(Ap|Ma|Ju|[ASONDJFM])(\d{1,2})\s*[-‑–]\s*(Ap|Ma|Ju|[ASONDJFM])(\d{1,2})',text):
    out.append([MON[m[1]]+' '+m[2],MON[m[3]]+' '+m[4]])
  return out
def cell(page,r,small=None):
  """Full text of a cell; superscripts (law footnotes) collected separately."""
  if r is None:return '',[]
  t='';fn=[];x0,y0,x1,y1=r
  for b in page.get_text('dict')['blocks']:
    for l in b.get('lines',[]):
      for s in l['spans']:
        cx=(s['bbox'][0]+s['bbox'][2])/2;cy=(s['bbox'][1]+s['bbox'][3])/2
        if not(x0-1<=cx<=x1+1 and y0-2<=cy<=y1+3):continue
        if small and s['size']<small and re.fullmatch(r'[\d,\s]+',s['text'].strip() or 'x'):fn+=[int(x) for x in re.findall(r'\d+',s['text'])];t+=' ';continue
        t+=s['text']
      t+=' '
  return ' '.join(t.replace('\u2008',' ').split()),fn
def parse(path,page_no,cols,small=None):
  doc=fitz.open(path);page=doc[page_no-1]
  rows=[];cur=None
  allrows=[r for tb in page.find_tables().tables if tb.col_count>=5 for r in tb.rows]
  for r in allrows:
    if (cell(page,r.cells[0],small)[0] if r.cells[0] else '')=='Species':continue
    c=[cell(page,x,small) for x in r.cells]
    sp,daily,poss=c[0][0],c[1][0],c[2][0]
    sea,sfn=c[cols['season']];un=c[cols['wmus']][0]
    if sp:cur=dict(species=name(sp),speciesText=sp,daily=daily,possession=poss)
    if not un:continue
    rowfn=[n for x in c for n in x[1]]
    draw='■' in sea or sea.startswith('n ') or 1 in rowfn
    parts=[p.strip() for p in re.split(r'/|,(?=\s*M15)',sea.replace('■','').strip()) if dates(p)]
    rows.append(dict(cur,units=expand(un),unitsText=un,draw=draw,seasons=[dict(dates=dates(p),text=re.sub(r'^n\s+','',p)) for p in parts],page=page_no))
  return rows
def parse_law(path,page_no):
  """Law Table 6 by column position: a new row starts at each season-date line; WMU lines belong to the season line above."""
  page=fitz.open(path)[page_no-1];L=[]
  for b in page.get_text('dict')['blocks']:
    for l in b.get('lines',[]):
      t='';fn=[]
      for sp in l['spans']:
        if sp['size']<7 and re.fullmatch(r'[\d,\s]+',sp['text'].strip() or 'x'):fn+=[int(x) for x in re.findall(r'\d+',sp['text'])];continue
        t+=sp['text']
      t=' '.join(t.split())
      if t or fn:L.append(dict(x=l['bbox'][0],y=(l['bbox'][1]+l['bbox'][3])/2,t=t,fn=fn))
  top=next(l['y'] for l in L if l['t']=='Species')+8;bot=max(l['y'] for l in L if l['t'].startswith('300') and '308' in l['t'].replace('\u2011','-'))+2
  L=sorted([l for l in L if top<l['y']<bot],key=lambda l:(l['y'],l['x']))
  col=lambda l:'sp' if l['x']<205 else 'daily' if l['x']<259 else 'poss' if l['x']<313 else 'season' if l['x']<388 else 'wmu'
  sps=[];rows=[];wl=[];cur=None
  for l in L:
    c=col(l)
    if c=='sp':
      if sps and not any(l['t'].lower().startswith(k) for k in NAMES):sps[-1]['text']+=' '+l['t'];sps[-1]['y2']=l['y']
      else:sps.append(dict(text=l['t'],fn=[],y=l['y'],y2=l['y']))
    elif c=='season' and dates(l['t']):
      if cur and cur['open']:cur['season']+=' '+l['t'];cur['open']=l['t'].rstrip().endswith(',');cur['fn']+=l['fn'];continue
      cur=dict(season=l['t'],open=l['t'].rstrip().endswith(','),wmu='',fn=list(l['fn']),y=l['y']);rows.append(cur)
    elif c=='wmu':wl.append(l)
    elif c=='daily' and l['fn']:sps[-1]['fn']+=l['fn'] if sps and abs(l['y']-sps[-1]['y'])<14 else []
  near=lambda items,y:max([i for i in items if i['y']<=y+4],key=lambda i:i['y'])
  for l in wl:
    r=near(rows,l['y']);r['wmu']+=(' ' if r['wmu'] else '')+l['t']
  for r in rows:r['sp']=near(sps,r['y'])
  out=[]
  for r in rows:
    spt=r['sp']['text']
    out.append(dict(species=name(spt),speciesText=spt,units=expand(r['wmu']),unitsText=r['wmu'],draw=1 in r['fn']+r['sp']['fn'],
      seasons=[dict(dates=dates(p),text=p.strip()) for p in r['season'].split(',') if dates(p)],page=page_no))
  return out

def main():
  g=parse(GUIDE,63,{'season':4,'wmus':3})
  l=parse_law(LAW,328)
  out=dict(guide='https://albertaregulations.ca/2026-Alberta-Hunting-Regulations.pdf#page=63',guideSha256=hashlib.sha256(GUIDE.read_bytes()).hexdigest(),
    law='https://web.archive.org/web/20250808194829/https://kings-printer.alberta.ca/documents/Regs/1997_143.pdf',lawTable='Wildlife Regulation Schedule 15, Table 6 (current to June 11, 2025)',
    notes=['Snow goose daily limit 50 combined, no possession limit (guide p.63).','Ducks: (a) no more than two may be goldeneye, (b) no more than six in possession for non-resident aliens.',
           'Wild turkey: special licence only.','WMU 936 (Cooking Lake-Blackfoot) needs an online orientation and a firearms discharge permit (guide p.63).',
           'WMUs 728 and 730 (CFB Wainwright): 7:00 am safety briefing on the first day; non-toxic shot only (guide p.63).'],
    rows=g,lawRows=l)
  (ROOT/'source-data/alberta-harvest/ab-birds-2026.json').write_text(json.dumps(out,indent=1)+'\n')
  for x in g:print('G',x['species'],x['daily'],x['possession'],[s['text'] for s in x['seasons']],x['draw'],len(x['units']),x['unitsText'][:50])
  for x in l:print('L',x['species'],[s['text'] for s in x['seasons']],x['draw'],len(x['units']),x['unitsText'][:50])
if __name__=='__main__':main()
