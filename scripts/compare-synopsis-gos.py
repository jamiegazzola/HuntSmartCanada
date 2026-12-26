"""Compare every General Open Season in the 2026-2028 synopsis with what the app shows.

Inputs:
  source-data/bc-harvest/synopsis-gos-2026-2028.json  (scripts/parse-synopsis-gos.py)
  bc-open-seasons.js  BC_OS_DATA_RAW (mapped season rows) and HS_GOS_REFERENCE_ROWS (partial-area references)
For each unit x species x season in the synopsis it reports:
  ok          the app shows the same dates (class/method compatible)
  missing     the app shows no season for that species in that unit on those dates
  class       same dates, different class
  method      same dates and class, different method (bow only, youth only ...)
and every app season that no synopsis row supports ("extra").
Writes source-data/bc-harvest/synopsis-gos-audit.json.
"""
import json,re,sys,importlib.util
from pathlib import Path
from collections import defaultdict,Counter
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('imp',ROOT/'scripts/import-bc-gos-current.py');imp=importlib.util.module_from_spec(spec);spec.loader.exec_module(imp)

def app_rows():
  L=(ROOT/'bc-open-seasons.js').read_text().split('\n')
  get=lambda name:next(json.loads(l[l.index('=')+1:].strip().rstrip(';')) for l in L if l.startswith('const '+name+' ='))
  return get('BC_OS_DATA_RAW'),get('HS_GOS_REFERENCE_ROWS')

def norm_species(s):
  s=re.sub(r'\s+',' ',s.replace('’',"'")).strip()
  fixes={'GRAY (Hungarian) PARTRIDGE':'GRAY PARTRIDGE (Hungarian)','DUSKY (Blue) GROUSE':'GROUSE: DUSKY (Blue)','GROUSE: SOOTY/DUSKY':'GROUSE: SOOTY/DUSKY (Blue)',
         'SPRUCE':'SPRUCE GROUSE','GROUSE: SPRUCE & RUFFED':'SPRUCE & RUFFED GROUSE','SKUNK, RACCOON':'RACCOON, SKUNK'}
  s=fixes.get(s,s)
  return imp.taxon(s) or s.title()

def fam(s):
  s=imp.family(s)
  return {'Grouse: Sooty (Blue) & Ruffed':'Grouse','Grouse: Dusky (Blue), Ruffed & Spruce':'Grouse','Dusky (Blue) Grouse':'Grouse','Sooty (Blue) Grouse':'Grouse',
          'Spruce & Ruffed Grouse':'Grouse','Spruce Grouse':'Grouse','Ruffed Grouse':'Grouse','Grouse: Sooty/Dusky (Blue)':'Grouse','Grouse: Dusky':'Grouse','Grouse: Sooty':'Grouse',
          'Pheasant (Cocks)':'Pheasant','Raccoon, Skunk':'Raccoon','Opossum, Skunk':'Skunk','Quail':'California Quail'}.get(s,s)

def day(d):return re.sub(r',\s*\d{4}','',d or '').replace('Sep ','Sept ').strip()
def norm_class(c,species):
  c=re.sub(r'^[^A-Za-z0-9]+','',c or '').strip()
  c=re.sub(r'^[HsSt]+(?=\d|[A-Z][a-z])','',c).strip()
  return imp.pdf_class(c,species) or c or 'Any'
def norm_method(m):
  m=(m or '').lower()
  for k in ('youth/senior','youth bow','youth','bow','shotgun','archery'):
    if k in m:return {'youth/senior':'Youth/Senior Only','youth bow':'Youth Bow Only','youth':'Youth Only','bow':'Bow Only','shotgun':'Shotgun Only','archery':'Bow Only'}[k]
  return 'unknown' if 'verify method' in m else 'General'

MONTHS=['Apr','May','June','July','Aug','Sept','Oct','Nov','Dec','Jan','Feb','Mar']
LEN=[30,31,30,31,31,30,31,30,31,31,29,31]
def ordinal(d):
  m=re.match(r'(Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sept?|Oct|Nov|Dec)\w*\.?\s+(\d+)',day(d))
  if not m:return None
  k={'Jun':'June','Jul':'July','Sep':'Sept'}.get(m.group(1),m.group(1));i=MONTHS.index(k)
  return sum(LEN[:i])+int(m.group(2))-1
