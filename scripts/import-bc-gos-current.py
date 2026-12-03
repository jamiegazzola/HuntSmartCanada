"""Build current GOS reporting-WMU reference from reviewed current law and synopsis.
Map highlights are source reporting units, not legal boundaries or eligibility.
The current statutory table stays authoritative; a synopsis match may refine
method/class. Explicitly mapped portions are not promoted into whole WMUs.
"""
from pathlib import Path
from collections import defaultdict, Counter
import json, re, hashlib, sys
ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'source-data/bc-harvest/current-regulation-reference.json'
REGIONS={'1':'Vancouver Island','2':'Lower Mainland','3':'Thompson','4':'Kootenay','5':'Cariboo','6':'Skeena','7A':'Omineca','7B':'Peace','8':'Okanagan'}
PDF_SLUG={'1':'1-vancouver-island','2':'2-lower-mainland','3':'3-thompson','4':'4-kootenay','5':'5-cariboo','6':'6-skeena','7A':'7a-omineca','7B':'7b-peace','8':'8-okanagan'}
PDF_BASE='https://www2.gov.bc.ca/assets/gov/sports-recreation-arts-and-culture/outdoor-recreation/fishing-and-hunting/hunting/regulations/hunting-trapping-synopsis-region-'
MONTHS={'jan':'Jan','feb':'Feb','mar':'Mar','apr':'Apr','may':'May','jun':'June','jul':'July','aug':'Aug','sep':'Sept','oct':'Oct','nov':'Nov','dec':'Dec'}
DATE=re.compile(r'(?i)(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s*(\d{1,2})\s*(?:to|[-–—])\s*(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s*(\d{1,2})')
def dates(text):
    if re.fullmatch(r'(?i)no closed season',text.strip()):return [('No closed season','')]
    result=[]
    for a,b,c,d in DATE.findall(text):
        if not (1<=int(b)<=31 and 1<=int(d)<=31):continue
        result.append((MONTHS[a[:3].lower()]+' '+str(int(b)),MONTHS[c[:3].lower()]+' '+str(int(d))))
    return result
def region_for(mu):
    a,b=map(int,mu.split('-'))
    if a!=7:return str(a)
    return '7A' if 1<=b<=18 or 23<=b<=30 or 37<=b<=41 else '7B' if 19<=b<=22 or 31<=b<=36 or 42<=b<=58 else ''
def units(text,rg,pdf=False):
    s=text.strip()
    if pdf:
        # Recognizable typography markers immediately attached to a WMU.
        # Preserve original source text separately; no prose or guessed range.
        s=re.sub(r'(?<=[, ])([sHtupB\[\]+*]+)\s*(?=\d-)', '',s)
        s=re.sub(r'^[sHtupB\[\]+*]+\s*(?=\d-)','',s)
    s=re.sub(r'\*','',s)
    s=re.sub(r'\s+(?:and|&)\s+',' , ',s,flags=re.I).replace(';',',')
    out=set()
    for seg in s.split(','):
        m=re.fullmatch(r'\s*([1-8])-\s*0*(\d+)(?:\s+to\s+([1-8])-\s*0*(\d+))?\s*',seg,re.I)
        if not m:return None
        a,b,c,d=m.groups();lo=int(b);hi=int(d or b)
        if int(a)!=rg or (c and int(c)!=rg) or not 1<=lo<=hi<=98:return None
        out.update(f'{rg}-{i}' for i in range(lo,hi+1))
    return sorted(out,key=lambda u:int(u.split('-')[1]))
