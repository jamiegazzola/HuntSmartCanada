"""Validate immutable public source extract; publish only aggregate survey data."""
import gzip, hashlib, json, math, re
from pathlib import Path
source = Path("source-data/alberta-harvest/special-licence-2024-2025.json.gz")
blob = source.read_bytes()
assert hashlib.sha256(blob).hexdigest() == "0e3495405716d9edbee2ab08b00e3298187e1e7d878594f2b4e7096d1fec29e8"
raw = gzip.decompress(blob)
d = json.loads(raw)
assert d["schema"] == 1 and len(d["rows"]) == 1655
assert set(d["sources"]) == {"2024", "2025"}
keys = set()
for year, code, area, choice, success, harvest, days, per, page in d["rows"]:
    assert year in (2024, 2025) and code in (10,11,12,13,14,15,16,18,19,27,28,29,32,33)
    assert all(re.fullmatch(r"\d{3}[A-Z]?", a) for a in area.split("/"))
    assert area == "/".join(sorted(set(area.split("/"))))
    assert choice is None or re.fullmatch(r"\d{3}", choice)
    assert all(isinstance(x,(int,float)) and math.isfinite(x) and x>=0 for x in (success, harvest, days, per))
    assert success <= 100 and days <= 366 and 5 <= page <= 38
    key = year, code, area, choice
    assert key not in keys
    keys.add(key)
assert (2025,32,"300",None) in keys and (2024,32,"300",None) in keys
Path("site/ab-special-harvest.json").write_bytes(raw)
print("Validated 1,655 public Alberta special-licence survey records")
