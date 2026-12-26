"""Source-backed local restriction pilot; run base prepare script first."""
import hashlib, html, json, re, urllib.parse, urllib.request
from pathlib import Path
from pyproj import Transformer
from shapely.geometry import shape,mapping,box
from shapely.ops import transform,unary_union
from shapely.validation import make_valid
root=Path(__file__).resolve().parent.parent
cache=Path.home()/'Library/Caches/HuntSmart/gos-sources'
cache.mkdir(parents=True,exist_ok=True)
out=root/'source-data/bc-harvest/gos-zone-pilot/restrictions.json'
law='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/18_2024'
wfs='https://openmaps.gov.bc.ca/geo/pub/ows?'+urllib.parse.urlencode(dict(service='WFS',version='1.0.0',request='GetFeature',typeName='pub:WHSE_WILDLIFE_MANAGEMENT.WAA_MVPR_AREAS_SP',outputFormat='json',srsName='EPSG:4326',maxFeatures=5000))
def cached(name,url):
    p=cache/name
    if not p.exists(): p.write_bytes(urllib.request.urlopen(url,timeout=90).read())
    return p.read_bytes()
raw=cached('mvp-province.geojson',wfs)
lawhtml=cached('mvp-law-current.html',law).decode()
sha=hashlib.sha256(raw).hexdigest()
dataset=json.loads(raw)
assert len(dataset['features'])==int(dataset['totalFeatures'])
fmap={int(f['properties']['MPRA_SYSID']):f for f in dataset['features']}
maplinks={m:urllib.parse.urljoin(law,html.unescape(u)) for m,u in re.findall(r'Map No\.\s*([\w/-]+)</td>\s*<td[^>]*>\s*<a href="([^"]+)"',lawhtml)}
assert '1-2/23' in maplinks and '1-114/26' in maplinks
# Selected WMUs and candidate records; do not infer applicability merely
# from incidental GIS intersections (e.g. Elephant Hills overrides GIS MU list).
targets={
 '2-11':[97,101,102,103,104,107,119,120],
 '3-17':[347],
 '3-32':[1,6,7,8,9,64,347],
 '3-28':[5,71,88,140,347],
 '3-29':[5,71,82,347],
 '3-30':[71],
 '4-22':[4,159,161,163,166,175,177,32,36,46,51,54,115,141],
 '4-23':[16,20,13,162,167,168,169,115,141],
 '4-20':[21,23,34,35,37,52,53,165,184,200,216,236,237,259,263,272,273,276,141],
 '7-43':[155,302],
 '7-21':[154,132,158,195,306,307,308,309,312,313,314,315,325,334,335],
 '5-3':[8,124,125,144,147,347],
}
syn_ids={('3-32',1):'C20',('3-28',5):'C15',('3-29',5):'C15',('3-28',88):'C13',('3-29',82):'C16',('5-3',147):'E7',('7-43',302):'H26'}
census=json.loads((out.parent/'census.json').read_text())
pdfs={r['region']:r['url'] for r in census['rows'] if r['group']=='Regional PDFs'}
region=lambda u:'7B' if u.startswith('7-') else u.split('-')[0]
proj=Transformer.from_crs(4326,3005,always_xy=True)
inv=Transformer.from_crs(3005,4326,always_xy=True)
def poly(g):
    if g.geom_type in ('Polygon','MultiPolygon'): return g
    return unary_union([poly(x) for x in getattr(g,'geoms',[]) if x.geom_type in ('Polygon','MultiPolygon','GeometryCollection')])
