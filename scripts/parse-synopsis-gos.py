"""Parse every General Open Season row from the 2026-2028 regional hunting synopses.

Source: the nine regional synopsis PDFs (gov.bc.ca), cached as gos-sources/current-<region>.pdf.
Each season table is read from its own geometry: column edges come from the header cells and
row edges from the drawn cell borders. Text is never guessed. Every row keeps its page, cell
text and footnote markers, so each value can be traced back to the printed synopsis.

Writes source-data/bc-harvest/synopsis-gos-2026-2028.json:
  rows[]: region, page, species, method, class, units_text, units[], marked_units{unit: marker},
          periods[[open, close]], dates_text, bag, footnotes[]
"""
import json,re,hashlib,sys
from pathlib import Path
import pymupdf
ROOT=Path(__file__).resolve().parents[1]
C=Path.home()/'Library/Caches/HuntSmart/gos-sources'
REGIONS=['1','2','3','4','5','6','7A','7B','8']
SLUG={'1':'1-vancouver-island','2':'2-lower-mainland','3':'3-thompson','4':'4-kootenay','5':'5-cariboo','6':'6-skeena','7A':'7a-omineca','7B':'7b-peace','8':'8-okanagan'}
PDF_BASE='https://www2.gov.bc.ca/assets/gov/sports-recreation-arts-and-culture/outdoor-recreation/fishing-and-hunting/hunting/regulations/hunting-trapping-synopsis-region-'
MON=r'(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?'
DATE=re.compile(MON+r'\s*(\d{1,2})(?:,?\s*(\d{4}))?\s*(?:to|[-–—])\s*'+MON+r'\s*(\d{1,2})(?:,?\s*(\d{4}))?',re.I)
MN={'jan':'Jan','feb':'Feb','mar':'Mar','apr':'Apr','may':'May','jun':'June','jul':'July','aug':'Aug','sep':'Sept','oct':'Oct','nov':'Nov','dec':'Dec'}
METHOD=re.compile(r'(?i)(youth\s*/\s*senior only|youth bow only|youth only|bow only|shotgun only|archery only)\b')

def region_of(u):
  a,b=map(int,u.split('-'))
  if a!=7:return str(a)
  return '7A' if 1<=b<=18 or 23<=b<=30 or 37<=b<=41 else '7B'

def expand_units(text,region):
  """'7-19 to 7-22, *7-43, 7-48 to 7-52' -> units, {unit: marker}. None if any piece is not a unit."""
  rg=int(region[0]);units=[];marked={}
  s=re.sub(r'\s+',' ',text).strip().rstrip(',')
  # "4-37 (open season north and west of Windy Creek)" -> 4-37 marked as part of the unit.
  s=re.sub(r'\s*\([^)]*\)','§',s)
  # "5-1 to 5-9; private land only": the condition applies to every unit in the cell.
  allmark=''
  if ';' in s:s,cond=s.split(';',1);allmark='§' if cond.strip() else ''
  # A footnote sentence that follows the list ("... 7-57 + Portion of MU 7-51 closed ...").
  m=re.search(r'\s[*+\u2020\]]{0,3}\s?(?=[A-Z][a-z]{2,})',s)
  if m:s=s[:m.start()]
  s=re.sub(r'(\d)\s+([sHBt*+]{1,2})(?=,|$)',r'\1\2',s)  # "2-4 s" -> "2-4s"
  s=re.sub(r'(?i)\s+and\s+',', ',s).strip().rstrip(',')
  h=len(s)//2
  if len(s)%2==1 and s[:h]==s[h+1:]:s=s[:h]  # two rows printed without a border between them
  # Markers are typographic symbols glued to a unit (*, **, H, B, s, t, +, p, etc.).
  for seg in [x.strip() for x in s.split(',') if x.strip()]:
    m=re.fullmatch(r'([^\d\s]{0,4})\s*([1-8])\s*-\s*0*(\d{1,2})([^\d\s,]{0,3})(?:\s*(?:to|–|-)\s*([^\d\s]{0,3})\s*([1-8])\s*-\s*0*(\d{1,2})([^\d\s,]{0,3}))?',seg)
    if not m:return None,None
    pre,a,b,post,pre2,c,d,post2=m.groups()
    if int(a)!=rg or (c and int(c)!=rg):return None,None
    lo=int(b);hi=int(d) if d else lo
    if hi<lo:return None,None
    mark=(pre or '')+(post or '')+(pre2 or '')+(post2 or '')
    for i in range(lo,hi+1):
      u=f'{rg}-{i}'
      if region_of(u)!=region and region not in ('7A','7B'):continue
      units.append(u)
      if mark or allmark:marked[u]=mark+allmark
  return units,marked

