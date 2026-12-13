#!/usr/bin/env python3
"""Rebuild actual first-choice rates from BC's official draw report.
Match current hunts to the latest published year by normalized species, WMU,
zone, licence class and every season interval. Prefer identical place names;
a unique exact regulatory signature plus unchanged code can support renamed
areas. Never match by code alone. Historical matches must retain the anchor's
class, area, season, draw type and youth/shared status. No inferred rates."""
import argparse,csv,collections,datetime,hashlib,json,re
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
SOURCE='https://catalogue.data.gov.bc.ca/dataset/50555048-1ab7-4f50-bb4a-8b8142f0cba5/resource/321110dd-b95c-4cc0-8a36-b98d9e284a58/download/leh-draw-hunt-code-report-2002-to-fall-2025.csv'
def norm(s):return re.sub(r'[^A-Z0-9]+',' ',str(s or '').upper()).strip()
def area(s):
    a=norm(s)
    return {'TAGISH HIGHLAND':'TAGISH HIGHLANDS','YASH YEHDE':'YASH YEDHE'}.get(a,a)
def code(s):return str(s).zfill(4)
def md(s):
    try:return datetime.datetime.strptime(s,'%m/%d/%Y').strftime('%m-%d')
    except ValueError:return None
def dates(r):return tuple((md(r[a]),md(r[b])) for a,b in [('Season One Open','Season One Close'),('Season Two Open','Season Two Close')] if r[a] and r[b])
MONTHS={n[:3].lower():i for i,n in enumerate(['','January','February','March','April','May','June','July','August','September','October','November','December']) if i}
def current_dates(s):
    parts=re.findall(r'([A-Za-z]+)\s+(\d+)\s*[-–—]\s*([A-Za-z]+)\s+(\d+)',s)
    return tuple((f'{MONTHS[a[:3].lower()]:02}-{int(b):02}',f'{MONTHS[c[:3].lower()]:02}-{int(d):02}') for a,b,c,d in parts)
def mu_zone(r):
    m=re.fullmatch(r'(\d)-(\d+)\s*[*+]*',r['MU'].strip())
    if not m:return ''
    return f'{m[1]}{int(m[2]):02}'+re.sub(r'[^A-Z]','',r['Zone'].upper())
SPECIES={'Bison':'BISO','Black Bear':'BEAB','Caribou':'CARI','Moose':'MOOS','Mountain Goat':'GOAT','Mule Deer':'DEMU','Rocky Mountain Elk':'ELK','Roosevelt Elk':'ELK','Bighorn Sheep':'SHEE','Thinhorn Sheep':'SHEE','Turkey':'TURK'}
CLASSES={'BULL':'BULL ONLY','ANTLERLESS':'ANTLERLESS ONLY','ADULT':'ADULT ONLY','EITHER SEX':'EITHER SEX ANY AGE','5 PT BULL':'AT LEAST 5 POINTS','CALF ONLY':'CALF ONLY','AT LEAST FULL CURL':'AT LEAST FULL CURL','AT LEAST 3 4 CURL':'AT LEAST 3 4 CURL','RAM':'RAM ONLY','EWE OR LAMB':'EWE OR LAMB ONLY','ANY TURKEY':'ANY TURKEY'}
def curclass(r):
    c=norm(r['Class'])
    if r['Species']=='Moose' and c=='ANTLERLESS':return 'COW OR CALF ONLY'
    return CLASSES.get(c,'')
def current_key(r):return (SPECIES[r['Species']],mu_zone(r),curclass(r),current_dates(r['Season']))
def source_key(r):return (r['Species Code'],r['LEH Hunt Area'].strip().upper(),norm(r['Licence Description']),dates(r))
def qualifier(r):return (r['Draw Type'],bool(r['Youth Hunt']),str(r['Shared Hunt']).lower() in ('1','yes','y','true'))
def season_days(intervals):
    out=set()
    for a,b in intervals:
        x=datetime.date.fromisoformat('2000-'+a).timetuple().tm_yday
        y=datetime.date.fromisoformat('2000-'+b).timetuple().tm_yday
        out.update(range(x,y+1) if x<=y else list(range(x,367))+list(range(1,y+1)))
    return out