def taxon(s):
    t=s.upper().strip()
    if t.startswith('MULE') and 'DEER' in t:return 'Mule Deer (Black-tailed)'
    if t.startswith('WHITE-TAILED DEER'):return 'White-tailed Deer'
    if t.startswith('MOOSE'):return 'Moose'
    if t.startswith('ELK'):return 'Elk'
    if t.startswith('BIGHORN MOUNTAIN SHEEP'):return 'Bighorn Mountain Sheep'
    if t.startswith('THINHORN MOUNTAIN SHEEP'):return 'Thinhorn Mountain Sheep'
    if t.startswith('MOUNTAIN SHEEP'):return 'Mountain Sheep'
    if re.match(r'^(?:BEARDED )?TURKEY(?: |$)',t):return 'Turkey'
    if t.startswith('PHEASANT'):return 'Pheasant (Cocks)' if 'COCK' in t else 'Pheasant'
    if 'PARTRIDGE' in t and 'GRAY' in t:return 'Gray Partridge (Hungarian)'
    if 'BAND-TAILED PIGEON' in t:return 'Band-Tailed Pigeons'
    if 'GEESE' in t:
        if 'CANADA' in t:return 'Geese: Canada & Cackling'
        if 'SNOW' in t:return "Geese: Snow & Ross's"
        if 'WHITE' in t:return 'Geese: White-Fronted'
    if 'DOVE' in t:return 'Dove: Mourning, Eurasian Collared'
    if 'GROUSE' in t:
        if 'SHARP-TAILED' in t:return 'Sharp-Tailed Grouse'
        if 'SOOTY' in t and 'RUFFED' in t:return 'Grouse: Sooty (Blue) & Ruffed'
        if 'DUSKY' in t and 'RUFFED' in t:return 'Grouse: Dusky (Blue), Ruffed & Spruce'
        if 'DUSKY' in t:return 'Dusky (Blue) Grouse'
        if 'SOOTY' in t:return 'Sooty (Blue) Grouse'
        if 'SPRUCE' in t and 'RUFFED' in t:return 'Spruce & Ruffed Grouse'
        if 'SPRUCE' in t:return 'Spruce Grouse'
        if 'RUFFED' in t:return 'Ruffed Grouse'
    if 'RACCOON' in t or t=='RACOON':
        if 'SKUNK' in t:return 'Raccoon, Skunk'
        return 'Raccoon'
    if 'OPOSSUM' in t and 'SKUNK' in t:return 'Opossum, Skunk'
    known={'BLACK BEAR','MOUNTAIN GOAT','BISON','FALLOW DEER','BOBCAT','COUGAR','LYNX','WOLF','WOLVERINE','COYOTE','SNOWSHOE HARE','COLUMBIAN GROUND SQUIRREL','PTARMIGAN','CALIFORNIA QUAIL','CHUKAR PARTRIDGE','QUAIL','SKUNK','RAVEN','DUCKS','COMMON SNIPE','COOTS','BRANT'}
    return t.title() if t in known else None
def family(name):
    if name in ('Mountain Sheep','Bighorn Mountain Sheep','Thinhorn Mountain Sheep'):return 'Mountain Sheep'
    return name
def klass(animal,species):
    t=animal.lower()
    if species=='Moose':return 'Spike-fork Bulls' if '2 pt.' in t else 'Bulls'
    if species=='Elk':
        return 'Antlerless' if 'antlerless' in t else '6 Point Bulls' if '6 pt.' in t else '3 Point Bulls' if '3 pt.' in t else 'Bulls'
    if species in ('Mule Deer (Black-tailed)','White-tailed Deer'):
        return 'Antlerless' if 'antlerless' in t else 'Either Sex' if 'either sex' in t else '4 Point Bucks' if '4 pt.' in t else 'Bucks'
    if family(species)=='Mountain Sheep':
        return 'Mature Rams' if 'mature' in t else 'Full Curl Rams' if 'full curl' in t else 'Rams'
    if species=='Turkey':return 'Bearded' if 'bearded' in t else 'Any Turkey'
    return 'Either Sex' if species in ('Bison','Fallow Deer') else 'Any'