def valid(g):return poly(make_valid(g))
s=(root/'site/bc-wmu-geojson.js').read_text()
units={f['properties']['wmu_id']:shape(f['geometry']) for f in json.loads(s[s.index('{'):s.rindex('}')+1])['features']}
records=[f for f in json.loads(out.read_text())['features'] if f['properties']['wmu']=='3-17' and f['properties']['id'] in ('C3','C14')]
assert len(records)==2
for u,ids in targets.items():
    wgs=valid(units[u]); w=valid(transform(proj.transform,wgs))
    clipbox=box(*wgs.bounds); bounds=clipbox.bounds
    for i in ids:
        f=fmap[i]; p=f['properties']; mn=p['MAP_NUMBER']; sect=re.sub(r'[a-z]+$','',p['SECTION']); sched=p['SCHEDULE']
        if p['EXPIRY_DATE'] or mn not in maplinks:
            print('SKIP superseded or absent from current map index',u,i,mn,flush=True);continue
        blocks=re.findall(r'<div class="section"><a name="section'+re.escape(sect)+r'"></a>.*?(?=<div class="section">|<div class="schedule"|$)',lawhtml,re.S)
        matched=[b for b in blocks if mn in b]
        edition_review=False
        if u=='2-11' and not matched:
            matched=[b for b in blocks if p['REGULATION_GEOGRAPHIC_NAME'] in b and 'M.U. 2-11' in b and re.search(r'Map No\. '+re.escape(mn.split('/')[0])+r'/\d+',b)]
            edition_review=True
        blocks=matched
        assert len(blocks)==1,(u,i,mn,len(blocks))
        rawlaw=' '.join(html.unescape(re.sub('<[^>]+>',' ',blocks[0])).split())
        g=shape(f['geometry'])
        if g.geom_type=='MultiPolygon':
            g=unary_union([valid(x) for x in g.geoms if x.bounds[2]>=bounds[0] and x.bounds[0]<=bounds[2] and x.bounds[3]>=bounds[1] and x.bounds[1]<=bounds[3]])
        g=valid(g)
        if g.is_empty: continue
        a=valid(transform(proj.transform,g.intersection(clipbox))).intersection(w)
        a=valid(a).simplify(12,preserve_topology=True)
        a=valid(a.intersection(w))
        if a.is_empty or a.area<1000:
            print('SKIP negligible intersection',u,i,flush=True);continue
        assert a.is_valid and a.difference(w).area/max(a.area,1)<.00001,(u,i)
        kind=p['PROHIBITION_TYPE']; dates=p['EFFECTIVE_DESCRIPTION']
        label={'Motor Vehicle Closed Areas':'Motor vehicle restriction','Motor Vehicle Hunting Closed Areas':'Motor vehicle hunting restriction','ATV and Electric Bicycle Hunting Closed Areas':'ATV/e-bike hunting restriction','ATV, Electric Bicycle and Snowmobile Closed Areas':'ATV/e-bike/snowmobile restriction','ATV, Electric Bicycle and Snowmobile Hunting Closed Areas':'ATV/e-bike/snowmobile hunting restriction','Snowmobile Closed Areas':'Snowmobile restriction','Snowmobile Hunting Closed Areas':'Snowmobile hunting restriction'}[kind]
        desc='Applies to '+('hunting and related transportation using the indicated vehicles' if 'Hunting' in kind else 'the use of the indicated vehicles')+'. This is not a general hunting closure.'
        if dates=='Road Closure':
            label+=' · road only'
            dates='Year-round' if 'year-round' in rawlaw else 'Check regulation for dates'
            desc+=' Only the road shown in the official map is restricted; the spatial corridor does not close adjacent land.'
        elif dates=='Closed Year Round': dates='Year-round'
        else: dates=re.sub(r'^Closed ', '',dates,flags=re.I)
        if i==347: desc+=' Existing roads or trails and snowmobiles are exempt.'
        elif i==302: desc+=' Designated access corridors have different permitted widths and conditions.'
        elif 'except' in rawlaw.lower(): desc+=' Specific exceptions apply; check the regulation and source map for permitted roads, dates and activities.'
        if edition_review: desc+=' Government map index and spatial record use the newer map edition; the regulation text in the cached consolidation cites an earlier edition. Review the current regulation and official map before relying on this layer.'
        if i in (1,5,6,82,88,103): desc+=' Roads identified as open on the official map remain open.'
        rid=syn_ids.get((u,i),'MVP '+mn)
        if any(x['properties']['wmu']==u and x['properties']['id']==rid for x in records): rid+=' · '+str(i)
        records.append({'type':'Feature','geometry':mapping(transform(inv.transform,a)),'properties':{'id':rid,'wmu':u,'category':'access','title':p['REGULATION_GEOGRAPHIC_NAME'],'label':label,'dates':dates,'description':desc,'status':'government-spatial-preview','source':maplinks[mn],'sourceData':'https://catalogue.data.gov.bc.ca/dataset/motor-vehicle-prohibition-regulation-areas','regulation':law,'reference':f'Schedule {sched}, section {sect} · Map {mn}','synopsis':pdfs[region(u)],'synopsisId':syn_ids.get((u,i),''),'sourceSha256':sha,'featureId':f['id'],'areaKm2':round(a.area/1e6,3)}})
        print(u,i,rid,round(a.area/1e6,2),flush=True)
assert set(targets)=={f['properties']['wmu'] for f in records}
assert len({(f['properties']['wmu'],f['properties']['id']) for f in records})==len(records)
out.write_text(json.dumps({'type':'FeatureCollection','features':records},separators=(',',':')))
print('VALIDATED',len(records),'independent layers across',len(targets),'WMUs',flush=True)
