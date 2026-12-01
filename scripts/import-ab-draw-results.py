#!/usr/bin/env python3
"""Import captured public AlbertaRELM tables, keeping source labels and exact choice IDs."""
import argparse, collections, json, pathlib, re, hashlib, math
from pathlib import Path
ALIASES={
"Pronghorn Archery Draw":"Antelope Archery Draw",
"Class 1 Pronghorn Draw":"Trophy Antelope Draw",
"Class 2 Pronghorn Draw":"Non-Trophy Antelope Draw",
"Class 2 Sheep Draw":"Non-Trophy Sheep Draw",
"NR Class 1 Sheep":"NR Trophy Sheep",
**{f"WMU {x} Class 1 Sheep Draw":f"WMU {x} Trophy Sheep Draw" for x in ["410","437","408","444/446","438"]}
}
def integer(s):
    if not re.fullmatch(r"\d[\d,]*",s): raise ValueError(f"Not an integer: {s!r}")
    return int(s.replace(",",""))
def canonical(d): return ALIASES.get(d,d)
def label_area(label,choice):
    m=re.match(r"^\d{3}\s+-\s+WMU\s+(\d{3})\b",label)
    return m[1] if m else choice
def norm(s): return re.sub(r"\s+"," ",s.strip().lower())
def main():
    ap=argparse.ArgumentParser();ap.add_argument("--source",type=Path,default=Path("source-data/alberta-relm"));ap.add_argument("--out",type=Path,default=Path("audit-out"));args=ap.parse_args()
    old=json.loads(Path("AlbertaData.json").read_text());assert max(r["year"] for r in old)==2024
    # Preserve the old archive; new records use the latest historical exact category and area identity.
    known=collections.defaultdict(set)
    for r in old:
        if r["year"]!=2024: continue
        match=re.match(r"^(\d{3})\b",str(r["huntCode"]))
        if match and re.fullmatch(r"\d{3}",str(r["wmu"])):
            known[(r["species"],norm(r["draw"]),match[1],norm(r["huntCode"]))].add(str(r["wmu"]))
    out=[]; manifest=[]; issues=[]; active=set(); allkeys=set()
    for year in [2025,2026]:
        paths=sorted((args.source/str(year)).glob("*.json"));assert len(paths)==9
        yearrows=[];tables=0;choices=set()
        for path in paths:
            data=path.read_bytes(); doc=json.loads(data);assert doc["year"]==year
            species=doc["species"];file_count=0
            for table in doc["tables"]:
                source_draw=table["draw"];draw=canonical(source_draw);tables+=1
                raw=table["rows"];header=raw[0]
                assert header in [["Hunt Code*","Season Dates","Quota*","Point Balance*","Draw Applicants*","Unsuccessful Applicants*","% Drawn*","Total Applicants*"],["Hunt Code*","Quota*","Point Balance*","Draw Applicants*","Unsuccessful Applicants*","% Drawn*","Total Applicants*"]],(species,year,header)
                has_dates=len(header)==8
                current=None;subset=[];allrows=[];grand_seen=False
                def totals(rows): return [sum(r[k] for r in rows) for k in ("drawApplicants","unsuccessful","totalApplicants")]
                for row0 in raw[1:]:
                    assert len(row0)==len(header)
                    row=row0 if has_dates else [row0[0],"",*row0[1:]]
                    label,season,quota,points,drawn,unsuccess,pct,total=row
                    if label in ("Subtotal","Grand Total"):
                        expected=[integer(x) for x in [drawn,unsuccess,total]]
                        relevant=subset if label=="Subtotal" else allrows
                        actual=totals(relevant)
                        if expected!=actual:
                            assert year==2025 and source_draw=="WMU 212 Antlerless Elk Draw",(year,species,source_draw,label,expected,actual)
                            issues.append({"year":year,"draw":draw,"choice":current[0] if current and label=="Subtotal" else None,"scope":label,"published":expected,"sumOfPriorityRows":actual})
                            for r in relevant:r["sourceIssue"]="Official 2025 WMU 212 elk subtotals do not fully reconcile with priority rows."
                        if label=="Subtotal": subset=[]; current=None
                        else:grand_seen=True
                        continue
                    if label.startswith("*") or (not label and not points and not drawn.strip("-")):continue
                    if label:
                        match=re.match(r"^(\d{3})(?:\s+-\s+.+)?$",label)
                        assert match,(species,year,label)
                        code=match[1]
                        assert current is None and not subset
                        q=integer(quota)
                        if code!="999":
                            area=label_area(label,code)
                            prev=known.get((species,norm(draw),code,norm(label)),set())
                            if len(prev)==1: area=next(iter(prev))
                            elif len(prev)>1: raise ValueError(f"Ambiguous historical mapping {label}")
                        else:area="999"
                        current=(code,label,season,q,area)
                    if not points:
                        assert not drawn or not drawn.strip("-"),row
                        continue
                    assert current is not None,(species,source_draw,row)
                    code,full_label,season,q,area=current
                    p,a,u,n=map(integer,[points,drawn,unsuccess,total])
                    percentage=float(pct.rstrip("%"));assert a+u==n and 0<=percentage<=100
                    assert not n or abs(percentage-100*a/n)<=0.011,(species,year,full_label,p)
                    rec={"year":year,"species":species,"draw":draw,"sourceDraw":source_draw,"huntCode":full_label,"wmu":area,"season":re.sub(r"\s+"," ",season).strip(),"quota":q,"pointBalance":p,"drawApplicants":a,"unsuccessful":u,"pctDrawn":percentage,"totalApplicants":n}
                    subset.append(rec);allrows.append(rec)
                assert grand_seen and not subset
                for rec in allrows:
                    code=rec["huntCode"][:3]
                    if code=="999":continue
                    identity=(year,species,draw,code,rec["pointBalance"])
                    assert identity not in allkeys,identity
                    allkeys.add(identity);choices.add((species,draw,code))
                    yearrows.append(rec);file_count+=1
                    if year==2026 and rec["quota"]>0:active.add(species+"||"+rec["wmu"])
            manifest.append({"year":year,"species":species,"url":doc["source"],"sha256":hashlib.sha256(data).hexdigest(),"rows":file_count})
        assert tables==26 and len(choices)==(913 if year==2025 else 976),(year,len(choices),tables)
        print("AB_IMPORTED_YEAR "+json.dumps({"year":year,"rows":len(yearrows),"choices":len(choices),"tables":tables}),flush=True)
        out.extend(yearrows)
    assert len(issues)==4,issues
    known_terrain=json.loads(Path("ab_terrain.json").read_text())
    missing=sorted(active-set(known_terrain))
    assert not missing, f'Missing terrain write-ups for active 2026 catalogue: {missing}'
    args.out.mkdir(exist_ok=True,parents=True)
    (args.out/"AlbertaData.json").write_text(json.dumps(old+out,separators=(",",":"),ensure_ascii=False)+"\n")
    (args.out/"ab-draw-import-provenance.json").write_text(json.dumps({"sources":manifest,"issues":issues,"aliases":ALIASES,"terrainMissing":missing,"activePairs":len(active)},indent=2)+"\n")
    print("AB_IMPORT_RESULT "+json.dumps({"originalRows":len(old),"newRows":len(out),"totalRows":len(old)+len(out),"activePairs":len(active),"terrainMissing":missing,"sourceIssues":issues}),flush=True)
if __name__=="__main__":main()