def pdf_class(text,name):
    t=re.sub(r'^[sH\]\[*+\x90]+\s*','',text).strip()
    # Strip only recognized source marker; never parse arbitrary prose as class.
    t=re.sub(r'^p\s+','',t)
    choices={'bucks':'Bucks','4 point bucks':'4 Point Bucks','antlerless':'Antlerless','either sex':'Either Sex','bulls':'Bulls','bulls+':'Bulls+','3 point bulls':'3 Point Bulls','6 point bulls':'6 Point Bulls','spike-fork bulls':'Spike-fork Bulls','full curl bighorn rams':'Full Curl Bighorn Rams','mature bighorn rams':'Mature Bighorn Rams','full curl thinhorn rams':'Full Curl Thinhorn Rams','bearded':'Bearded','any turkey':'Any Turkey'}
    return choices.get(t.lower(),'Any' if not t else None)
def compatible(a,b):
    if a==b:return True
    if a in ('Rams','Full Curl Rams') and b and b.startswith('Full Curl '):return True
    if a=='Mature Rams' and b=='Mature Bighorn Rams':return True
    return a=='Any' and b=='Either Sex'
def split_cols(line,header):
    starts=[header.index(x) for x in ('SPECIES','MANAGEMENT UNIT','CLASS','SEASON DATES','BAG LIMIT')]
    # pypdf's layout includes multi-column overlaps; use runs, not hard cuts.
    spans=list(re.finditer(r'\S(?:.*?\S)?(?=\s{3,}|$)',line.rstrip()))
    cols=['']*5
    for m in spans:
        pos=m.start();k=max(0,max((i for i,x in enumerate(starts) if pos>=x-7),default=0))
        cols[k]+=(' ' if cols[k] else '')+m.group()
    return cols
def read_pdf_candidates(folder):
    from pypdf import PdfReader
    out=[];sources={}
    for region,slug in PDF_SLUG.items():
        path=folder/(region.lower()+'.pdf');blob=path.read_bytes()
        pdf=PdfReader(path);edition=False;pages=[]
        for i,page in enumerate(pdf.pages):
            # Region 6 currently points to the full synopsis, so choose only Skeena.
            t=page.extract_text()
            if '2026' in t and '2028' in t:edition=True
            if REGIONS[region]+' General Open Seasons' not in t and not ('General Open Seasons' in t and region!='6' and ('MANAGEMENT UNIT' in t or 'SEASON DATES' in t)):continue
            if 'MANAGEMENT UNIT' not in t or 'SEASON DATES' not in t:continue
            layout=page.extract_text(extraction_mode='layout')
            h=next((l for l in layout.splitlines() if 'MANAGEMENT UNIT' in l and 'SEASON DATES' in l),None)
            if not h:continue
            pages.append(i+1);lines=layout.splitlines();current=None
            for idx,line in enumerate(lines):
                sp,mu,cl,se,bag=split_cols(line,h)
                new=taxon(sp)
                if new:current=new
                if not current or not dates(se):continue
                # Only exact single date expression and complete simple unit lists.
                if not mu or mu.rstrip().endswith(',') or mu.rstrip().endswith('to') or mu.rstrip().endswith('-'):continue
                if 'special area' in sp.lower() or 'see map' in mu.lower():continue
                method=None
                if re.fullmatch(r'(?i)[*H\s]*(?:Youth/Senior Only|Youth Bow Only|Youth Only|Youth|Bow Only|Shotgun Only)[*\s]*',sp):
                    if 'senior' in sp.lower():method='Youth/Senior Only'
                    elif 'youth' in sp.lower() and 'bow' in sp.lower():method='Youth Bow Only'
                    elif 'youth' in sp.lower():method='Youth Only'
                    elif 'bow' in sp.lower():method='Bow Only'
                    else:method='Shotgun Only'
                elif sp and not new:continue
                u=units(mu,int(region[0]),True)
                cls=pdf_class(cl,current)
                if not u or not cls or any(region_for(x)!=region for x in u):continue
                d=dates(se)
                if len(d)!=1:continue
                # Exclude if source uses an explicit mapped-portion marker or
                # additional date prose. Other markers are retained as source context.
                out.append({'region':region,'species':current,'class':cls,'method':method or 'General · verify restrictions','units':u,'source_units':mu,'dates':d[0],'bag':bag,'page':i+1,'source_line':line.strip()})
        assert edition and pages,(region,edition,pages)
        sources[region]={'url':PDF_BASE+slug+'.pdf','sha256':hashlib.sha256(blob).hexdigest(),'pages':pages}
    return out,sources
