"""General Open Seasons: 2026-2028 synopsis vs the Hunting Regulation, unit by unit.

Rules (user decision 2026-12-21):
  1. Synopsis and law agree        -> shown normally.
  2. Synopsis only (e.g. elk 7-32) -> shown, with a warning card linking both sources.
  3. Law only                      -> kept (a legal season is never removed), with the same warning.
  4. Dates or class differ         -> both shown, with the same warning.
  Region 5 deer: the legal text governs (decision 2026-12-20); synopsis-only deer seasons there are
  listed but not added to the map.

Inputs:
  source-data/bc-harvest/synopsis-gos-2026-2028.json      (scripts/parse-synopsis-gos.py)
  source-data/bc-harvest/current-regulation-reference.json (Hunting Regulation Schedules 1-8; every row
      checked verbatim against the live bclaws consolidation current to Dec 15, 2026)
Writes source-data/bc-harvest/synopsis-law-audit.json (mismatches + the map overlay) and
docs/synopsis-vs-law-mismatches.md (the list by region).
"""
import json,re,importlib.util
from pathlib import Path
from collections import defaultdict,Counter
ROOT=Path(__file__).resolve().parents[1]
def load(name,file):
  spec=importlib.util.spec_from_file_location(name,ROOT/'scripts'/file);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
imp=load('imp','import-bc-gos-current.py');cmp=load('cmp','compare-synopsis-gos.py')
LAW_URL='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/190_84_00_multi'
LAW_CURRENT='Dec 15, 2026'
REGION_NAMES={'1':'Region 1 · Vancouver Island','2':'Region 2 · Lower Mainland','3':'Region 3 · Thompson','4':'Region 4 · Kootenay','5':'Region 5 · Cariboo',
  '6':'Region 6 · Skeena','7A':'Region 7A · Omineca','7B':'Region 7B · Peace','8':'Region 8 · Okanagan'}
DEER={'Mule Deer (Black-tailed)','White-tailed Deer'}
UNITS=[f"{f['properties']['WMUNIT_NUM'].split('-')[0].lstrip('0')}-{int(f['properties']['WMUNIT_NUM'].split('-')[1])}" for f in json.loads((ROOT/'bc-wmu-geojson.js').read_text().strip().removeprefix('const BC_WMU_GEOJSON = ').removesuffix(';'))['features'] if re.fullmatch(r'0?[1-8]-\d+',f['properties']['WMUNIT_NUM'])]
UNITS=set(UNITS)

def _dash(text):
  return re.sub(r'(?<![\d.])([1-8])\.(\d{1,2})(?![\d.])',r'\1-\2',text)

def law_units(text,region):
  """Unit references in a schedule cell -> {unit: partial?}. Zones and portions count as partial."""
  out={}
  t=_dash(text.replace('**','').replace('*',''))
  # The law's own elk wording: "those portions of M.U.s 7-20, 7-21, 7-35, 7-45 and 7-46 located outside Zone A of M.U. 7-20",
  # so Zone A of 7-20 takes in parts of all five units.
  if region==7 and re.search(r'Zone A of (?:M\.U\. )?7-20',t) and not re.search(r'outside Zone A',t):
    for u in ('7-20','7-21','7-35','7-45','7-46'):out[u]=True
    t=re.sub(r'Zone A of (?:M\.U\. )?7-20','',t)
  for seg in re.split(r',|\band\b',t):
    part=bool(re.search(r'(?i)zone|portion|as shown|as described|located|outside|within',seg))
    for a,b,c,d in re.findall(r'\b([1-8])-0*(\d{1,2})\b(?:\s+to\s+([1-8])-0*(\d{1,2})\b)?',seg):
      if int(a)!=region:continue
      lo,hi=int(b),int(d or b)
      for i in range(lo,hi+1):
        u=f'{region}-{i}'
        if u in UNITS:out[u]=out.get(u,False) or part
  return out


FULL={'Jan':'January','Feb':'February','Mar':'March','Apr':'April','May':'May','June':'June','July':'July','Aug':'August','Sept':'September','Oct':'October','Nov':'November','Dec':'December'}
SPECIES_WORDS={'Elk':r'\belk\b','Moose':r'\bmoose\b','White-tailed Deer':r'white-tailed deer','Mule Deer (Black-tailed)':r'mule \(black-tailed\) deer|mule deer',
  'Black Bear':r'black bear','Turkey':r'turkey','Mountain Goat':r'mountain goat','Mountain Sheep':r'mountain sheep|bighorn|thinhorn','Grouse':r'grouse','Cougar':r'cougar',
  'Ptarmigan':r'ptarmigan','Pheasant':r'pheasant','Bison':r'bison','Wolf':r'\bwolf','Coyote':r'coyote'}
