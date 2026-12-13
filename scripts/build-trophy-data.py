"""Build the function-only Trophy Data index from checksum-pinned government workbooks."""
import argparse
from collections import Counter, defaultdict
from datetime import date
import gzip
import base64
import hashlib
import json
import math
import os
from pathlib import Path
import subprocess

from trophy_ab import read_ab, METRICS as AB_METRICS
from trophy_bc import read_bc, METRICS as BC_METRICS

ROOT = Path(__file__).resolve().parents[1]
BC_CATALOG = "https://catalogue.data.gov.bc.ca/dataset/compulsory-inspection-data-1900-to-2023-24"
AB_CATALOG = "https://www.alberta.ca/bighorn-sheep-management"
SOURCES = {
    "BC": ("https://catalogue.data.gov.bc.ca/dataset/45711667-7878-4d86-8b5e-d0be5997dd16/resource/6fd8fbe1-08a7-4352-8de9-1b0c323e2fb5/download/compulsory-inspection-data-1900-to-2023-24.xlsx",
           "7b2c0eda9da6ac11baeda2989852d4746703ca85893fd320f2e07b9ddbc20514"),
    "AB": ("https://www.alberta.ca/system/files/fp-class-1-bighorn-sheep-registrations.xlsx",
           "ce4ccdb4ef94e42f9b4757080f2b296e5c610d303cd2b49fd9a37eed0ff5e570"),
}


