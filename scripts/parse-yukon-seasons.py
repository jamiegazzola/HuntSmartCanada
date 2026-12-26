#!/usr/bin/env python3
"""Yukon general hunting seasons from the official 2026–2027 Yukon Hunting Regulations Summary.

Source PDF (Government of Yukon): https://emrlibrary.gov.yk.ca/emrlibrary/environment/yukon-hunting-regulations-summary/2026-27.pdf
  The government site sits behind a bot check, so the copy used is the Internet Archive capture of that exact URL
  (2026-12-14, SHA-1 matches the archive record): ~/Library/Caches/HuntSmart/gos-sources/yukon/yukon-hunting-regs-2026-27.pdf
Tables: "Season dates and bag limits", one per Game Management Zone (booklet pp. 45–61, PDF pp. 49–65).
Each ruled row is [subzones | season dates | bag limit]; species headers are bold; the bag-limit column has merged cells.
"PHA lottery only" = Permit Hunt Authorization lottery (the Yukon draw). "Permit required" = permit, no lottery.
Output: source-data/yukon/yt-seasons-2026.json
Run with the scratch venv (pymupdf): venv/bin/python -I scripts/parse-yukon-seasons.py
"""
import json,re,hashlib,sys
from pathlib import Path
import fitz
ROOT=Path(__file__).resolve().parents[1]
PDF=Path(sys.argv[1]) if len(sys.argv)>1 else Path.home()/'Library/Caches/HuntSmart/gos-sources/yukon/yukon-hunting-regs-2026-27.pdf'
GMS=Path.home()/'Library/Caches/HuntSmart/gos-sources/yukon/gis/game-management-areas.geojson'
OUT=ROOT/'source-data/yukon/yt-seasons-2026.json'
URL='https://emrlibrary.gov.yk.ca/emrlibrary/environment/yukon-hunting-regulations-summary/2026-27.pdf'
DASH=re.compile(r'[–—-]')
MON={'Jan':'Jan','January':'Jan','Feb':'Feb','February':'Feb','Mar':'Mar','March':'Mar','Apr':'Apr','April':'Apr','May':'May','June':'June','Jun':'June',
     'July':'July','Jul':'July','Aug':'Aug','August':'Aug','Sept':'Sept','Sep':'Sept','September':'Sept','Oct':'Oct','October':'Oct','Nov':'Nov','November':'Nov','Dec':'Dec','December':'Dec'}
DATE=re.compile(r'\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.? (\d{1,2}) to (Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.? (\d{1,2})\b')

# species header (as printed) -> (species, class)
def species_of(h):
  h=' '.join(h.split()).rstrip(':')
  t=h.lower()
  table=[('moose','Moose'),('caribou','Caribou'),('wood bison','Wood Bison'),('sheep','Thinhorn Sheep'),('goat','Mountain Goat'),('deer','Deer'),
         ('elk','Elk'),('black bear','Black Bear'),('grizzly','Grizzly Bear'),('wolverine','Wolverine'),('wolf','Wolf'),('coyote','Coyote'),('muskox','Muskox')]
  for k,sp in table:
    if k in t:
      cls=h[:t.index(k)].strip() if t.index(k)>0 else ''
      cls=cls[:1].upper()+cls[1:]
      rest=re.sub(r'(?i)^bears?\b','',h[t.index(k)+len(k):].strip()).strip(' ()')
      cls=' · '.join(x for x in [cls,rest] if x) or 'Any'
      return sp,cls
  return h,'Any'

def all_units():
  g=json.load(open(GMS))
  u=set()
  for f in g['features']:
    i=int(f['properties']['GAME_MGMT_AREA_ID']); u.add(f'{i//100}-{i%100:02d}')
  return u
UNITS=all_units()
def key(u): z,s=u.split('-'); return (int(z),int(s))

def expand(text,zone):
  """'1–04, 1–05, 1–12 to 1–15, All subzones except 1–01' -> sorted unit list (only units that exist on the map)."""
  t=DASH.sub('-',' '.join(text.split()))
  zone_units=sorted([u for u in UNITS if u.split('-')[0]==str(zone)],key=key)
  out=set()
  m=re.match(r'(?i)all subzones(?: except (.*))?$',t.strip())
  if m:
    out=set(zone_units)
    if m.group(1): out-=set(expand(m.group(1),zone))
    return sorted(out,key=key)
  t=re.sub(r'(?i)portions? of ','',t)
  for part in re.split(r',| and ',t):
    part=part.strip()
    r=re.match(r'(\d{1,2})-(\d{2}) to (\d{1,2})-(\d{2})$',part)
    if r:
      z1,a,z2,b=int(r.group(1)),int(r.group(2)),int(r.group(3)),int(r.group(4))
      for u in UNITS:
        z,s=key(u)
        if (z,s)>=(z1,a) and (z,s)<=(z2,b): out.add(u)
      continue
    r=re.match(r'(\d{1,2})-(\d{2})$',part)
    if r:
      u=f'{int(r.group(1))}-{r.group(2)}'
      if u in UNITS: out.add(u)
  return sorted(out,key=key)