def species_name(sp):
  """Leading upper-case run of a species cell: "MULE DEER (Black-tailed)", "MOUNTAIN GOAT Compulsory ..." -> "MOUNTAIN GOAT"."""
  head=re.sub(r'^[*\u2020]+','',re.sub(METHOD,'',sp)).strip()
  head=re.sub(r'^[Hst](?=[A-Z][a-z])','',head)
  name=[]
  for tok in head.split():
    if re.fullmatch(r"[A-Z][A-Z&:'’/,\-]*|&",tok) and not (len(tok)==1 and tok not in '&'):name.append(tok)
    elif name and re.fullmatch(r'\([A-Za-z\-]+\)?|[A-Za-z\-]+\)',tok) and (tok.startswith('(') or name[-1].startswith('(')):name.append(tok)
    else:break
  return ' '.join(name) if name and re.search(r'[A-Z]{3}',' '.join(name)) else None

def periods(text):
  t=re.sub(r'\s+',' ',text)
  if re.search(r'(?i)no closed season',t) and not DATE.search(t):return [['No closed season','']]
  return [[MN[a[:3].lower()]+' '+str(int(b))+(', '+y1 if y1 else ''),MN[c[:3].lower()]+' '+str(int(d))+(', '+y2 if y2 else '')] for a,b,y1,c,d,y2 in DATE.findall(t)]

def hlines(page):
  out=[]
  for dr in page.get_drawings():
    for it in dr['items']:
      if it[0]=='l' and abs(it[1].y-it[2].y)<0.6:out.append((it[1].y,min(it[1].x,it[2].x),max(it[1].x,it[2].x)))
      elif it[0]=='re':
        r=it[1]
        if r.height<1.6:out.append(((r.y0+r.y1)/2,r.x0,r.x1))
        else:out+= [(r.y0,r.x0,r.x1),(r.y1,r.x0,r.x1)]
  return out

def parse_page(page,region,pno):
  words=page.get_text('words')
  hdr={w[4]:w for w in words if w[4] in ('SPECIES','MANAGEMENT','CLASS','SEASON','BAG')}
  if len(hdr)<5:return [],[]
  top=hdr['SPECIES'][3]
  edges=[hdr['SPECIES'][0]-6,hdr['MANAGEMENT'][0]-5,hdr['CLASS'][0]-5,hdr['SEASON'][0]-5,hdr['BAG'][0]-5,page.rect.width]
  col=lambda x:max(i for i in range(5) if x>=edges[i]-1)
  # Row borders: lines crossing the management-unit and season-date columns.
  ys=sorted({round(y,1) for y,x0,x1 in hlines(page) if y>top and x0<=edges[1]+8 and x1>=edges[2]-8})
  ys=[y for i,y in enumerate(ys) if i==0 or y-ys[i-1]>2]
  # Full-width borders: also cross the species column (species block / footnote borders).
  full={round(y,1) for y,x0,x1 in hlines(page) if y>top and x0<=edges[0]+10 and x1>=edges[4]}
  lines={}
  for x0,y0,x1,y1,w,b,l,n in words:
    if y1<=top+2:continue
    lines.setdefault((b,l),[]).append((x0,y0,x1,y1,w))
  segs=[]  # text segments: (ymid, col, text, x0, x1)
  for ws in lines.values():
    ws.sort()
    cur=[ws[0]]
    starts=[e+5 for e in edges[1:5]]  # cell text is inset about 4-5 pt from each column edge
    for w in ws[1:]:
      at_col=any(abs(w[0]-s)<=3 for s in starts) and w[0]-cur[-1][2]>2
      if w[0]-cur[-1][2]>6 or at_col:segs.append(cur);cur=[w]
      else:cur.append(w)
    segs.append(cur)
  items=[];prose=[]
  for s in segs:
    c=col(s[0][0]);x1=s[-1][2]
    crossed=sum(1 for e in edges[c+1:5] if x1>e+12)
    # Footnote sentences run across two or more columns (a long unit list may only spill into CLASS).
    txt=' '.join(w[4] for w in s)
    if c in (2,3) and DATE.search(txt):crossed=0  # two-year bird seasons print side by side in the date column
    if crossed>=2 or (crossed==1 and c!=1):prose.append(((s[0][1]+s[0][3])/2,' '.join(w[4] for w in s)));continue
    items.append(((s[0][1]+s[0][3])/2,c,' '.join(w[4] for w in s),s[0][0],x1,s[0][1],s[0][3]))
  bands=list(zip(ys,ys[1:]))
  fulls=sorted(full)
  rows=[];notes=[]
  for y0,y1 in bands:
    cell={i:[] for i in range(5)}
    for ym,c,t,x0,x1,ty0,ty1 in items:
      if y0<ym<y1:cell[c].append((ym,x0,t))
    for c in cell:cell[c]=' '.join(t for _,_,t in sorted(cell[c]))
    # A species name printed across the border below this row (a merged cell centred on two rows) names this row too.
    cell['hint']=' '.join(t for ym,c,t,x0,x1,ty0,ty1 in items if c==0 and ty0<y1-1<ty1 and ym>y1 and ym-y1<=2.5)
    cell['prose']=' '.join(t for ym,t in sorted(prose) if y0<ym<y1)
    rows.append((y0,y1,cell))
  return rows,items