def source_file(province, supplied):
    url, digest = SOURCES[province]
    cache = Path(os.environ.get("NETLIFY_BUILD_BASE", "/tmp")) / "cache/huntsmart-trophy"
    path = Path(supplied) if supplied else cache / (digest + ".xlsx")
    if not path.exists() and not supplied:
        cache.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".part")
        subprocess.run(["curl", "--fail", "--location", "--retry", "3", "--max-time", "120",
                        "--silent", "--show-error", url, "-o", str(tmp)], check=True)
        if hashlib.sha256(tmp.read_bytes()).hexdigest() != digest:
            raise ValueError(f"{province} source has changed; review before updating the pinned edition")
        tmp.replace(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Unexpected {province} workbook hash")
    return path


def boundaries():
    units = {"BC": set(), "AB": set()}
    bc = json.loads((ROOT / "bc_wmu.geojson").read_text())
    units["BC"].update(f["properties"]["WMUNIT_NUM"] for f in bc["features"])
    for path in ROOT.glob("ab-wmu-geojson-[123].js"):
        geo, _ = json.JSONDecoder().raw_decode(path.read_text().split(" = ", 1)[1])
        units["AB"].update(str(f["properties"]["WMUNIT_NUM"]) for f in geo["features"])
    zones = {}
    for filename in ("source-data/bc-harvest/historical-leh-reporting-registry.json", "leh_sheep_zones.json"):
        data = json.loads((ROOT / filename).read_text())
        for key, feature in data.get("zones", data).items():
            zone = key.split("_", 1)[-1]
            zones.setdefault((feature["mu"], zone), set()).add(feature["zt"])
    assert all(units.values()) and zones
    return units, zones


def quantile(values, p):
    pos = (len(values) - 1) * p
    low, high = math.floor(pos), math.ceil(pos)
    return round(values[low] + (values[high] - values[low]) * (pos - low), 2)


class Group:
    def __init__(self):
        self.years = Counter()
        self.months = Counter()
        self.first = self.last = None
        self.values = defaultdict(lambda: defaultdict(list))
        self.observations = []
        self.inferred = Counter()

    def add(self, record, inferred=False):
        year = record["year"]
        self.years[year] += 1
        if inferred:
            self.inferred[(year, record.get("sex", "unknown"))] += 1
        self.observations.append([year, record.get("date"), record.get("sex", "unknown"), record.get("wmu"), record.get("region"), record["metrics"]])
        if record.get("date"):
            stamp = date.fromisoformat(record["date"])
            self.months[stamp.month] += 1
            self.first = min(self.first or stamp, stamp)
            self.last = max(self.last or stamp, stamp)
        for key, value in record["metrics"].items():
            if value is not None and math.isfinite(value):
                self.values[key][year].append(value)

    def summary(self, metadata):
        metrics = []
        for key, annual in self.values.items():
            label, unit = metadata[key]
            values = sorted(v for obs in annual.values() for v in obs)
            item = dict(key=key, label=label, unit=unit, n=len(values),
                        mean=round(math.fsum(values)/len(values), 2),
                        p10=quantile(values,.1) if len(values)>=50 else None, p50=quantile(values,.5), p90=quantile(values,.9) if len(values)>=50 else None,
                        p95=quantile(values,.95) if len(values)>=100 else None,
                        history=[[y,round(math.fsum(obs)/len(obs),2),len(obs)] for y,obs in sorted(annual.items())])
            if "age" in label.lower() and unit.lower() in ("years", "yr", "yrs"):
                item["distribution"] = sorted(Counter(values).items())
            metrics.append(item)
        return dict(registrations=sum(self.years.values()), years=sorted(self.years.items()),
                    months=sorted(self.months.items()), dateRange=[str(self.first),str(self.last)] if self.first else None,
                    metrics=sorted(metrics,key=lambda m:m["label"]),
                    **({"inferredByYearSex": [[y,sex,n] for (y,sex),n in sorted(self.inferred.items())]} if self.inferred else {}))


def build(args):
    units, zones = boundaries()
    output = {"catalog": {}, "groups": {}, "observations": {}, "metadata": {"BC": BC_METRICS, "AB": AB_METRICS}}
    for province, reader, definitions, path in [
        ("BC", read_bc, BC_METRICS, args.bc), ("AB", read_ab, AB_METRICS, args.ab)
    ]:
        groups = defaultdict(Group)
        catalog = defaultdict(set)
        record_count = 0
        region_list = defaultdict(set)
        for row in reader(source_file(province,path)):
            record_count += 1
            name, unit, zone = row["species"], row["wmu"], row.get("zone")
            named_series = [name, *row.get("inferred_taxa", [])]
            if row.get("subspecies"):
                named_series.append(row["subspecies"])
            # Each source record contributes once to the inclusive parent series;
            # the original "Elk" and "Mountain Sheep" series remain unspecified.
            if province=="BC" and name in ("Elk","Rocky Mountain Elk","Roosevelt Elk"):
                named_series.append("All Elk")
            if province=="BC" and name in ("Mountain Sheep","Bighorn Sheep","Thinhorn Sheep"):
                named_series.append("All Mountain Sheep")
            for label in dict.fromkeys(named_series):
                inferred = (name == "Elk" and label == row.get("subspecies")) or label in row.get("inferred_taxa", [])
                groups[label,"all",""].add(row,inferred)
                catalog[label]
                if province == "BC" and row.get("region"):
                    region = row["region"]
                    for reg in {region, region[0]}:
                        groups[label,"r"+reg,""].add(row,inferred)
                        region_list[label].add(reg)
                if unit not in units[province]:
                    continue
                groups[label,unit,""].add(row,inferred)
                catalog[label].add(unit)
                category = {"Bighorn Sheep":"MOUNTAIN SHEEP","Thinhorn Sheep":"MOUNTAIN SHEEP",
                            "Roosevelt Elk":"ELK","Rocky Mountain Elk":"ELK"}.get(name,name.upper())
                if zone and category in zones.get((unit,zone),set()):
                    groups[label,unit,zone].add(row,inferred)
        if not groups:
            raise ValueError(f"No {province} registrations")
        zone_list = defaultdict(list)
        for name, unit, zone in sorted(groups):
            if zone:
                zone_list[name].append([unit, zone])
        output["catalog"][province] = [dict(name=k,wmus=sorted(v),zones=zone_list[k],regions=sorted(region_list[k])) for k,v in sorted(catalog.items())]
        for (species,wmu,zone),group in groups.items():
            key = "|".join((province,species,wmu,zone))
            output["groups"][key] = group.summary(definitions)
            output["observations"][key] = group.observations
        print(province, record_count,
              "registrations,",len(catalog),"species,",len(groups),"summaries")
    args.output.parent.mkdir(parents=True,exist_ok=True)
    with args.output.open("wb") as raw, gzip.GzipFile(fileobj=raw,mode="wb",mtime=0) as stream:
        stream.write(json.dumps(output,separators=(",",":"),allow_nan=False).encode())
    # Embed the compressed index as an imported module. This is traced by the
    # function bundler and does not depend on Lambda working-directory layout.
    encoded = base64.b64encode(args.output.read_bytes()).decode("ascii")
    args.output.with_name("trophy-payload.mjs").write_text("export default "+json.dumps(encoded)+";\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bc")
    parser.add_argument("--ab")
    parser.add_argument("--output",type=Path,default=ROOT/"netlify/generated/trophy.json.gz")
    build(parser.parse_args())
