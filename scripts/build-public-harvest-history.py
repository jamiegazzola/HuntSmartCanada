"""Publish public aggregate WMU datasets as species-scoped lazy-load assets."""
import gzip,hashlib,json,math,re
from pathlib import Path
sources=[
 ("bc","source-data/bc-harvest/resident-wmu-1976-2024.json.gz","51e1c64b802015b03eb5c828e7f9b6baa00c7c65795da1af5e2c40666fba13c5",2381,63899,1976,2024),
 ("ab","source-data/alberta-harvest/resident-archive-2010-2025.json.gz","ccdeb5bebf99bd27c4faf3f5dbd875f042de2c0809a030efa74f95ba3a101f75",895,11743,2010,2025),
]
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
  if prov=="ab":output["sources"]=d["sources"]
  (dest/(s+".json")).write_text(json.dumps(output,separators=(",",":"),allow_nan=False))
 print("Public "+prov+" history: "+str(row_count)+" annual records, "+str(group_count)+" groups, "+str(len(species))+" species")
