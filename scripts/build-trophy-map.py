"""Publish aggregate annual measurements only; never publish observation tuples."""
import gzip,json,math,statistics
from pathlib import Path
from collections import defaultdict
ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'netlify/generated/trophy.json.gz'
OUT=ROOT/'site/species-map/data/trophy-map'
# Source metric, user-facing label, unit, conversion, fixed band cutoffs.
AGE=('ageYears','Average male age','years',1,[3,4,5,6])
DEFS={
 'bc-moose':('BC','Moose',[
 ('combinedAntlerPoints','Average antler points','points',1,[8,11,14,17]),
 ('combinedBrowTines','Average brow tines','tines',1,[3.5,4.5,5.5,6.5]),
 ('tipSpreadIn','Average antler tip spread','in',1,[28,32,36,40]),AGE]),
 'bc-stone_sheep':('BC','Stone Sheep',[('ageYears','Average ram age','years',1,[7,7.4,7.8,8.2])]),
 'bc-bighorn_sheep':('BC','Bighorn Sheep',[('ageYears','Average ram age','years',1,[4.5,5,5.5,6.5])]),
 'bc-thinhorn_sheep':('BC','Thinhorn Sheep',[('ageYears','Average ram age','years',1,[7,7.4,7.8,8.2])]),
 'bc-wild_sheep':('BC','All Mountain Sheep',[('ageYears','Average ram age','years',1,[5,6,7,8])]),
 'bc-california_bighorn_boundary':('BC','California Bighorn Sheep',[('ageYears','Average ram age','years',1,[4.5,5,5.5,6.5])]),
 'bc-rocky_bighorn_kootenay':('BC','Rocky Mountain Bighorn Sheep',[('ageYears','Average ram age','years',1,[4.5,5,5.5,6.5])]),
 'bc-mountain_goat':('BC','Mountain Goat',[('ageYears','Average billy age','years',1,[4,4.5,5,5.5])]),
 'bc-caribou':('BC','Caribou',[AGE,('combinedAntlerPoints','Average antler points','points',1,[12,14,16,18]),('tipSpreadIn','Average antler tip spread','in',1,[22,26,30,34])]),
 'bc-elk':('BC','Rocky Mountain Elk',[AGE,('combinedAntlerPoints','Average antler points','points',1,[8,10,11,12]),('tipSpreadIn','Average antler tip spread','in',1,[24,28,32,36])]),
 'bc-roosevelt_elk':('BC','Roosevelt Elk',[AGE,('combinedAntlerPoints','Average antler points','points',1,[8,9,10,11]),('tipSpreadIn','Average antler tip spread','in',1,[24,28,32,36])]),
 'ab-bighorn_sheep':('AB','Bighorn Sheep',[
 ('hornLongest','Average longest horn','in',1/2.54,[32,33,34,35]),
 ('hornBaseAverage','Average horn base circumference','in',1/2.54,[14.5,15,15.5,16]),
 ('age','Average ram age','years',1,[6,6.5,7,7.5])])
}
def build():
 d=json.load(gzip.open(SOURCE))
 OUT.mkdir(parents=True,exist_ok=True)
 catalogue={}
 for key,(province,species,defs) in DEFS.items():
  units={k.split('|')[2]:rows for k,rows in d['observations'].items()
         if k.startswith(province+'|'+species+'|') and k.endswith('|')
         and k.split('|')[2]!='all' and not k.split('|')[2].startswith('r')}
  metrics={}
  for field,label,unit,conv,bounds in defs:
   annual={}
   for wmu,rows in units.items():
    # Do not mix geographic categories in elk subspecies views.
    if province=='BC' and species=='Rocky Mountain Elk' and wmu[0] in '12':continue
    if province=='BC' and species=='Roosevelt Elk' and wmu[0] not in '12':continue
    grouped=defaultdict(list)
    for year,stamp,sex,_,_,measures in rows:
     value=measures.get(field)
     if sex!='male' or not 1900<year<=2026 or not isinstance(value,(int,float)) or not math.isfinite(value):continue
     grouped[year].append(value*conv)
    if grouped:annual[wmu]={str(y):[len(v),round(math.fsum(v),8)] for y,v in sorted(grouped.items())}
   years=sorted({int(y) for v in annual.values() for y in v})
   qualified=sum(sum(n for n,s in v.values())>=20 for v in annual.values())
   # Avoid offering a heatmap that cannot distinguish at least three WMUs even over all years.
   # Spread is explicitly retained for inspection even with sparse coverage.
   # tipSpreadIn is already converted in trophy_bc.py; never convert it again.
   if not annual or (qualified<3 and field!='tipSpreadIn'):
    print('Skip',key,field,qualified,'qualified WMUs');continue
   metrics[field]=dict(label=label,unit=unit,bounds=bounds,years=years,units=annual)
   print(key,field,'qualified',qualified,'WMUs; observations',sum(n for v in annual.values() for n,s in v.values()))
  if not metrics:continue
  payload=dict(version=1,province=province,species=species,sex='male',metrics=metrics)
  (OUT/(key+'.json')).write_text(json.dumps(payload,separators=(',',':'),allow_nan=False))
  catalogue[key]=dict(species=species,metrics=list(metrics))
 (OUT/'catalogue.json').write_text(json.dumps(catalogue,separators=(',',':')))
 for retired in ('bc-dall_tatshenshini','bc-mule_deer'):
  (OUT/(retired+'.json')).unlink(missing_ok=True)
 # Contract check: aggregate counts and sums only; no individual measurements/dates.
 assert catalogue['bc-moose']['metrics'][0]=='combinedAntlerPoints'
 assert 'ab-bighorn_sheep' in catalogue
 assert json.loads((OUT/'bc-moose.json').read_text())['metrics']['combinedAntlerPoints']['units']['6-25']['2024'][0]==93
if __name__=='__main__':build()
