#!/usr/bin/env python3
"""Read-only audit of Alberta source coverage. Never publish candidate data."""
import concurrent.futures as cf
import json, pathlib, collections, urllib.request, urllib.error, hashlib, re
from bs4 import BeautifulSoup
root=pathlib.Path("audit-out")
root.mkdir(exist_ok=True)
def log(tag,obj): print(tag+" "+json.dumps(obj,ensure_ascii=False,separators=(",",":")),flush=True)
def inspect(path):
    obj=json.loads(pathlib.Path(path).read_text())
    records=obj if isinstance(obj,list) else obj.get("records",[])
    if isinstance(records,dict): records=list(records.values())
    fields=collections.Counter(k for r in records if isinstance(r,dict) for k in r)
    counts=collections.Counter((str(r.get("species",r.get("Species",""))),str(r.get("year",r.get("season_year","")))) for r in records if isinstance(r,dict))
    log("AB_LOCAL_DATA",{"file":path,"top_keys":list(obj)[:20] if isinstance(obj,dict) else [],"records":len(records),"fields":dict(fields),"sample":records[:3],"counts":[[s,y,n] for (s,y),n in sorted(counts.items())]})
    if not records and isinstance(obj,dict):
        for k,v in obj.items():
            if isinstance(v,(dict,list)):
                log("AB_LOCAL_NESTED",{"file":path,"key":k,"length":len(v),"sample":list(v.items())[:1] if isinstance(v,dict) else v[:1]})
for path in ["alberta_harvest_master.json","AB_ELK_10YRDATA.json","alberta_moose_harvest_2015_2024.json","alberta_mule_deer_harvest_2015_2024.json","alberta_antelope_harvest_2015_2024.json","alberta_white_tailed_deer_harvest_2015_2024.json","alberta_wood_bison_harvest_2015_2025.json"]:
    inspect(path)
def fetch(url):
    req=urllib.request.Request(url,headers={"User-Agent":"HuntSmartCanada-data-audit/1.0","Accept":"*/*"})
    with urllib.request.urlopen(req,timeout=25) as res:
        return res.read(20_000_001),res.geturl(),res.status
def probe(entry):
    key,url=entry
    try:
        data,final,status=fetch(url)
        if len(data)>20_000_000: raise ValueError("response exceeds limit")
        if "uat" in final.lower(): raise ValueError("nonproduction redirect")
        log("AB_SOURCE",{"key":key,"status":status,"final":final,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest()})
        if key.startswith("reg") or key.startswith("relm"):
            soup=BeautifulSoup(data,"html.parser")
            tables=[]
            for table in soup.find_all("table"):
                rows=table.find_all("tr")
                if len(rows)<3: continue
                sample=[]
                for tr in rows[:5]:
                    sample.append([{"text":c.get_text(" ",strip=True),"rowspan":c.get("rowspan"),"colspan":c.get("colspan"),"images":[{"alt":i.get("alt"),"src":i.get("src")} for i in c.find_all("img")]} for c in tr.find_all(["td","th"],recursive=False)])
                tables.append({"rows":len(rows),"sample":sample})
            log("AB_TABLES",{"key":key,"title":soup.title.get_text(strip=True) if soup.title else None,"tables":tables,"links":[[a.get_text(" ",strip=True),a.get("href")] for a in soup.find_all("a",href=True) if "drawsummary" in a["href"].lower()][:60]})
            (root/(key+".html")).write_bytes(data)
        if key.startswith("ckan"):
            obj=json.loads(data)
            if not obj.get("success"): raise ValueError("CKAN request unsuccessful")
            result=obj["result"]
            records=result.get("results",[result])
            packages=[{"id":p.get("id"),"title":p.get("title"),"license":p.get("license_title"),"resources":[{"name":r.get("name"),"url":r.get("url"),"format":r.get("format")} for r in p.get("resources",[])]} for p in records]
            log("AB_CKAN",{"key":key,"packages":packages})
            (root/(key+".json")).write_text(json.dumps(packages,indent=2))
        return {"key":key,"ok":True}
    except Exception as exc:
        log("AB_SOURCE_ERROR",{"key":key,"url":url,"error":str(exc)})
        return {"key":key,"ok":False}
from urllib.parse import urlencode
base="https://www.albertaregulations.ca/huntingregs/"
targets=[("reg"+str(n),base+"wmu"+str(n)+".html") for n in [100,200,300,400,500]]
targets += [("regchanges",base+"changes.html"),("relmindex","https://www.albertarelm.com/cust.drawsummary.page"),("relmwtd26","https://www.albertarelm.com/cust.drawsummarywtd26.page"),("ckanwt","https://open.alberta.ca/api/3/action/package_show?id=ff9d4f51-c0dc-48e6-9d8a-7a43301804e1"),("ckanmoose","https://open.alberta.ca/api/3/action/package_show?id=b6104543-ef82-46e1-9f1b-6cf9dc41fb0e"),("ckansearch","https://open.alberta.ca/api/3/action/package_search?"+urlencode({"q":"title:\"hunter harvest report\"","rows":25}))]
with cf.ThreadPoolExecutor(max_workers=4) as pool: results=list(pool.map(probe,targets))
log("AB_AUDIT_SUMMARY",results)