def days(o,c):
  """Days of the licence year (Apr 1 = 0) a season covers; 'No closed season' covers all."""
  if (o or '').lower().startswith('no closed') or (not o and not c):return set(range(366))
  a,b=ordinal(o),ordinal(c)
  if a is None or b is None:return set()
  return set(range(a,b+1)) if a<=b else set(range(a,366))|set(range(0,b+1))
def compatible_class(a,b):
  return a==b or 'Any' in (a,b) or imp.compatible(a,b) or imp.compatible(b,a)
def compatible_method(a,b):
  return a==b or 'unknown' in (a,b)
def fmt(ds):
  if not ds:return ''
  ds=sorted(ds);runs=[];st=pr=ds[0]
  for x in ds[1:]+[None]:
    if x!=None and x==pr+1:pr=x;continue
    runs.append((st,pr));st=pr=x
  name=lambda n:next(MONTHS[i]+' '+str(n-sum(LEN[:i])+1) for i in range(12) if n<sum(LEN[:i+1]))
  return ', '.join(name(a)+' - '+name(b) for a,b in runs)

def main():
  syn=json.loads((ROOT/'source-data/bc-harvest/synopsis-gos-2026-2028.json').read_text())
  data,refs=app_rows()
  app=defaultdict(list)  # (unit, family) -> app seasons
  for i,r in enumerate(data):
    for u in [x.strip() for x in r['management_units'].split(',')]:
      app[(u,fam(r['species']))].append(dict(src='map',i=i,open=r['season_open'],close=r['season_close'],days=days(r['season_open'],r['season_close']),
        cls=r['class'],method=norm_method(r['weapon_type']),species=r['species']))
  for i,r in enumerate(refs):
    ds=imp.dates(r['season']) or [('','')]
    for u in r['units']:
      for o,c in ds:app[(u,fam(r['species']))].append(dict(src='reference',i=i,open=o,close=c,days=days(o,c),cls=r['cls'],method=norm_method(r['method']),species=r['species'],text=r['season']))
  synu=defaultdict(list);findings=[];skipped=[]
  for s in syn['rows']:
    if not s['parsed']:skipped.append(s);continue
    sp=norm_species(s['species']);f=fam(sp);cls=norm_class(s['class'],sp);meth=norm_method(s['method'])
    for o,c in s['periods']:
      d=days(o,c)
      for u in s['units']:
        synu[(u,f)].append(dict(days=d,cls=cls,method=meth))
        cands=app.get((u,f),[])
        good=set().union(*[a['days'] for a in cands if compatible_class(cls,a['cls']) and compatible_method(meth,a['method'])])
        anyc=set().union(*[a['days'] for a in cands])
        if d<=good:status='ok'
        elif d<=anyc:
          same_cls=set().union(*[a['days'] for a in cands if compatible_class(cls,a['cls'])])
          status='method' if d<=same_cls else 'class'
        elif d&good:status='dates'
        else:status='missing'
        findings.append(dict(status=status,region=s['region'],page=s['page'],unit=u,species=sp,family=f,cls=cls,method=meth,open=o,close=c,
          not_in_app=fmt(d-good),partial=s['marked_units'].get(u,''),synopsis_units=s['units_text'],bag=s['bag'],footnotes=s['footnotes'],
          app=[{k2:a[k2] for k2 in ('src','i','open','close','cls','method')} for a in cands]))
  extra=[]
  for (u,f),cands in app.items():
    for a in cands:
      cover=set().union(*[x['days'] for x in synu.get((u,f),[]) if compatible_class(x['cls'],a['cls']) and compatible_method(x['method'],a['method'])])
      left=a['days']-cover
      if left:extra.append(dict(unit=u,family=f,species=a['species'],src=a['src'],i=a['i'],open=a['open'],close=a['close'],cls=a['cls'],method=a['method'],
        not_in_synopsis=fmt(left),synopsis_has_species_in_unit=bool(synu.get((u,f)))))
  out=dict(findings=findings,extra=extra,skipped=[{k:s[k] for k in ('region','page','species','units_text','dates_text')} for s in skipped])
  (ROOT/'source-data/bc-harvest/synopsis-gos-audit.json').write_text(json.dumps(out,ensure_ascii=False,indent=0)+'\n')
  print(Counter(f['status'] for f in findings),'extra',len(extra),'skipped rows',len(skipped))
  return out

if __name__=='__main__':main()
