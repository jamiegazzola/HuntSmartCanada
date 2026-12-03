"""Publish public aggregate WMU datasets as species-scoped lazy-load assets."""
import gzip,hashlib,json,math,re
from pathlib import Path
sources=[
 ("bc","source-data/bc-harvest/resident-wmu-1976-2024.json.gz","51e1c64b802015b03eb5c828e7f9b6baa00c7c65795da1af5e2c40666fba13c5",2381,63899,1976,2024),
 ("ab","source-data/alberta-harvest/resident-archive-2010-2025.json.gz","ccdeb5bebf99bd27c4faf3f5dbd875f042de2c0809a030efa74f95ba3a101f75",895,11743,2010,2025),
]
supplement_blob=Path("source-data/bc-harvest/official-supplement-1976-2024.json.gz").read_bytes()
assert hashlib.sha256(supplement_blob).hexdigest()=="8e5ab41065e83474bca242902764c58b718feab9a7a4e5c61096e21b4b3ff8c2"
supplement=json.loads(gzip.decompress(supplement_blob))
assert supplement["schema"]==1
for prov,path,sha,group_count,row_count,first,last in sources:
 blob=Path(path).read_bytes()
 assert hashlib.sha256(blob).hexdigest()==sha
 d=json.loads(gzip.decompress(blob))
 assert d["schema"]==1 and len(d["groups"])==group_count and sum(len(v) for v in d["groups"].values())==row_count
 species={}
 for key,rows in d["groups"].items():
  s,area=key.split("|")
  assert re.fullmatch(r"[A-Za-z-]+",s)
  assert all(re.fullmatch(r"\d{3}[A-Z]?",a) for a in area.split("/"))
  assert len({r[0] for r in rows})==len(rows)
  assert sorted(rows,key=lambda r:r[0])==rows
  for row in rows:
   assert len(row)==(4 if prov=="bc" else 5) and first<=row[0]<=last
   for val in row[1:4 if prov=="bc" else 3]:
    assert val is None or (isinstance(val,(int,float)) and math.isfinite(val) and val>=0)
   if prov=="ab":
    assert row[2] is None or row[2]<=100
    assert 0<=row[3]<len(d["sources"]) and row[4]>0
    if s=="bighorn-sheep": assert row[2] is None
  species.setdefault(s,{})[area]=rows
 dest=Path("site/public-harvest-history")/prov
 dest.mkdir(parents=True,exist_ok=True)
 for s,areas in species.items():
  output={"schema":1,"species":s,"source":d["source"],"areas":areas}
  if prov=="bc":
   for field in ("official","nonresident"):
    output[field]={key.split("|")[1]:rows for key,rows in supplement[field].items() if key.startswith(s+"|")}
    for area,rows in output[field].items():
     assert len({row[0] for row in rows})==len(rows)
     assert all(len(row)==4 and 1976<=row[0]<=2024 and all(v is None or (type(v) is int and v>=0) for v in row[1:]) for row in rows)
  if prov=="ab":output["sources"]=d["sources"]
  (dest/(s+".json")).write_text(json.dumps(output,separators=(",",":"),allow_nan=False))
 print("Public "+prov+" history: "+str(row_count)+" annual records, "+str(group_count)+" groups, "+str(len(species))+" species")

# Reviewed official statute reference; never used to color current legal hunting areas.
reference=Path("source-data/bc-harvest/current-regulation-reference.json").read_bytes()
assert hashlib.sha256(reference).hexdigest()=="1fe25c87c9f4d556df66ac1345a3b06beba6820b0a16c7e3d4378a25483ac614"
reg=json.loads(reference)
assert reg["schema"]==1 and reg["consolidation"]=="2026-11-17" and len(reg["rows"])==317
assert set(row["region"] for row in reg["rows"])==set(range(1,9))
Path("site/public-harvest-history/bc/current-regulation-reference.json").write_bytes(reference)

blob=Path("source-data/bc-harvest/population-2022.json").read_bytes()
assert hashlib.sha256(blob).hexdigest()=="9384b40c18e8227ca4f3585a0ae675031cceae4f958096175da3c1e62ea82f43"
Path("site/public-harvest-history/bc/population-2022.json").write_bytes(blob)

blob=Path("source-data/bc-harvest/stone-sheep-study.json").read_bytes()
assert hashlib.sha256(blob).hexdigest()=="fdb43da597d5a0cf4bfb22d9a2fa662d116217f8efd6f5fe745bcaee2e9caf5a"
Path("site/public-harvest-history/bc/stone-sheep-study.json").write_bytes(blob)
