"""Build current GOS reporting-WMU reference from reviewed current law and synopsis.
Map highlights are source reporting units, not legal boundaries or eligibility.
The current statutory table stays authoritative; a synopsis match may refine
method/class. Explicitly mapped portions are not promoted into whole WMUs.
"""
from pathlib import Path
from collections import defaultdict, Counter
import json, re, hashlib, sys
from datetime import date, timedelta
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
# Resolve only the exact reviewed statutory calendar expressions.
def calendar_periods(text, year):
    def after(d, weekday):
        return d + timedelta(days=(weekday-d.weekday()-1)%7+1)
    def before(d, weekday):
        return d - timedelta(days=(d.weekday()-weekday-1)%7+1)
    def first(month, weekday):
        return after(date(year,month,1)-timedelta(days=1),weekday)
    fall = after(first(10,0),5)
    end = after(date(year+1,1,19),6)
    basic = 'The first Saturday after the first Monday in October to the first Sunday after January 19'
    geese = 'The first Saturday after the first Monday in October to the first Sunday after November 17 The first Monday after November 18 to the last Friday before the third Saturday in December The third Saturday in December to the first Sunday after January 5 The first Monday after January 6 to the first Sunday after January 19'
    if text == basic: return [(fall,end)]
    if text == 'Saturday preceding Thanksgiving to Nov. 30':
        return [(before(first(10,0)+timedelta(days=7),5),date(year,11,30))]
    if text == geese:
        third = first(12,5)+timedelta(days=14)
        return [(fall,after(date(year,11,17),6)),
                (after(date(year,11,18),0),before(third,4)),
                (third,after(date(year+1,1,5),6)),
                (after(date(year+1,1,6),0),end)]
    return []

