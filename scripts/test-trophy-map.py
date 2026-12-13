"""Check the map aggregates against the function-only inspection data."""
import gzip,json,math,runpy
from pathlib import Path
from collections import defaultdict
module=runpy.run_path(str(Path(__file__).with_name("build-trophy-map.py")))
DEFS,OUT,SOURCE=module["DEFS"],module["OUT"],module["SOURCE"]
data=json.load(gzip.open(SOURCE))
catalogue=json.loads((OUT/"catalogue.json").read_text())
for retired in ("bc-dall_tatshenshini","bc-mule_deer"):
 assert retired not in DEFS and retired not in catalogue and not (OUT/(retired+".json")).exists(),retired
# Underlying inspection data remains available for historical research.
assert len(data["observations"]["BC|Dall Sheep|all|"])==404
assert len(data["observations"]["BC|Mule Deer|all|"])>0
boundary={p:{str(f["properties"].get("wmu_id") or f["properties"].get("WMUNIT_NUM")) for f in fc["features"]} for p,fc in [
 ("BC",json.loads(Path("site/map-tiles/bc-success-boundaries.json").read_text())["bc"]["index"]),
 ("AB",json.loads(Path("site/map-tiles/ab-trophy-boundaries.json").read_text()))]}
count=0
for key,entry in catalogue.items():
 p,s,defs=DEFS[key]
 actual=json.loads((OUT/(key+".json")).read_text())
 assert set(actual)=={"version","province","species","sex","metrics"}
 assert actual["sex"]=="male" and actual["province"]==p
 assert list(actual["metrics"])==entry["metrics"]
 for field,metric in actual["metrics"].items():
  definition=next(d for d in defs if d[0]==field)
  assert metric["bounds"]==sorted(set(metric["bounds"]))
  if field=="tipSpreadIn":assert metric["unit"]=="in" and definition[3]==1
  assert set(metric["units"])<=boundary[p],(key,field,set(metric["units"])-boundary[p])
  expected={}
  for wmu,years in metric["units"].items():
   rows=data["observations"][p+"|"+s+"|"+wmu+"|"]
   bins=defaultdict(list)
   for year,date,sex,unit,region,values in rows:
    v=values.get(field)
    if sex=="male" and 1900<year<=2026 and isinstance(v,(int,float)) and math.isfinite(v):
     bins[str(year)].append(v*definition[3])
   assert set(years)==set(bins)
   for y,(n,total) in years.items():
    assert n==len(bins[y]) and math.isclose(total,math.fsum(bins[y]),abs_tol=1e-7)
    count+=n
  assert field=="tipSpreadIn" or sum(sum(n for n,total in years.values())>=20 for years in metric["units"].values())>=3
  assert sorted({int(y) for ys in metric["units"].values() for y in ys})==metric["years"]
print("PASS",len(catalogue),"species/subspecies datasets,",count,"metric observations reconciled; all geographic keys and aggregate-only schema verified")

for key in ["bc-moose","bc-caribou","bc-elk","bc-roosevelt_elk"]:
 assert "tipSpreadIn" in catalogue[key]["metrics"],key
spread=json.loads((OUT/"bc-moose.json").read_text())["metrics"]["tipSpreadIn"]["units"]["6-25"]
n=sum(n for n,total in spread.values())
mean=sum(total for n,total in spread.values())/n
assert n==133 and round(mean,2)==38.74,(n,mean)
print("PASS moose 6-25 spread:",round(mean,2),"inches,",n,"measurements")