def part2_texts():
  """Part 2 (Restrictions on Open Seasons) of Schedules 1-8 from the live consolidation, split into provisions."""
  import html as H
  raw=(Path.home()/'Library/Caches/HuntSmart/gos-sources/bclaws-2026-12-21/190_84_00_multi.html').read_text(errors='ignore')
  x=' '.join(H.unescape(re.sub(r'<[^>]+>',' ',raw)).split())
  assert 'current to December 15, 2026' in x
  starts=[m.start() for m in re.finditer(r'Schedule [1-8] Region',x)][-8:]
  out={}
  for n,s in enumerate(starts,1):
    e=starts[n] if n<8 else x.find('Schedule 9',s)
    body=x[s:e];p2=body.find('Part 2 — Restrictions')
    if p2<0:continue
    out[n]=[q.strip() for q in re.split(r'(?=\(\d+(?:\.\d+)?\) )|(?<=\.\]) (?!\([a-z]\))',body[p2:]) if q.strip()]
  return out
def says_dates(p,o,c):
  f=lambda d:FULL[d.split()[0]]+' '+d.split()[1]
  try:
    if re.search(re.escape(f(o))+r'\s+(?:to|-)\s+'+re.escape(f(c)),p):return True
    # "September 1 to 30"
    return o.split()[0]==c.split()[0] and re.search(re.escape(f(o))+r'\s+to\s+'+c.split()[1]+r'\b',p) is not None
  except (KeyError,IndexError):return False
def part2_confirms(provisions,family,u,x):
  """Part 2 provision that sets this method or class for this unit (and these dates when it states dates)."""
  sw=SPECIES_WORDS.get(family)
  if not sw:return None
  region=int(u.split('-')[0])
  for p in provisions:
    covered=law_units(p,region)
    if not covered and re.search(r'\bRegion '+str(region)+r'\b',p):covered={x:False for x in UNITS if x.startswith(str(region)+'-')}  # region-wide rule
    if not re.search(sw,p,re.I) or u not in covered:continue
    m=x['method']
    if m!='General':
      key={'Bow Only':r'bow only|bow or a crossbow|archery','Youth Only':r'less than 18|youth','Youth Bow Only':r'less than 18|youth','Youth/Senior Only':r'less than 18|65 years','Shotgun Only':r'shotgun'}.get(m)
      if key and re.search(key,p,re.I) and says_dates(p,x['open'],x['close']):return p
    else:
      # "Despite Part 1 ..., a person may hunt black bear on private property in M.U.s ... from August 1 to August 31."
      if re.search(r'may hunt|the open season (?:for|on) ',p,re.I) and not re.search(r'no open season',p,re.I) and says_dates(p,x['open'],x['close']):return p
      if re.search(r'tines|points|spike|fork|tripalm|brow palm|full curl|4 points',p,re.I) and (says_dates(p,x['open'],x['close']) or not re.search(r'(January|February|March|April|May|June|July|August|September|October|November|December) \d',p)):return p
  return None

