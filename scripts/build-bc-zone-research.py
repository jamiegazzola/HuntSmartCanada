#!/usr/bin/env python3
"""Project the audited Interactive LEH inventory into lazy per-WMU Species Map assets.
No inferred polygons or survey allocations. Run after the official boundary audit.
"""
import collections, json, re, pathlib, argparse
from shapely.geometry import shape
ROOT=pathlib.Path(__file__).resolve().parents[1]
CODES={'Moose':'moos','Mule Deer':'demu','Bighorn Sheep':'shee','Thinhorn Sheep':'shee','Mountain Goat':'goat','Caribou':'cari','Rocky Mountain Elk':'elk','Roosevelt Elk':'elk'}
def read(p): return json.loads(p.read_text())
def mu(v):
    m=re.search(r'(\d+)-(\d+)',v)
    if not m: raise ValueError(v)
    return f'{int(m[1])}-{int(m[2])}'
def build():
    source=read(ROOT/'leh_zones.json')['zones']; audit=read(ROOT/'docs/bc-leh-boundary-audit.json')['rows']; draws=read(ROOT/'draws.json')
    wmus={mu(f['properties']['wmu_id']):f['geometry'] for f in read(ROOT/'site/map-tiles/bc-success-boundaries.json')['bc']['index']['features']}
    assert {str(r['Code']) for r in draws}==set(audit)
    records={}; expected=collections.defaultdict(set)
    for code,r in audit.items():
        sp=CODES.get(r['species']); report=mu(r['mu'])
        if not sp: continue
        ids=r['ids'] or [f'WMU:{report}:{sp}']
        for bid in ids:
            expected[(sp,report)].add((bid,code))
            if bid not in records:
                if r['ids']:
                    z=source[bid]; primary=mu(z['primary_mu']); letter=z['zone_letter']; units=sorted({mu(x) for x in re.findall(r'\d+-\d+',z['mu'])}|{primary,report}); geom=z['g']; kind='official'
                else:
                    assert r['status']=='wmu-context-only'; primary=report; letter=''; units=[report]; geom=wmus[report]; kind='wmu-context'
                area=primary+letter if letter else ('Whole WMU ' if kind=='wmu-context' else 'Hunt Area ')+primary
                point=shape(geom).representative_point(); assert not point.is_empty
                records[bid]=(sp,{'type':'Feature','id':area,'geometry':geom,'properties':{'area':area,'letter':letter,'labelPoint':[point.x,point.y],'boundaryId':bid,'wmus':units,'reportingWmu':primary,'currentHuntCodes':[],'boundaryKind':kind,'species':r['species']}})
            s,f=records[bid]; assert s==sp
            if report not in f['properties']['wmus']: f['properties']['wmus'].append(report)
            f['properties']['currentHuntCodes'].append(code)
    groups=collections.defaultdict(list)
    for sp,f in records.values():
        f['properties']['currentHuntCodes']=sorted(set(f['properties']['currentHuntCodes']))
        for unit in f['properties']['wmus']: groups[sp,unit].append(f)
    for key,pairs in expected.items():
        actual={(f['properties']['boundaryId'],c) for f in groups[key] for c in f['properties']['currentHuntCodes']}; assert pairs<=actual,key
    for key,fs in groups.items(): assert len({f['id'] for f in fs})==len(fs),key
    return groups,expected

def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--check',action='store_true'); args=ap.parse_args(); groups,expected=build()
    # Preserve historical survey-only indices (including whitetail) without inventing current geometry.
    survey=ROOT/'site/species-map/data/leh-zone-survey'
    for sp in sorted(set(CODES.values())|{'dewt'}):
        units=read(survey/f'{sp}.json')['units']; historic={u for u,v in units.items() if any(k not in ('unlisted','ambiguous') for k in v)}
        indexed=sorted(historic|{u for s,u in groups if s==sp})
        for base in [ROOT/'species-map/data/zone-research-boundaries',ROOT/'site/species-map/data/zone-research-boundaries']:
            d=base/sp
            if not args.check: d.mkdir(parents=True,exist_ok=True)
            payload={'index.json':{'wmus':indexed}}
            for u in indexed: payload[u+'.json']={'type':'FeatureCollection','features':sorted(groups.get((sp,u),[]),key=lambda f:f['id'])}
            for name,value in payload.items():
                p=d/name; encoded=json.dumps(value,separators=(',',':'),ensure_ascii=False)+'\n'
                if args.check: assert p.read_text()==encoded,p
                else: p.write_text(encoded)
            if not args.check:
                for p in d.glob('*.json'):
                    if p.name not in payload: p.unlink()
            else: assert {p.name for p in d.glob('*.json')}==set(payload),d
        print(sp, 'current WMUs',sum(s==sp for s,u in groups),'indexed WMUs',len(indexed))
    print('PASS:',len(expected),'reporting species/WMU pairs;',len({c for pairs in expected.values() for _,c in pairs}),'current supported hunt codes;',len(groups),'current overlay pairs')
if __name__=='__main__': main()
