"""Publish separate age-group means from Dryad, not individual trophies."""
import csv, hashlib, io, json, math, sys, zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
raw=Path(sys.argv[1]).read_bytes()
with zipfile.ZipFile(io.BytesIO(raw)) as outer:
    inner=outer.read('data.zip')
with zipfile.ZipFile(io.BytesIO(inner)) as z:
    def read(n):
        return list(csv.DictReader(z.read(n).decode('cp1252').splitlines(),delimiter='\t'))
    age=read('data-Figure4.txt')
    cohort=read('data-Figure6.txt')
    growth=read('data-Figure5.txt')
    hunters=read('data-Figure2.txt')
    earlyAge=read('data-Figure3.txt')
def num(x):
    if x in ('NA','NaN',''):return None
    v=float(x);assert math.isfinite(v) and v>=0;return v
def take(rows,keys):
    out={}
    for row in rows:
        region=row['region']
        if not region and all(not row[k] for k in keys[1:]):continue # trailing source footnote, not an observation
        assert region in ('Skeena','Peace'),region
        out.setdefault(region,[]).append([num(row[k]) if k!='age class' and k!='class of early horn growth (mm)' else row[k] for k in keys])
    return out
d={'schema':1,'source':'https://doi.org/10.5061/dryad.df81n','paper':'https://doi.org/10.1890/14-1461','sha256':hashlib.sha256(inner).hexdigest(),'study':'Douhard et al. (2016); harvested Stone sheep, historical study areas in Skeena and Peace; Omineca excluded. Figure-level means and standard errors, not individual animals or contemporary trophy predictions.',
'age':take(age,['age at harvest (years)','mean horn length (mm)','standard error of horn length','mean horn circumference (mm)','standard error of horn circumference']),
'cohort':take(cohort,['cohort','age class','mean horn length (mm)','standard error of horn length']),
'growth':take(growth,['cohort','early horn growth (mm)','standard error of early horn growth']),
'hunters':take(hunters,['year','number of hunters','region area (km²)']),
'earlyAge':take(earlyAge,['class of early horn growth (mm)','mean age at harvest (years)','standard error of age at harvest'])}
p=ROOT/'source-data/bc-harvest/stone-sheep-study.json';p.write_text(json.dumps(d,separators=(',',':'),allow_nan=False)+'\n')
print('Historical Stone sheep research:',{k:sum(len(v) for v in d[k].values()) for k in ('age','cohort','growth','hunters','earlyAge')})
