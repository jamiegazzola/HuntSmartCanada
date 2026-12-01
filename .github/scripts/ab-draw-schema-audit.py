import json,collections,pathlib,re
from pathlib import Path
old=json.loads(Path("AlbertaData.json").read_text())
print("AB_SCHEMA "+json.dumps({"rows":len(old),"fields":dict(collections.Counter(k for r in old for k in r)),"sample":old[:5],"years":dict(collections.Counter(r["year"] for r in old)),"categories":sorted(set((r["species"],r["draw"]) for r in old))}),flush=True)
index=collections.defaultdict(set)
for r in old:
    m=re.match(r"^(\d{3})\b",str(r.get("huntCode","")))
    if m and r.get("year")==2024 and str(r.get("wmu","")).isdigit():
        index[(r["species"],r["draw"],m[1])].add(r["wmu"])
print("AB_GROUP_MAPPING "+json.dumps({"examples":[[list(k),list(v)] for k,v in index.items() if k[2] in ["110","120","715","861","860","825","306","509","710"]],"ambiguous":[[list(k),list(v)] for k,v in index.items() if len(v)>1][:40],"count":len(index)}),flush=True)
for y in [2025,2026]:
    files=sorted(Path(f"audit-data/alberta-relm/{y}").glob("*.json"))
    assert len(files)==9
    for path in files:
        raw=json.loads(path.read_text()); d=[]
        for t in raw["tables"]:
            rows=t["rows"]; headers=rows[0]; first=[r for r in rows[1:] if re.match(r"^\d{3}\s+-",r[0])]
            special=[r for r in rows[1:] if r[0] and not re.match(r"^\d{3}\s+-|^\*|^Subtotal$|^Grand Total$",r[0])]
            d.append({"draw":t["draw"],"choices":len(first),"first":first[:2],"last":first[-3:],"nonstandard":special[:5]})
        print("AB_NEW_SCHEMA "+json.dumps({"year":y,"species":raw["species"],"draws":d}),flush=True)