import datetime as DT
def rule_dates(text):
  """Migratory bird seasons the law sets by rule ("the first Saturday after the first Monday in October ..."),
  worked out for the two licence years the synopsis covers (2026-27, 2027-28)."""
  WD={'Monday':0,'Tuesday':1,'Wednesday':2,'Thursday':3,'Friday':4,'Saturday':5,'Sunday':6}
  MO={m:i for i,m in enumerate(['January','February','March','April','May','June','July','August','September','October','November','December'],1)}
  ORD={'first':1,'second':2,'third':3,'fourth':4}
  def nth(y,m,wd,n):
    d=DT.date(y,m,1);d+=DT.timedelta((WD[wd]-d.weekday())%7);return d+DT.timedelta(7*(n-1))
  def point(s,y0):
    s=s.strip()
    yr=lambda m:y0+1 if m<4 else y0
    m=re.fullmatch(r'(?:the )?(first|second|third|fourth) (\w+day) in (\w+)',s,re.I)
    if m:mo=MO[m[3]];return nth(yr(mo),mo,m[2].title(),ORD[m[1].lower()])
    m=re.fullmatch(r'(?:the )?first (\w+day) after (.+)',s,re.I)
    if m:
      base=point(m[2],y0)
      if base is None:
        mm=re.fullmatch(r'(\w+) (\d+)',m[2]);mo=MO[mm[1]];base=DT.date(yr(mo),mo,int(mm[2]))
      return base+DT.timedelta((WD[m[1].title()]-base.weekday()-1)%7+1)
    m=re.fullmatch(r'(?:the )?last (\w+day) before (.+)',s,re.I)
    if m:base=point(m[2],y0);return base-DT.timedelta((base.weekday()-WD[m[1].title()]-1)%7+1)
    m=re.fullmatch(r'Saturday preceding Thanksgiving',s,re.I)
    if m:th=nth(y0,10,'Monday',2);return th-DT.timedelta(2)
    m=re.fullmatch(r'(Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? ?(\d+)',s)
    if m:mo=[k for k in MO if k.startswith(m[1][:3])][0];return DT.date(yr(MO[mo]),MO[mo],int(m[2]))
    return None
  import calendar
  out=[]
  clauses=[c.strip() for c in re.split(r'\s+(?=The |In a year|In a leap year|(?:Jan|Feb|Mar|Apr|May|June|July|Aug|Sept|Oct|Nov|Dec)\. ?\d+ to )',text) if c.strip()]
  fmt=lambda d:d.strftime('%b %-d').replace('Sep ','Sept ').replace('Jun ','June ').replace('Jul ','July ')
  for y0 in (2026,2027):
    leap=calendar.isleap(y0+1)
    for c in clauses:
      if c.startswith('In a year that is not a leap year,'):
        if leap:continue
        c=c.split(',',1)[1].strip()
      elif c.startswith('In a leap year,'):
        if not leap:continue
        c=c.split(',',1)[1].strip()
      if ' to ' not in c:continue
      a,b=c.split(' to ',1)
      try:o,cl=point(a,y0),point(b.strip().rstrip('.'),y0)
      except Exception:o=cl=None
      if o and cl:out.append((fmt(o),fmt(cl)))
  return out

def dt_label(n):
  """Licence-year day number (Apr 1 = 0) -> 'Sept 10'."""
  d=DT.date(2026,4,1)+DT.timedelta(n)
  return d.strftime('%b %-d').replace('Sep ','Sept ').replace('Jun ','June ').replace('Jul ','July ')

def law_class(animal,sp):
  t=animal.lower()
  if sp=='Moose' and 'spike' in t:return 'Spike-fork Bulls'
  return imp.klass(animal,sp)

def region_of(u):
  return imp.region_for(u)

