#!/usr/bin/env python3
"""Download official harvest evidence, inspect report format, and expand regulations table spans."""
import concurrent.futures as cf
import json, pathlib, collections, urllib.request, hashlib, re, subprocess
from bs4 import BeautifulSoup
root=pathlib.Path("audit-out");root.mkdir(exist_ok=True)
def log(tag,obj): print(tag+" "+json.dumps(obj,ensure_ascii=False,separators=(",",":")),flush=True)
master=json.loads(pathlib.Path("alberta_harvest_master.json").read_text())
for species,entry in master["harvest_by_species"].items():
    records=entry["records"]
    log("AB_MASTER",{"species":species,"metadata":{k:v for k,v in entry.items() if k!="records"},"records":len(records),"sample":records[:2],"fields":dict(collections.Counter(k for r in records for k in r)),"years":dict(collections.Counter(str(r.get("year",r.get("season_year"))) for r in records))})
def fetch(url):
    req=urllib.request.Request(url,headers={"User-Agent":"HuntSmartCanada-data-audit/1.0","Accept":"*/*"})
    with urllib.request.urlopen(req,timeout=25) as res:
        if "uat" in res.geturl().lower(): raise ValueError("nonproduction redirect")
        return res.read(20_000_001)
ids={"elk":"f9fa700a-e40f-4b14-92ff-287bada5b14c","moose":"b6104543-ef82-46e1-9f1b-6cf9dc41fb0e","mule_deer":"4890f1c4-1f55-44be-8f1f-f8ef027bd18f","white_tailed_deer":"ff9d4f51-c0dc-48e6-9d8a-7a43301804e1","pronghorn":"79981659-da6d-4689-a792-607ac23278e9","sheep":"8761cf3a-a08e-49b7-be33-ad92cba107e5","special":"7e60c791-ab45-43c8-992a-daf3f4ba2060"}
def pdf(item):
    species,pid=item
    try:
        obj=json.loads(fetch("https://open.alberta.ca/api/3/action/package_show?id="+pid))["result"]
        assert obj["license_title"]=="Open Government Licence - Alberta"
        resources=[r for r in obj["resources"] if re.search(r"\b2025\b",r["name"]) and r.get("format","").upper()=="PDF"]
        assert len(resources)==1, [r["name"] for r in resources]
        r=resources[0]; data=fetch(r["url"]);assert data[:5]==b"%PDF-"
        p=root/(species+".pdf");p.write_bytes(data)
        txt=subprocess.check_output(["pdftotext","-layout",str(p),"-"],text=True)
        (root/(species+".txt")).write_text(txt)
        log("AB_PDF",{"species":species,"url":r["url"],"sha256":hashlib.sha256(data).hexdigest(),"pages":len([x for x in txt.split("\f") if x.strip()]),"sample":txt.splitlines()[:28],"tail":txt.splitlines()[-15:]})
        if species in ["elk","moose","mule_deer","white_tailed_deer","pronghorn"]:
            lines=[l.strip() for l in txt.splitlines() if re.match(r"\s*\d{3}[A-Z]?(?:\s*[/,]\s*\d{3}[A-Z]?)*\s{2,}",l)]
            log("AB_PDF_ROWS",{"species":species,"rows":lines})
    except Exception as exc: log("AB_PDF_ERROR",{"species":species,"error":str(exc)})
with cf.ThreadPoolExecutor(max_workers=4) as pool: list(pool.map(pdf,ids.items()))
def expand(table):
    grid=[];spans={}
    for tr in table.find_all("tr"):
        row={i:v[0] for i,v in spans.items()}
        nextspans={i:(v[0],v[1]-1) for i,v in spans.items() if v[1]>1}
        col=0
        for cell in tr.find_all(["td","th"],recursive=False):
            while col in row: col+=1
            val=cell.get_text(" ",strip=True)
            notes=[s.get_text(" ",strip=True) for s in cell.find_all("sup")]
            # Keep displayed markers, separate original note text for later matching.
            obj={"text":val,"sup":notes}
            for i in range(int(cell.get("colspan",1))):
                row[col+i]=obj
                if int(cell.get("rowspan",1))>1: nextspans[col+i]=(obj,int(cell["rowspan"])-1)
            col+=int(cell.get("colspan",1))
        grid.append([row.get(i,{"text":"","sup":[]}) for i in range(max(row,default=-1)+1)])
        spans=nextspans
    return grid
for region in [100,200,300,400,500]:
    url=f"https://www.albertaregulations.ca/huntingregs/wmu{region}.html"
    data=fetch(url);soup=BeautifulSoup(data,"html.parser")
    tables=[t for t in soup.find_all("table") if "Archery Only" in t.get_text(" ",strip=True) and "WMUs" in t.get_text(" ",strip=True)]
    assert len(tables)==1,(region,len(tables))
    table=tables[0];grid=expand(table)
    assert len(grid)>15 and all(len(row)==5 for row in grid),(region,[len(r) for r in grid])
    # Preserve the entire official row including footnote markers. Do not infer dates.
    notes=[]
    for p in table.find_all_next(["p","li"]):
        s=p.get_text(" ",strip=True)
        if s and (re.match(r"^\(\d+\)",s) or re.match(r"^\d+\.",s)): notes.append(s)
    log("AB_REG_ROWS",{"region":region,"url":url,"sha256":hashlib.sha256(data).hexdigest(),"rows":grid[2:],"footnotes":notes})