def main(folder):
    statute=json.loads(SOURCE.read_text())
    assert statute['consolidation']=='2026-11-17' and len(statute['rows'])==317
    if '--reuse-extracted' in sys.argv:
        cached=json.loads((ROOT/'source-data/bc-harvest/gos-current-2026-2028.json').read_text())
        candidates,pdfs=cached['synopsis_candidates'],cached['pdfs']
        for rg,meta in pdfs.items():
            assert hashlib.sha256((folder/(rg.lower()+'.pdf')).read_bytes()).hexdigest()==meta['sha256']
    else:
        candidates,pdfs=read_pdf_candidates(folder)
    rawgeo=(ROOT/'bc-wmu-geojson.js').read_text().strip()
    geo=json.loads(rawgeo.removeprefix('const BC_WMU_GEOJSON = ').removesuffix(';'))
    mapped={f['properties']['WMUNIT_NUM'] for f in geo['features']}
    # Some runtime IDs use leading zero; normalize without changing original geometry.
    mapped={f'{int(x.split("-")[0])}-{int(x.split("-")[1])}' for x in mapped if re.fullmatch(r'[1-8]-\d+',x)}
    rows=[];omitted=[];matched=set();index=defaultdict(list)
    for i,p in enumerate(candidates):
        index[(int(p['region'][0]),family(p['species']),tuple(p['dates']))].append((i,p))
    def make(row,sp,cls,method,area,dt,ref,bag,pdf=None):
        area=sorted(set(area)&mapped,key=lambda x:(int(x.split('-')[0]),int(x.split('-')[1])))
        if not area:return
        r=region_for(area[0]);regions={region_for(u) for u in area}
        for rg in sorted(regions):
            scope=[u for u in area if region_for(u)==rg]
            if not scope:continue
            entry={'region':int(rg[0]),'region_name':REGIONS[rg],'species':sp,'class':cls,'weapon_type':method,'management_units':', '.join(scope),'season_open':dt[0],'season_close':dt[1],'season_text':dt[0]+(' - '+dt[1] if dt[1] else ''),'bag_limit':bag,'notes':'Schedule reference only; verify all restrictions, closures and current official rules. '+ref,'source_edition':'2026-2028','source_item':row.get('item'),'source_units':row.get('units'),'source_region':rg,'source_synopsis':pdfs[rg]['url'],'source_page':pdf['page'] if pdf else None}
            rows.append(entry)
    for row in statute['rows']:
        region=row['region'];name=taxon(row['animal']);area=units(row['units'],region);periods=dates(row['season'])
        if not name or not periods:
            omitted.append({'region':region,'item':row['item'],'reason':'unclassified source species/date','source':row});continue
        cls=klass(row['animal'],name)
        # Hand-reviewed whole-WMU clauses of mixed whole/partial entries.
        # All remaining partial/ambiguous scope stays in the original reference.
        mixed_whole={
            (6,'15'):'6-7, 6-17 to 6-19, 6-30',
            (6,'17'):'6-3, 6-11, 6-14 to 6-16',
            (7,'12'):'7-2 to 7-18, 7-23 to 7-30, 7-32 to 7-34, 7-37 to 7-41',
            (7,'12.1'):'7-2 to 7-5, 7-7 to 7-10, 7-12, 7-13, 7-15, 7-17, 7-32 to 7-34',
            (7,'22'):'7-49, 7-50',
            (7,'24'):'7-35, 7-44, 7-45, 7-58',
            (7,'25'):'7-37, 7-41, 7-57',
            (7,'26'):'7-48, 7-49, 7-50',
            (7,'27.11'):'7-44, 7-45, 7-49, 7-58, 7-35',
        }
        mixed=not area and (region,row['item']) in mixed_whole
        if mixed:
            area=units(mixed_whole[(region,row['item'])],region)
            omitted.append({'region':region,'item':row['item'],'reason':'whole WMU clauses mapped; partial zones retained in official reference','source':row})
        for dt in periods:
            hits=[(i,p) for i,p in index[(region,family(name),tuple(dt))] if compatible(cls,p['class'])]
            # Current law is authoritative for exact full-unit entries. If a
            # synopsis uses different dates or class do not silently substitute.
            if area:
                remaining=set(area)
                # Exact subset of statute unit list; verified synopsis type or method.
                for i,p in hits:
                    a=set(p['units'])
                    if mixed:a &= set(area)
                    if not a or not a.issubset(set(area)) or not a.intersection(remaining):continue
                    if 'youth season' in row['animal'].lower() and 'Youth' not in p['method']:continue
                    if any(other['method']!=p['method'] and set(other['units'])&a for _,other in hits):
                        continue
                    make(row,p['species'],p['class'],p['method'],a,dt,'Schedule '+str(region)+', item '+row['item']+'. See synopsis footnotes.',row['bag'],p)
                    matched.add(i);remaining-=a
                if remaining:
                    method='Youth Only' if 'youth season' in row['animal'].lower() else 'Verify method'
                    make(row,name,cls,method,remaining,dt,'Schedule '+str(region)+', item '+row['item']+'. Method not independently matched; see official synopsis.',row['bag'])
            else:
                # Do not use arbitrary regex to map portions. Reviewed whole
                # WMU sublists from the independent regional synopsis may be
                # admitted only when they appear before the first zone clause.
                omitted.append({'region':region,'item':row['item'],'reason':'mapped portion or complex unit text; use official reference','source':row})
    # Explicit method-only seasons printed in the current synopsis; exact unit
    # syntax and class required. Do not promote a partial-area statutory row.
    # If a matching statute explicitly describes a mapped portion, the PDF
    # reference remains in the source appendix and is not highlighted.
    complex_index={(r['region'],family(taxon(r['animal'])),d) for r in statute['rows'] if taxon(r['animal']) and not units(r['units'],r['region']) for d in dates(r['season'])}
    for i,p in enumerate(candidates):
        if p['method'] not in ('Bow Only','Youth Only','Youth Bow Only','Youth/Senior Only','Shotgun Only') or i in matched:continue
        key=(int(p['region'][0]),family(p['species']),tuple(p['dates']))
        if key in complex_index:
            omitted.append({'region':key[0],'reason':'method row overlaps mapped-portion reference','source':p});continue
        make({'item':None,'units':p['source_units']},p['species'],p['class'],p['method'],p['units'],p['dates'],'2026–2028 regional synopsis, PDF page '+str(p['page'])+'. Read method and area footnotes.','Refer to official synopsis',p)
    # Deduplicate identical output entries; preserve every source reference.
    unique={}
    for row in rows:
        key=tuple(row[k] for k in ('region_name','species','class','weapon_type','management_units','season_text'))
        unique.setdefault(key,row)
    rows=list(unique.values())
    out={'schema':1,'edition':'2026-2028','consolidation':statute['consolidation'],'statute':statute['source'],'pdfs':pdfs,'rows':rows,'unmapped':omitted,'synopsis_candidates':candidates}
    dest=ROOT/'source-data/bc-harvest/gos-current-2026-2028.json'
    dest.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n')
    print('Current GOS:',len(rows),'reference rows;',len(candidates),'independent synopsis candidates;',len(omitted),'unmapped/complex references; regions',Counter(r['region_name'] for r in rows),'methods',Counter(r['weapon_type'] for r in rows))
if __name__=='__main__':main(Path(sys.argv[1]))
