#!/usr/bin/env python3
"""Build resident harvest history with exact geographic aggregation and original estimates."""
import json, pathlib, collections, math, re, argparse
from pathlib import Path
def key(value):
    parts=re.split(r"\s*[/,]\s*",str(value).strip())
    assert parts and all(re.fullmatch(r"\d{3}[A-Z]?",p) for p in parts),value
    return "/".join(sorted(set(parts)))
def main():
    p=argparse.ArgumentParser();p.add_argument("--out",type=Path,default=Path("site"));args=p.parse_args()
    original=json.loads(Path("alberta_harvest_master.json").read_text())["harvest_by_species"]
    current=json.loads(Path("source-data/alberta-harvest/2025-resident.json").read_text())
    assert current["edition"]==2025 and current["license"]=="Open Government Licence - Alberta"
    expected={"elk":1534,"moose":1601,"mule_deer":1750,"white_tailed_deer":1766,"antelope":80}
    output={"edition":2025,"scope":"Resident general and special licences combined. Grouped areas kept separate; not draw-specific.","source2025":{s:v["source"] for s,v in current["species"].items()},"species":{},"bison":[]}
    for name,count in expected.items():
        base=original[name]["records"];added=current["species"][name]["records"]
        assert len(base)==count and set(r["year"] for r in base)==set(range(2015,2025))
        assert all(r["year"]==2025 for r in added)
        by=collections.defaultdict(dict);invalid=[];conflicts=[]
        for row in base+added:
            area=key(row.get("wmu",row.get("wmu_group")));year=str(row["year"])
            rate=row["success_rate_percent"]
            if rate is None:continue
            if not isinstance(rate,(float,int)) or not math.isfinite(rate) or not 0<=rate<=100:
                invalid.append([area,year,rate]);continue
            if year in by[area] and by[area][year]!=rate:
                conflicts.append([area,year,by[area][year],rate]);continue
            by[area][year]=rate
        # Conflicting historical values are withheld, never arbitrarily selected.
        for area,year,*_ in conflicts: by[area].pop(year,None)
        output["species"][name]={a:v for a,v in sorted(by.items()) if v}
        print("AB_HARVEST_HISTORY "+json.dumps({"species":name,"archive":len(base),"official2025":len(added),"areas":len(by),"invalid":invalid,"conflicts":conflicts}),flush=True)
    for row in original["wood_bison"]["records"]:
        if row["season_status"]=="Open" and row["success_rate_percent"] is not None and 0<=row["success_rate_percent"]<=100:
            output["bison"].append({"season":row["season_year"],"pct":row["success_rate_percent"]})
    args.out.mkdir(exist_ok=True,parents=True)
    (args.out/"ab-harvest-history.json").write_text(json.dumps(output,separators=(",",":"))+"\n")
if __name__=="__main__":main()