def page_tables(pg, zone):
  """Each 'Species | Season dates | Bag limit' table on the page -> (zone, rows). A page can hold the end of one zone and the
  start of the next, plus 'Special area restrictions' text; a table runs from its header to the next heading or the footer."""
  words=pg.get_text('words')  # x0,y0,x1,y1,text,block,line,wn
  spans=[s for b in pg.get_text('dict')['blocks'] for l in b.get('lines',[]) for s in l['spans'] if s['text'].strip()]
  heads=sorted([s for s in spans if s['text'].strip()=='Season dates' and 'Bold' in s['font'] and s['size']<10],key=lambda s:s['bbox'][1])
  bags=[s for s in spans if s['text'].strip()=='Bag limit']
  if not heads or not bags: return []
  zones=sorted([(s['bbox'][1],int(re.match(r'Zone (\d{1,2})',s['text'].strip()).group(1))) for s in spans if re.match(r'Zone \d{1,2}\s*$',s['text'].strip()) and s['size']>11])
  stops=sorted([s['bbox'][1] for s in spans if s['size']>11]+[s['bbox'][1] for s in spans if 'Season dates and bag limits' in s['text'] and 'Bold' in s['font'] and s['bbox'][1]>560]+[pg.rect.height])
  lines_h=[]
  for dr in pg.get_drawings():
    for it in dr['items']:
      if it[0]=='l' and abs(it[1].y-it[2].y)<.5: lines_h.append((min(it[1].x,it[2].x),max(it[1].x,it[2].x),round(it[1].y,1)))
  out=[]
  for h in heads:
    hy=h['bbox'][3]; xd=h['bbox'][0]-2
    xb=min([b['bbox'][0] for b in bags if abs(b['bbox'][1]-h['bbox'][1])<3] or [xd+76])-2
    end=min([y for y in stops if y>hy+2] or [pg.rect.height])
    z=[zz for y,zz in zones if y<h['bbox'][1]]
    if z: zone=z[-1]
    c1=sorted({y for x0,x1,y in lines_h if x0<xd-100 and x1>xd-10 and hy<y<end})
    dl=sorted({y for x0,x1,y in lines_h if x0>xd-12 and x1<xb+12 and x1-x0>40 and hy<y<end})
    bl=sorted({y for x0,x1,y in lines_h if x0>xb-10 and x1-x0>40 and hy<y<end})
    wy=[w for w in words if hy<(w[1]+w[3])/2<end]
    if not wy: continue
    last=max(w[3] for w in wy)+1
    rows_y=[hy]+c1+[last]
    bounds=lambda ls:sorted(set([hy]+ls+[last]))
    date_y,bag_y=bounds(dl),bounds(bl)
    bold=[(s['bbox'],s['text']) for s in spans if 'Bold' in s['font'] and hy<s['bbox'][1]<end and s['bbox'][0]<xd]
    ital=[(s['bbox'],s['text']) for s in spans if 'Italic' in s['font'] and hy<s['bbox'][1]<end and s['bbox'][0]<xd]
    inside=lambda w,b:w[0]>=b[0]-.5 and w[2]<=b[2]+.5 and w[1]>=b[1]-.5 and w[3]<=b[3]+.5
    cell=lambda ys,ym:next(((a,b) for a,b in zip(ys,ys[1:]) if a<=ym<=b),None)
    line=lambda xs:' '.join(w[4] for w in sorted(xs,key=lambda w:(round(w[1]),w[0])))
    rows=[]
    for y0,y1 in zip(rows_y,rows_y[1:]):
      inrow=lambda b:y0<(b[1]+b[3])/2<y1
      ws=[w for w in wy if inrow(w)]
      if not ws: continue
      sp=' '.join(t for b,t in bold if inrow(b))
      it=' '.join(t for b,t in ital if inrow(b))
      skip={w[:4] for w in ws for b,t in bold+ital if inrow(b) and inside(w,b)}
      c1w=[w for w in ws if w[0]<xd and w[:4] not in skip]
      ym=(y0+y1)/2
      dc=cell(date_y,ym) or (y0,y1); bc=cell(bag_y,ym) or (y0,y1)
      dw=[w for w in wy if xd<=w[0]<xb and dc[0]<(w[1]+w[3])/2<dc[1]]
      bw=[w for w in wy if w[0]>=xb and bc[0]<(w[1]+w[3])/2<bc[1]]
      rows.append(dict(y=round(y0,1),species=' '.join(sp.split()),units=line(c1w),dates=line(dw),bag=line(bw),flag=' '.join(it.split())))
    out.append((zone,rows))
  return out