def overlap(a,b):
    x,y=season_days(a),season_days(b)
    return len(x&y)/min(len(x),len(y)) if x and y else 0
def stat(r):
    def val(k):
        v=r[k].strip()
        return int(v) if re.fullmatch(r'\d+',v) else None
    a=val('First Choice Applicants'); p=val('First Pass Winners'); q=val('Second Pass Winners')
    winners=p+q if p is not None and q is not None else None
    pct=round(winners*100/a,6) if a and winners is not None and 0<=winners<=a else None
    return {'source_code':code(r['Hunt Code']),'source_area':r['Area'],'draw_type':r['Draw Type'],'hunt_area':r['LEH Hunt Area'],'licence_description':r['Licence Description'],'season_intervals':[list(x) for x in dates(r)],'youth':bool(r['Youth Hunt']),'shared':qualifier(r)[2],'available':val('Available Authorizations'),'issued':val('Issued Authorizations'),'authorized_animals':val('Authorized Animals'),'first_choice_applicants':a,'first_choice_winners':winners,'first_pass_winners':p,'second_pass_winners':q,'second_choice_applicants':val('Second Choice Applicants'),'first_choice_success_pct':pct}
def main():
    p=argparse.ArgumentParser();p.add_argument('csv',type=Path);p.add_argument('--check',action='store_true');args=p.parse_args()
    raw=args.csv.read_bytes();source=list(csv.DictReader(raw.decode('utf-8-sig').splitlines()));latest=max(int(r['Draw Year']) for r in source)
    byyear=collections.defaultdict(lambda:collections.defaultdict(list))
    for r in source:
        k=source_key(r)
        if k[-1] and all(a and b for a,b in k[-1]):byyear[int(r['Draw Year'])][k].append(r)
    rows=json.loads((ROOT/'site/draws.json').read_text());assert len(rows)==1176 and len({r['Code'] for r in rows})==1176
    latest_rows=[x for group in byyear[latest].values() for x in group]
    geo=collections.defaultdict(list)
    for x in latest_rows:geo[source_key(x)[:2]].append(x)
    def anchor(r):
        candidates=byyear[latest].get(current_key(r),[])
        if r.get('is_new'):return None,'new_hunt'
        same=[x for x in candidates if area(x['Area'])==area(r['Area'])]
        samecode=[x for x in same if code(x['Hunt Code'])==code(r['Code'])]
        if len(samecode)==1:return samecode[0],'exact_signature_area_code'
        # A changed code plus exact named area is allowed only for a unique
        # candidate; multi-candidate regulatory signatures need disambiguation.
        if len(same)==1 and len(candidates)==1:return same[0],'exact_signature_area'
        if len(candidates)==1 and code(candidates[0]['Hunt Code'])==code(r['Code']):return candidates[0],'exact_signature_code_area_label_changed'
        return None,'ambiguous_signature' if candidates else 'no_exact_latest_signature'
    matched=[anchor(r) for r in rows]
    claims=collections.Counter(id(x) for x,_ in matched if x)
    matched=[(None,'duplicate_current_claim') if x and claims[id(x)]>1 else (x,why) for x,why in matched]
    claimed={id(x) for x,_ in matched if x}
    # Second pass: date changes, same exact geography/class/area, overlap
    # at least half the shorter season. No many-to-one reuse, no new hunts.
    proposals={}
    for i,(r,(a,why)) in enumerate(zip(rows,matched)):
        if a or r.get('is_new') or why!='no_exact_latest_signature':continue
        k=current_key(r)
        candidates=[x for x in geo[k[:2]] if source_key(x)[2]==k[2] and area(x['Area'])==area(r['Area']) and overlap(k[3],dates(x))>=.5]
        if len(candidates)==1 and id(candidates[0]) not in claimed:proposals[i]=candidates[0]
    counts=collections.Counter(id(x) for x in proposals.values())
    for i,x in proposals.items():
        if counts[id(x)]==1:matched[i]=(x,'season_changed_same_area_class');claimed.add(id(x))
    # Changed animal class is NOT comparable draw odds. Store a separately
    # labelled reference only if there is a unique same-area exact-season
    # predecessor, not already claimed by a continuing hunt.
    references={}
    for i,(r,(a,why)) in enumerate(zip(rows,matched)):
        if a or r.get('is_new'):continue
        k=current_key(r)
        candidates=[x for x in geo[k[:2]] if area(x['Area'])==area(r['Area']) and dates(x)==k[3] and source_key(x)[2]!=k[2]]
        if len(candidates)==1 and id(candidates[0]) not in claimed:references[i]=candidates[0]
    refcounts=collections.Counter(id(x) for x in references.values())
    for i,(r,(a,reason)) in enumerate(zip(rows,matched)):
        ref=references.get(i)
        r['prior_changed_class_result']={'year':latest,**stat(ref)} if ref and refcounts[id(ref)]==1 else None
        if r['prior_changed_class_result']:reason='class_changed_prior_reference'
        history={}
        if a:
            history[str(latest)]=stat(a)
            for y in range(latest-1,min(byyear)-1,-1):
                matches=[x for x in byyear[y].get(source_key(a),[]) if area(x['Area'])==area(a['Area']) and qualifier(x)==qualifier(a)]
                if len(matches)!=1:continue
                history[str(y)]=stat(matches[0])
        r['actual_draw_results']=dict(sorted(history.items()))
        r['yearly_draw_odds']={y:x['first_choice_success_pct'] for y,x in sorted(history.items()) if x['first_choice_success_pct'] is not None}
        r['actual_results_match']=bool(history)
        r['actual_results_match_reason']=reason
        r['actual_draw_source_year']=latest if history else None
    report={'source':SOURCE,'source_sha256':hashlib.sha256(raw).hexdigest(),'source_rows':len(source),'source_years':[min(byyear),latest],'current_hunts':len(rows),'matched':sum(r['actual_results_match'] for r in rows),'actual_odds_available':sum(str(latest) in r['yearly_draw_odds'] for r in rows),'historical_odds_available':sum(bool(r['yearly_draw_odds']) for r in rows),'zero_first_choice_applicants':sum(r['actual_draw_results'].get(str(latest),{}).get('first_choice_applicants')==0 for r in rows),'changed_class_references':sum(bool(r['prior_changed_class_result']) for r in rows),'historical_observations':sum(len(r['yearly_draw_odds']) for r in rows),'match_reasons':dict(collections.Counter(r['actual_results_match_reason'] for r in rows)),'unmatched':[{'code':r['Code'],'species':r['Species'],'mu':r['MU'],'zone':r['Zone'],'reason':r['actual_results_match_reason']} for r in rows if not r['actual_results_match']]}
    paths=[ROOT/'site/draws.json',ROOT/'draws.json'];out=json.dumps(rows,ensure_ascii=False,separators=(',',':'))+'\n'
    if args.check:
        for path in paths:
            current=json.loads(path.read_text()); assert len(current)==len(rows)
            for old,new in zip(current,rows):
                assert old['Code']==new['Code']
                for key in ['actual_draw_results','yearly_draw_odds','actual_results_match','actual_results_match_reason','actual_draw_source_year','prior_changed_class_result']:assert old[key]==new[key],(path,old['Code'],key)
    else:
        # Root inventory can have different formatting; confirm identities before updating.
        old=json.loads(paths[1].read_text());assert [(r['Code'],r['Species'],r['MU']) for r in old]==[(r['Code'],r['Species'],r['MU']) for r in rows]
        # Preserve all non-odds fields in each variant.
        fields=['actual_draw_results','yearly_draw_odds','actual_results_match','actual_results_match_reason','actual_draw_source_year','prior_changed_class_result']
        for r,updated in zip(old,rows):
            for key in fields:r[key]=updated[key]
        paths[0].write_text(out);paths[1].write_text(json.dumps(old,ensure_ascii=False,separators=(',',':'))+'\n')
        (ROOT/'docs/bc-actual-draw-results-audit.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k!='unmatched'},indent=2))
    print('6029',next(r['actual_draw_results'] for r in rows if r['Code']=='6029'))
if __name__=='__main__':main()