def main():
  syn=json.loads((ROOT/'source-data/bc-harvest/synopsis-gos-2026-2028.json').read_text())
  law=json.loads((ROOT/'source-data/bc-harvest/current-regulation-reference.json').read_text())
  pdf={rg:m['url'] for rg,m in syn['pdfs'].items()}
  S=defaultdict(list);L=defaultdict(list)
  for s in syn['rows']:
    if not s['parsed']:continue
    # "RACCOON, SKUNK" is one row for two species.
    names=[n.strip() for n in s['species'].split(',')] if re.fullmatch(r'[A-Z ]+(?:, [A-Z ]+)+',s['species']) else [s['species']]
    for name in names:
     sp=cmp.norm_species(name);f=cmp.fam(sp);cls=cmp.norm_class(s['class'],sp)
     for o,c in s['periods']:
      for u in s['units']:
        if u not in UNITS:continue  # "4-9 to 4-19": Region 4 has no 4-10 to 4-13
        S[(u,f)].append(dict(species=sp,cls=cls,method=s['method'],open=cmp.day(o),close=cmp.day(c),days=cmp.days(o,c),partial=bool(s['marked_units'].get(u)),
          bag=s['bag'],page=s['page'],region=s['region'],units_text=s['units_text'],url=pdf[s['region']]+'#page='+str(s['page'])))
  law_rows=[]
  for r in law['rows']:
    # "OPOSSUM; SKUNK", "SKUNK; RACCOON": one row for two species.
    if re.fullmatch(r"[A-Z ]+(?:; [A-Z ]+)+",r['animal'].strip()) and not re.search('GEESE|GROUSE',r['animal']):
      law_rows+=[dict(r,animal=a.strip()) for a in r['animal'].split(';')]
    else:law_rows.append(r)
  for r in law_rows:
    sp=imp.taxon(r['animal']) or ('Opossum' if r['animal'].strip().upper()=='OPOSSUM' else None)
    if not sp:continue
    f=cmp.fam(sp);cls=law_class(r['animal'],sp)
    rule=re.search(r'(?i)first|third|last|leap|preceding',r['season'])
    for o,c in (rule_dates(r['season']) if rule else imp.dates(r['season'])):
      for u,part in law_units(r['units'],r['region']).items():
        L[(u,f)].append(dict(species=sp,cls=cls,method='Youth Only' if re.search(r'(?i)youth',r['animal']) else 'General',
          open=cmp.day(o),close=cmp.day(c),days=cmp.days(o,c),partial=part,item=r['item'],schedule=r['region'],
          text=r['animal']+' · '+r['units']+' · '+r['season'],url=LAW_URL+'#Schedule'+str(r['region'])))
  # An either-sex season is a male season plus an antlerless season with the same dates.
  MALE={'Elk':'Bulls','Moose':'Bulls'}
  def split_either(rows,f):
    out=[]
    for x in rows:
      if x['cls']=='Either Sex' and f in ('Elk','Moose','White-tailed Deer','Mule Deer (Black-tailed)'):
        out+=[dict(x,cls=MALE.get(f,'Bucks')),dict(x,cls='Antlerless')]
      else:out.append(x)
    return out
  for k in list(S):S[k]=split_either(S[k],k[1])
  for k in list(L):L[k]=split_either(L[k],k[1])
  # Part 2 of each schedule sets bow-only and youth seasons and antler-class limits (spike-fork, 6 points ...).
  # A synopsis season it confirms counts as law; a law row it narrows takes the narrower class.
  P2=part2_texts();method_gaps=[]
  for (u,f),rows in S.items():
    sch=int(u.split('-')[0])
    for x in rows:
      plain_class=x['cls'] in ('Any','Bulls','Bucks','Antlerless','Either Sex','Rams')
      if x['method']=='General' and plain_class and not x['partial'] and any(y['days']>=x['days'] for y in L.get((u,f),[]) if y['cls']==x['cls']):continue
      p=part2_confirms(P2.get(sch,[]),f,u,x)
      if not p and x['method']!='General':
        # Part 2 sets the season but not the method (Bowen and Texada Islands, 2-16): the law season is general.
        g=part2_confirms(P2.get(sch,[]),f,u,dict(x,method='General'))
        if g:
          # Same dates in law, but the law does not limit them to this method: count the season as law-backed, report the method.
          L[(u,f)].append(dict(species=x['species'],cls=x['cls'],method=x['method'],open=x['open'],close=x['close'],days=x['days'],partial=x['partial'],item='Part 2',
            schedule=sch,text='Schedule '+str(sch)+' Part 2: '+g[:300],url=LAW_URL+'#Schedule'+str(sch)))
          method_gaps.append(dict(unit=u,family=f,species=x['species'],cls=x['cls'],method=x['method'],open=x['open'],close=x['close'],partial=x['partial'],
            page=x['page'],url=x['url'],law_text=g[:400],law_url=LAW_URL+'#Schedule'+str(sch)))
        continue
      if not p:continue
      narrowed=False
      for y in L.get((u,f),[]):
        if x['method']=='General' and y['days']&x['days'] and y['cls'] in ('Bulls','Bucks','Rams','Any') and y['method']=='General':
          y['cls']=x['cls'];y['part2']=p[:300];narrowed=True
        # A law season Part 2 limits to bows or to youth: same dates, method taken from Part 2.
        elif x['method']!='General' and y['days']==x['days'] and y['method']=='General' and cmp.compatible_class(x['cls'],y['cls']):
          y['method']=x['method'];y['part2']=p[:300];y['text']+=' + Schedule '+str(sch)+' Part 2';narrowed=True
        # A law season whose first days Part 2 limits to bows (Region 8 elk: Sept 1 - Oct 20, bow only Sept 1 - 9).
        elif x['method']=='Bow Only' and y['days']>x['days'] and y['method']=='General' and cmp.compatible_class(x['cls'],y['cls']) and not narrowed:
          rest=y['days']-x['days']
          o2=cmp.day(dt_label(min(rest))) if rest and max(rest)-min(rest)==len(rest)-1 else None
          L[(u,f)].append(dict(y,days=x['days'],open=x['open'],close=x['close'],method=x['method'],part2=p[:300],text=y['text']+' + Schedule '+str(sch)+' Part 2'))
          y['days']=rest;y['open']=o2 or y['open'];narrowed=True
      if not narrowed:
        L[(u,f)].append(dict(species=x['species'],cls=x['cls'],open=x['open'],close=x['close'],days=x['days'],partial=x['partial'],item='Part 2',schedule=sch,
          text='Schedule '+str(sch)+' Part 2: '+p[:300],url=LAW_URL+'#Schedule'+str(sch),method=x['method']))
  keys=sorted(set(S)|set(L),key=lambda k:(int(k[0].split('-')[0]),int(k[0].split('-')[1]),k[1]))
  issues=[]
  def describe(rows):
    return '; '.join(sorted({x['cls']+' '+x['open']+(' – '+x['close'] if x['close'] else '')+(' (part of unit)' if x['partial'] else '')+(' · '+x['method'] if x.get('method') not in (None,'General') else '') for x in rows})) or 'No season'
  for k in keys:
    u,f=k;s=S.get(k,[]);l=L.get(k,[])
    # Seasons are compared by class and method (general, bow only, youth), as days of the licence year.
    classes=defaultdict(lambda:[[],[]])
    for x in s:classes[(x['cls'],x['method'].replace('Youth Bow Only','Youth Only'))][0].append(x)
    for x in l:
      m=x['method'].replace('Youth Bow Only','Youth Only')
      key=next((c for c in classes if c[1]==m and cmp.compatible_class(c[0],x['cls']) and c[0]!='Any'),(x['cls'],m))
      classes[key][1].append(x)
    for (cls,meth),(ss,ll) in list(classes.items()):
      if meth=='Youth Only' and ss:
        gen=classes.get((cls,'General'),[[],[]])[1]
        gd=set().union(*[x['days'] for x in gen]) if gen else set()
        ss[:]=[x for x in ss if not x['days']<=gd or any(y['days']==x['days'] for y in ll)]
        if not ss and not ll:continue
      sd=set().union(*[x['days'] for x in ss]) if ss else set();ld=set().union(*[x['days'] for x in ll]) if ll else set()
      if sd==ld:continue
      if ss and not ll:kind='synopsis-only'
      elif ll and not ss:kind='law-only'
      else:kind='dates'
      issues.append(dict(unit=u,region=region_of(u),family=f,species=(ss or ll)[0]['species'],cls=cls,method=meth,kind=kind,
        synopsis=describe(ss),law=describe(ll),synopsis_url=(ss[0]['url'] if ss else pdf[region_of(u)]),law_url=(ll[0]['url'] if ll else LAW_URL+'#Schedule'+u.split('-')[0]),
        law_items=sorted({x['item'] for x in ll}),synopsis_rows=[{k2:x[k2] for k2 in ('cls','method','open','close','partial','bag','page','units_text')} for x in ss],
        law_rows=[{k2:x[k2] for k2 in ('cls','method','open','close','partial','item','text')} for x in ll],
        region5_deer=region_of(u)=='5' and f in DEER))
  # A class that only one source has, with identical dates in the other source under a different class, is a class difference.
  by=defaultdict(list)
  for i in issues:by[(i['unit'],i['family'])].append(i)
  for grp in by.values():
    so=[i for i in grp if i['kind']=='synopsis-only'];lo=[i for i in grp if i['kind']=='law-only']
    for a in so:
      for b in lo:
        if {r['open'] for r in a['synopsis_rows']}&{r['open'] for r in b['law_rows']}:a['kind']=b['kind']='class';a['pair']=b['cls'];b['pair']=a['cls']
  # Method gaps: one issue per unit, class and method.
  mg=defaultdict(list)
  for x in method_gaps:mg[(x['unit'],x['family'],x['cls'],x['method'])].append(x)
  for (u,f,cls,meth),xs in mg.items():
    issues.append(dict(unit=u,region=region_of(u),family=f,species=xs[0]['species'],cls=cls,method=meth,kind='method',
      synopsis='; '.join(sorted({cls+' '+x['open']+' – '+x['close']+(' (part of unit)' if x['partial'] else '')+' · '+meth for x in xs})),
      law='; '.join(sorted({cls+' '+x['open']+' – '+x['close']+(' (part of unit)' if x['partial'] else '')+' · any legal weapon' for x in xs})),
      synopsis_url=xs[0]['url'],law_url=xs[0]['law_url'],law_items=['Part 2'],
      synopsis_rows=[{'cls':cls,'method':meth,'open':x['open'],'close':x['close'],'partial':x['partial'],'bag':'','page':x['page'],'units_text':u} for x in xs],
      law_rows=[{'cls':cls,'method':'General','open':x['open'],'close':x['close'],'partial':x['partial'],'item':'Part 2','text':x['law_text']} for x in xs],
      region5_deer=region_of(u)=='5' and f in DEER))
  out=dict(law_current=LAW_CURRENT,law_url=LAW_URL,synopsis=pdf,counts=Counter(i['kind'] for i in issues),issues=issues)
  (ROOT/'source-data/bc-harvest/synopsis-law-audit.json').write_text(json.dumps(out,ensure_ascii=False,indent=0)+'\n')
  print(len(issues),'mismatches',dict(Counter(i['kind'] for i in issues)))
  return out

if __name__=='__main__':main()