def dates_of(t):
  out=[]
  for m in DATE.finditer(t):
    a=MON[m.group(1)]+' '+m.group(2); b=MON[m.group(3)]+' '+m.group(4)
    out.append(a+' – '+b)
  return out

def main():
  raw=PDF.read_bytes();doc=fitz.open(PDF)
  rows,zone,seen=[],None,set()
  for i in range(doc.page_count):
    pg=doc[i]
    if 'Season dates and bag limits' not in pg.get_text(): continue
    for zone,rs in page_tables(pg,zone):
      cur=None
      for r in rs:
        if r['species']: cur=r['species']
        if not cur or not r['units']: continue
        sp,cls=species_of(cur)
        # a herd / hunt label printed before the subzones ("Woodland caribou 2–45 …", "(summer hunt) 3–01 …")
        m=re.match(r'^([^\d]*?[A-Za-z)])\s*(?=(\d{1,2}[–—-]\d{2}|All subzones|[Pp]ortions? of|[Aa] portion))',r['units'])
        label=''
        if m and not re.match(r'(?i)^(all|portion|a portion)',m.group(1)):
          label=' '.join(m.group(1).replace('(','').replace(')','').split())
          r['units']=r['units'][m.end(1):].strip()
          label=re.sub(r'(?i)^male ','',label)
          cls=(cls+' · ' if cls not in ('Any','') else '')+label[:1].upper()+label[1:]
        extra_dates=' '.join(re.sub(r'(?i)\(see section:[^)]*\)','',DATE.sub('',r['dates'])).replace('CLOSED','').split()).strip(' ,')
        ds=dates_of(r['dates'])
        closed=bool(re.search(r'CLOSED',r['dates'])) and not ds
        onpermit=bool(re.search(r'(?i)see permit',r['dates'])) and not ds
        flag=r['flag']
        units=expand(r['units'],zone)
        if not units: print('WARN no units',i+1,zone,cur,r['units'],file=sys.stderr)
        if not ds and not closed and not onpermit: print('WARN no dates',i+1,zone,cur,r,file=sys.stderr)
        bag=' '.join(r['bag'].split())
        note=''
        if len(bag)>45 and not re.match(r'(One|Two|Three|Seven|No limit)',bag): note,bag=bag,''
        draw=bool(re.search(r'(?i)PHA lottery',flag)); permit=bool(re.search(r'(?i)permit required',flag))
        flag=re.sub(r'\s*\(see section:[^)]*\)','',flag,flags=re.I)
        extra=' '.join(x for x in re.split(r'\s*\(see Section:[^)]*\)\s*',flag) if x and not re.search(r'(?i)PHA lottery only|Permit required',x))
        extra=' · '.join(x for x in [extra,extra_dates[:1].upper()+extra_dates[1:] if extra_dates else ''] if x)
        seasons=[dict(kind='archery' if re.search(r'(?i)bow hunting only',r['units']+' '+flag) else 'general',draw=draw,permit=permit,dates=[d],note=extra) for d in ds]
        if onpermit: seasons=[dict(kind='general',draw=draw,permit=permit,dates=[],note='Dates are set on the permit')]
        sig=(zone,sp,cls,r['units'],str(seasons),closed)
        if sig in seen: continue
        seen.add(sig)
        rows.append(dict(id=len(rows),zone=zone,species=sp,cls=cls,printed=cur,units=units,unitsText=' '.join(DASH.sub('–',r['units']).split()),
          partial=bool(re.search(r'(?i)portion',r['units'])),closed=closed,seasons=seasons,bag=bag,notes=[note] if note else [],page=i+1))
  OUT.parent.mkdir(parents=True,exist_ok=True)
  OUT.write_text(json.dumps(dict(source='Yukon Hunting Regulations Summary 2026–2027',url=URL,sha256=hashlib.sha256(raw).hexdigest(),rows=rows),indent=1))
  from collections import Counter
  print('wrote',OUT.relative_to(ROOT),len(rows),'rows; zones',sorted(Counter(r['zone'] for r in rows).items()))
  print(Counter(r['species'] for r in rows))
main()