def parse_region(region):
  path=C/f'current-{region}.pdf';doc=pymupdf.open(path)
  out=[];species=None;pending=[];cur_block=None
  for pno,page in enumerate(doc):
    t=page.get_text()
    if 'SEASON DATES' not in t or 'MANAGEMENT' not in t:continue
    rows,_=parse_page(page,region,pno+1)
    for y0,y1,cell in rows:
      sp,mu,cl,dt,bag=(cell[i].strip() for i in range(5))
      if cell['prose'] and species:
        # Footnote sentences belong to the species block they are printed in.
        for r in out:
          if r['species']==species and r['block']==len(pending):r['footnotes'].append(cell['prose'])
      if not (mu or dt):continue
      nm=species_name(sp) or (species_name(cell['hint']) if cell.get('hint') else None)
      if nm and nm!=species:species=nm;pending.append(species)
      if not species:continue
      m=METHOD.search(sp);method=m.group(1).title().replace('/ ','/').replace(' /','/') if m else 'General'
      us,marked=expand_units(mu,region) if mu else ([],{})
      # Bird tables print the first year's dates in the CLASS column (birds have no class).
      if DATE.search(cl):ps=periods(cl)+periods(dt);dt=cl+' | '+dt;cl=''
      else:ps=periods(dt)
      out.append(dict(region=region,page=pno+1,block=len(pending),species=species,species_cell=sp,method=method,
        **{'class':re.sub(r'^[sSHt\u2020*+\s]+(?=[A-Z0-9])','',cl).strip()},class_text=cl,units_text=mu,units=us,marked_units=marked,
        periods=ps,dates_text=dt,bag=bag,footnotes=[],parsed=us is not None and bool(ps)))
  # Bag limits are printed once per species block (merged cell): carry them down.
  last={}
  for r in out:
    k=(r['region'],r['block'])
    if r['bag']:last[k]=r['bag']
    else:r['bag']=last.get(k,'')
  return out,{'url':PDF_BASE+SLUG[region]+'.pdf','sha256':hashlib.sha256(path.read_bytes()).hexdigest()}

def main():
  rows=[];pdfs={}
  for rg in REGIONS:
    r,meta=parse_region(rg);rows+=r;pdfs[rg]=meta
  for r in rows:r.pop('block',None)
  dest=ROOT/'source-data/bc-harvest/synopsis-gos-2026-2028.json'
  dest.write_text(json.dumps({'edition':'2026-2028','pdfs':pdfs,'rows':rows},ensure_ascii=False,indent=0)+'\n')
  bad=[r for r in rows if not r['parsed']]
  print(len(rows),'synopsis rows;',len(bad),'not fully parsed')
  for r in bad:print('  UNPARSED',r['region'],r['page'],r['species'],'|',r['units_text'][:80],'|',r['dates_text'][:40])

if __name__=='__main__':main()