def month_day(d):
    return MONTHS[d.strftime('%b').lower()]+' '+str(d.day)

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
    def make(row,sp,cls,method,area,dt,ref,bag,pdf=None,partial=False,calendar=None):
        area=sorted(set(area)&mapped,key=lambda x:(int(x.split('-')[0]),int(x.split('-')[1])))
        if not area:return
        r=region_for(area[0]);regions={region_for(u) for u in area}
        for rg in sorted(regions):
            scope=[u for u in area if region_for(u)==rg]
            if not scope:continue
            entry={'region':int(rg[0]),'region_name':REGIONS[rg],'species':sp,'class':cls,'weapon_type':method,'management_units':', '.join(scope),'season_open':dt[0],'season_close':dt[1],'season_text':dt[0]+(' - '+dt[1] if dt[1] else ''),'bag_limit':bag,'notes':'Schedule reference only; verify all restrictions, closures and current official rules. '+ref,'source_edition':'2026-2028','source_item':row.get('item'),'source_units':row.get('units'),'source_region':rg,'source_synopsis':pdfs[rg]['url'],'source_page':pdf['page'] if pdf else None}
            if row.get('region')==3 and row.get('item')=='12' and '3-32' in scope: entry['notes']+=' WMU 3-32 contains a sheep closure (Map C21); consult Schedule 3 Part 2 s.2(4).'
            if row.get('region')==3 and row.get('item')=='27': entry['notes']+=' Private land only; landowner permission required.'
            # Part 2 restrictions are not encoded in the Part 1 table's class/method.
            key=(row.get('region'),row.get('item'))
            youth={(4,'4'),(4,'7'),(5,'4.1'),(5,'4.3'),(5,'20.1'),(5,'20.3'),(6,'8.1'),(6,'8.2'),(6,'8.4'),(7,'10'),(7,'2.3'),(7,'2.5'),(7,'7'),(7,'7.1'),(7,'12.1'),(8,'5'),(8,'7'),(8,'9.1')}
            reviewed_names={(2,'20'):'Grouse: Sooty/Dusky (Blue), Ruffed & Spruce',(6,'29'):'Grouse: Sooty/Dusky (Blue), Ruffed & Spruce',(5,'20'):'Blue (Sooty & Dusky) Grouse',(5,'20.1'):'Blue (Sooty & Dusky) Grouse'}
            if key in reviewed_names: entry['species']=reviewed_names[key]
            if key==(2,'6.1'):
                entry['weapon_type']='Youth/Senior Only'
                entry['notes']+=' Restricted to under 18 or age 65 and older (Schedule 2 Part 2 s.11(2)).'
            if key in {(3,'10'),(4,'7')}:
                entry['class']='Antlerless'
                entry['notes']+=' Youth restriction applies to antlerless deer; the separate buck season is not youth-only. See Schedule '+str(key[0])+' Part 2 '+('s.9(c).' if key[0]==3 else 's.23(b).')
            if key in youth and method not in ('Bow Only','Youth Bow Only'):
                entry['weapon_type']='Youth Only'
                entry['notes']+=' Youth season; consult Schedule '+str(key[0])+' Part 2.'
            if key==(6,'12'): entry['notes']+=' LEH-only areas excluded; see Schedule 6 Part 2 s.6.'
            if key in {(6,'15'),(6,'16'),(6,'17')}:
                entry['notes']+=' Consult Schedule 6 Part 2 s.3 for goat closures and LEH-only areas.'
            if key==(7,'2.1'): entry['notes']+=' At least four points on one antler, excluding the brow tine (Part 2 s.2).'
            if key==(8,'10'): entry['notes']+=' At most two points on one antler (Part 2 s.8).'
            if key in {(7,'20'),(7,'20.1')}:
                entry['class']='Spike-fork / 3-brow / 10-point Bulls'
                entry['notes']+=' Schedule 7 Part 2 s.13(5): at most two points on one antler, or a distinct brow palm with at least three points, or at least ten tines on one antler. Check mapped closures and the Zone A of 7-43 exception.'
            if calendar:
                a,b=calendar
                entry.update(season_year=a.year,season_start_date=a.isoformat(),season_end_date=b.isoformat(),season_text=month_day(a)+' '+str(a.year)+' - '+month_day(b)+' '+str(b.year))
            if partial: entry['partial_area']=True
            rows.append(entry)
    for row in statute['rows']:
        region=row['region'];name=taxon(row['animal']);area=units(row['units'],region);periods=dates(row['season'])
        if name and not periods and area and calendar_periods(row['season'],2026):
            for year in (2026,2027):
                for a,b in calendar_periods(row['season'],year):
                    make(row,name,klass(row['animal'],name),'Verify method',area,(month_day(a),month_day(b)),
                         'Year-specific dates calculated from Schedule '+str(region)+' item '+row['item']+'. '+row['season']+'. Migratory game birds also require compliance with federal regulations, which may be more restrictive.',row['bag'],calendar=(a,b))
            continue
        if not name or not periods:
            omitted.append({'region':region,'item':row['item'],'reason':'unclassified source species/date','source':row});continue
        cls=klass(row['animal'],name)
        # Reviewed Schedule 3 Part 2 sections 1, 2, 5, 6 and 9.
        if (region==3 and row['item'] in ('11','11.1','11.2')) or (region==8 and row['item']=='10'):
            cls='Spike-fork Bulls'
        if region==3 and row['item'] in ('7','10','28.1'):
            # These are youth seasons under Part 2; bow-only rows are separate.
            for dt in periods:
                make(row,name,cls,'Youth Only',area,dt,'Schedule 3 Part 2, section 9; age and other restrictions apply.',row['bag'])
            continue
        if region==8 and row['item']=='11':
            make(row,name,cls,'Bow Only',area,('Sept 1','Sept 9'),'Schedule 8 Part 2 s.14; six-point minimum.',row['bag'])
            make(row,name,cls,'General · verify restrictions',area,('Sept 10','Oct 20'),'Schedule 8 Part 1 item 11 and Part 2 ss.2,14.',row['bag'])
            continue
        if (region,row['item']) in {(4,'17'),(8,'14')}:
            make(row,name,cls,'Verify method',area,('Aug 1','Aug 31'),
                 'PARTIAL AREA ONLY — private property only; WMU outline is a locator, not the open zone. Schedule '+str(region)+' Part 2 '+('s.21' if region==4 else 's.13')+'. Landowner permission and other restrictions apply.',row['bag'],partial=True)
        # Each scope is independently reviewed against the statutory wording.
        # These WMUs are locators, NOT legal zone polygons.
        partial_units={
            (2,'6.1'):'2-11',
            (3,'13'):'3-17',
            (4,'4.1'):'4-3 to 4-5, 4-20',
            (4,'7.1'):'4-3 to 4-5, 4-20',
            (6,'15'):'6-20 to 6-29',
            (6,'17'):'6-9',
            (7,'12'):'7-20',
            (7,'12.1'):'7-20',
            (7,'13.1'):'7-42, 7-57, 7-58',
            (7,'22'):'7-42',
            (7,'23'):'7-20, 7-21, 7-43, 7-46',
            (7,'24'):'7-20, 7-43',
            (7,'25'):'7-42',
            (7,'26'):'7-42',
            (7,'27.11'):'7-20, 7-43',
        }
        partial=partial_units.get((region,row['item']))
        if partial:
            for dt in periods:
                sp,pc=name,cls
                if region==3 and row['item']=='13':sp,pc='Bighorn Mountain Sheep','Mature Bighorn Rams'
                make(row,sp,pc,'Verify method',units(partial,region),dt,
                     'PARTIAL AREA ONLY — WMU outline is a locator, not the open zone. '+row['units']+'. Consult the official area map and restrictions.',row['bag'],partial=True)
        if region==6 and row['item']=='39.2':
            area=units(row['units'].replace('6.2','6-2').replace('6.4','6-4'),region)

        # Hand-reviewed whole-WMU clauses of mixed whole/partial entries.
        # All remaining partial/ambiguous scope stays in the original reference.
        mixed_whole={
            (6,'15'):'6-7, 6-17 to 6-19, 6-30',
            (6,'17'):'6-3, 6-11, 6-14 to 6-16',
            (7,'12'):'7-2 to 7-18, 7-23 to 7-30, 7-32 to 7-34, 7-37 to 7-41',
            (7,'12.1'):'7-2 to 7-5, 7-7 to 7-10, 7-12, 7-13, 7-15, 7-17, 7-32 to 7-34',
            (7,'22'):'7-49, 7-50',
            (7,'23'):'7-19, 7-22, 7-31, 7-36',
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
                    note='Schedule '+str(region)+', item '+row['item']+'. Method not independently matched; see official synopsis.'
                    if region==3 and row['item']=='14' and dt[0]=='Apr 1':note+=' Current regulation ends June 20 for these WMUs; synopsis prints June 30. Confirm any subsequent amendments before hunting.'
                    if region==3 and row['item']=='27':note+=' Private land only; landowner permission required (Schedule 3 Part 2 s.5).'
                    make(row,name,cls,method,remaining,dt,note,row['bag'])
            else:
                # Do not use arbitrary regex to map portions. Reviewed whole
                # WMU sublists from the independent regional synopsis may be
                # admitted only when they appear before the first zone clause.
                omitted.append({'region':region,'item':row['item'],'reason':'mapped portion or complex unit text; use official reference','source':row})
    # Schedule 3 Part 2 s.1(7)(a): mule deer bow-only season. Source table
    # item 1 is the corresponding youth opportunity; the method is separate.
    row=next(r for r in statute['rows'] if r['region']==3 and r['item']=='1')
    make(row,'Mule Deer (Black-tailed)','Bucks','Bow Only',units(row['units'],3),('Sept 1','Sept 9'),
         'Schedule 3 Part 2, section 1(7)(a).',row['bag'])
    # Additional Part 2 method rules, sourced directly from legislation.
    row=next(r for r in statute['rows'] if r['region']==7 and r['item']=='26')
    make(row,'Elk','3 Point Bulls','Bow Only',['7-50'],('Sept 10','Oct 31'),
         'Schedule 7 Part 2 ss.11(9)-(10); three-point minimum.',row['bag'])
    # Explicit method-only seasons printed in the current synopsis; exact unit
    # syntax and class required. Do not promote a partial-area statutory row.
    # If a matching statute explicitly describes a mapped portion, the PDF
    # reference remains in the source appendix and is not highlighted.
    complex_index={(r['region'],family(taxon(r['animal'])),d) for r in statute['rows'] if taxon(r['animal']) and not units(r['units'],r['region']) for d in dates(r['season'])}
    for i,p in enumerate(candidates):
        if p['region']=='8' and p['species']=='Elk' and p['method']=='Bow Only':continue
        if p['region']=='7B' and p['species']=='Elk' and p['method']=='Bow Only' and p['units']==['7-50']:continue
        if p['region']=='3' and p['method']=='Youth Only'  and p['species'] in ('White-tailed Deer','Grouse: Dusky (Blue), Ruffed & Spruce'):continue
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
    runtime=ROOT/'bc-open-seasons.js'
    raw=runtime.read_text()
    replacement='const BC_OS_DATA_RAW = '+json.dumps(rows,ensure_ascii=False,separators=(',',':'))+';'
    raw,n=re.subn(r'const BC_OS_DATA_RAW = \[.*?\];',lambda _:replacement,raw,count=1,flags=re.S)
    assert n==1,'Missing runtime data anchor'
    runtime.write_text(raw)
    print('Current GOS:', len(rows),'reference rows;',len(candidates),'independent synopsis candidates;',len(omitted),'unmapped/complex references; regions',Counter(r['region_name'] for r in rows),'methods',Counter(r['weapon_type'] for r in rows))
if __name__=='__main__':main(Path(sys.argv[1]))
