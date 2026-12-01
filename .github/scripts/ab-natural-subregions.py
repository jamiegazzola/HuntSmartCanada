"""Read-only provincial ecological overlay. No app writes or deploys."""
import collections
import hashlib
import json
import pathlib
import time
import urllib.parse
import urllib.request
from pyproj import Transformer
from shapely import make_valid, union_all
from shapely.geometry import shape, box
from shapely.ops import transform
from shapely.strtree import STRtree

ENDPOINT = "https://geospatial.alberta.ca/titan/rest/services/biota/natural_subregions_alberta_2005/FeatureServer/0/query"
ALT = "https://geospatial.alberta.ca/mimas/rest/services/gstplanning/alberta_natural_regions_and_sub_regions/FeatureServer/1/query"
PROJECT = Transformer.from_crs("EPSG:4326", "EPSG:3400", always_xy=True).transform

def request(endpoint, params):
    url = endpoint + "?" + urllib.parse.urlencode(params)
    errors = []
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "HuntSmartCanada-data-audit/1.0", "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=50) as response:
                payload = json.load(response)
            if "error" in payload:
                raise ValueError(payload["error"])
            return payload
        except Exception as exc:
            errors.append(str(exc))
            if attempt < 2:
                time.sleep(2 ** attempt)
    raise RuntimeError(f"Source request failed: {errors}")

def fetch_source(endpoint):
    ids = request(endpoint, {"where": "1=1", "returnIdsOnly": "true", "f": "json"}).get("objectIds")
    if not ids:
        raise ValueError("Empty object ID list")
    ids = sorted(set(ids))
    features = []
    for start in range(0, len(ids), 50):
        chunk = ids[start:start+50]
        result = request(endpoint, {
            "objectIds": ",".join(map(str, chunk)), "outFields": "NSRNAME,NRNAME,OBJECTID",
            "returnGeometry": "true", "outSR": 4326, "maxAllowableOffset": 0.001,
            "geometryPrecision": 5, "f": "geojson"
        })
        batch = result.get("features", [])
        if len(batch) != len(chunk) or result.get("exceededTransferLimit"):
            raise ValueError(f"Incomplete source batch: {len(batch)} / {len(chunk)}")
        features.extend(batch)
    return features

def polygon(g):
    return make_valid(transform(PROJECT, shape(g)))

def overlay(unit, geometries, names, index):
    parts = collections.defaultdict(float)
    for i in index.query(unit, predicate="intersects"):
        i = int(i)
        value = unit.intersection(geometries[i]).area
        if value > 0:
            parts[names[i]] += value
    total = sum(parts.values())
    if not unit.area or not total:
        return {"coverage": 0, "parts": []}
    return {"coverage": round(total/unit.area, 4),
            "parts": [[name,round(100*area/unit.area,1)] for name,area in sorted(parts.items(),key=lambda x:-x[1]) if area/unit.area>=0.005]}

def main():
    check=overlay(box(0,0,10,10),[box(0,0,6,10),box(6,0,10,10)],["A","B"],STRtree([box(0,0,6,10),box(6,0,10,10)]))
    assert check == {"coverage": 1.0, "parts": [["A",60.0],["B",40.0]]},check
    source = None
    for endpoint in (ENDPOINT, ALT):
        try:
            features=fetch_source(endpoint)
            source=endpoint
            break
        except Exception as exc:
            print("Source attempt failed:", endpoint, str(exc), flush=True)
    if source is None:
        raise RuntimeError("Both official ArcGIS sources unavailable")
    digest=hashlib.sha256(json.dumps(features,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    names=[]; geoms=[]
    for f in features:
        p=f.get("properties",{})
        name=p.get("NSRNAME")
        if not name or not f.get("geometry"):
            raise ValueError("Missing natural subregion or geometry")
        g=polygon(f["geometry"])
        if not g.is_empty:
            geoms.append(g)
            names.append(name)
    assert len(set(names))==21, sorted(set(names))
    print("AB_GIS_SOURCE "+json.dumps({"url":source,"features":len(features),"subregions":len(set(names)),"sha256":digest,"classification":"2005 final","generalization_degrees":0.001}),flush=True)
    units=collections.defaultdict(list)
    for i in (1,2,3):
        p=pathlib.Path(f"ab-wmu-geojson-{i}.js").read_text(encoding="utf-8")
        data=json.loads(p[p.index('{"type"'):p.rindex(";")])
        for f in data["features"]:
            units[str(f["properties"]["WMUNIT_NUM"])].append(polygon(f["geometry"]))
    assert len(units)>=175,len(units)
    index=STRtree(geoms)
    profiles={}
    for unit, polygons in sorted(units.items()):
        result=overlay(union_all(polygons),geoms,names,index)
        result["verified"]=0.95<=result["coverage"]<=1.05 and bool(result["parts"])
        profiles[unit]=result
        print("AB_GIS_PROFILE "+json.dumps({"wmu":unit,**result},separators=(",",":")),flush=True)
    n=sum(p["verified"] for p in profiles.values())
    current=json.loads(pathlib.Path("audit-out/ab-active-catalogue.json").read_text())
    root=pathlib.Path("ab-hunt-zones")
    boundary=json.loads((root/"index.json").read_text())
    assert boundary["metadata"]["edition"]==2026 and len(boundary["choices"])==977
    assert boundary["metadata"]["sourceSha256"]=="f6f1f6ad1b0ffad53bca54548f5a2e8642fdbffbf77fbed009ea6e0c99c6efb0"
    by_key=collections.defaultdict(list)
    for card in current["missingCards"]:
        by_key[card["key"]].append(card)
    for key,cards in sorted(by_key.items()):
        required=sorted(set(ch["key"] for c in cards for ch in c["choices"]))
        matched=[k for k in required if k in boundary["choices"]]
        absent=[k for k in required if k not in boundary["choices"]]
        result={"key":key,"draws":[c["draw"] for c in cards],"required":required,"missing":absent,"areas":[],"parts":[],"verified":False}
        if matched:
            rows=[boundary["choices"][k] for k in matched]
            result["areas"]=sorted(set(a for row in rows for a in row["areas"]))
            result["descriptions"]=sorted(set(a for row in rows for a in row["descriptions"]))
            polygons=[]
            for row in rows:
                data=json.loads((root/row["file"]).read_text())
                polygons.extend(polygon(f["geometry"]) for f in data["features"])
            result.update(overlay(union_all(polygons),geoms,names,index))
            result["verified"]=not absent and bool(result["parts"]) and 0.95<=result["coverage"]<=1.05
        print("AB_CHOICE_PROFILE "+json.dumps(result,separators=(",",":")),flush=True)

    meta={"source":source,"sha256":digest,"units":len(profiles),"verified":n,"method":"Approximate area overlap: existing simplified WMU polygons and official 2005 natural subregions projected to EPSG:3400. Parts use percentage of unit area, not animal density or current land cover."}
    pathlib.Path("audit-out").mkdir(exist_ok=True)
    pathlib.Path("audit-out/ab-wmu-ecological-profile.json").write_text(json.dumps({"metadata":meta,"profiles":profiles},indent=2)+"\n",encoding="utf-8")
    print("AB_GIS_SUMMARY "+json.dumps(meta),flush=True)
    assert n>=0.95*len(profiles), "Insufficient spatial coverage; do not publish unverified profiles"

if __name__ == "__main__":
    main()
