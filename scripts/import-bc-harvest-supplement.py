"""Build pinned BC supplementary aggregates; reconcile every resident observation."""
import csv, gzip, hashlib, json, re, sys
from collections import defaultdict
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
PIN={
'wmu':'e433ed8fc5a9af0db38b190ee068cb48495d9a4a201613c86db13d63a3ade45e',
'region':'0dd1d3401e5ca271612e76e3c8be097de7d1e28601ccd7ca6eaef5d817665eb6',
'province':'edc8c5fb239528ddf4ab3070c6da302b512f7feeb6863ea9f5d497b6adcc9b14'}
def rows(path,name):
    raw=path.read_bytes()
    assert hashlib.sha256(raw).hexdigest()==PIN[name],name+' edition changed'
    return list(csv.DictReader(raw.decode('utf-8-sig').splitlines()))
def num(s):
    s=(s or '').strip()
    if s in ('','na','NA'):return None
    assert s.isdecimal(),s
    return int(s)
def counts(r,prefix):
    return [num(r[prefix+' HUNTERS']),num(r[prefix+' KILLS']),num(r[prefix+' DAYS'])]
def insert(target,key,year,values):
    assert year not in target[key],(key,year)
    target[key][year]=[year,*values]
def serialize(groups):
    return {k:[v[y] for y in sorted(v)] for k,v in sorted(groups.items())}
def main(directory):
    original=json.loads(gzip.decompress((ROOT/'source-data/bc-harvest/resident-wmu-1976-2024.json.gz').read_bytes()))
    original_keys={(k,row[0]):row for k,rr in original['groups'].items() for row in rr}
    accepted=set()
    codes={k.split('|')[0] for k in original['groups']}
    nonresident=defaultdict(dict); official=defaultdict(dict)
    for r in rows(directory/'wmu.csv','wmu'):
        year=num(r['HUNT YEAR']);key=r['SPECIES']+'|'+r['WMU']
        if (key,year) not in original_keys:continue
        assert (key,year) not in accepted
        assert [year,*counts(r,'RESIDENT')]==original_keys[key,year],(key,year)
        accepted.add((key,year))
        vals=counts(r,'NON-RESIDENT')
        if any(v is not None for v in vals):insert(nonresident,key,year,vals)
    assert accepted==set(original_keys)
    for kind in ('region','province'):
        for r in rows(directory/(kind+'.csv'),kind):
            code=r['SPECIES'];year=num(r['HUNT YEAR']);reg=r['REGION']
            if not year or code not in codes or not 1976<=year<=2024:continue
            if kind=='region':
                if not re.fullmatch(r'[1-6]|7[AB]|8',reg):continue
                area='r'+reg
            else:
                if r['WMU']!='999' or reg not in ('0',''):continue
                area='all'
            key=code+'|'+area
            vals=counts(r,'RESIDENT')
            if any(v is not None for v in vals):insert(official,key,year,vals)
            vals=counts(r,'NON-RESIDENT')
            if any(v is not None for v in vals):insert(nonresident,key,year,vals)
    payload={'schema':1,'source':original['source'],'source_sha256':PIN,'official':serialize(official),'nonresident':serialize(nonresident)}
    path=ROOT/'source-data/bc-harvest/official-supplement-1976-2024.json.gz'
    path.write_bytes(gzip.compress(json.dumps(payload,separators=(',',':'),allow_nan=False).encode(),mtime=0))
    print('Reconciled resident observations',len(accepted),'official aggregate groups',len(official),'non-resident groups',len(nonresident),'sha256',hashlib.sha256(path.read_bytes()).hexdigest())
if __name__=='__main__':main(Path(sys.argv[1]))
