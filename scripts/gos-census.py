"""Build a local BC geographic source census. No inference of permission to hunt."""
from pathlib import Path
import hashlib,json,re,html,subprocess,sys,concurrent.futures,collections
import pymupdf
root=Path('source-data/bc-harvest/gos-zone-pilot')
cache=Path.home()/'Library/Caches/HuntSmart/gos-sources'
cache.mkdir(parents=True,exist_ok=True)
read=lambda p:json.loads(Path(p).read_bytes())
data=read(root.parent/'gos-current-2026-2028.json')
inv=read(root/'inventory.json')
zones=read('leh_zones.json')['zones']
report=read(root/'registration.json')['cases']
digest=lambda b:hashlib.sha256(b).hexdigest()
def download(name,url):
 p=cache/name
 if '--refresh' in sys.argv or not p.exists():
  raw=subprocess.check_output(['curl','-fsSL','--max-time','60','--retry','2',url])
  if name.endswith('.pdf'):
   if not raw.startswith(b'%PDF'):raise ValueError(url)
  elif name.endswith('.json'):json.loads(raw)
  elif b'Hunting Regulation' not in raw:raise ValueError(url)
  temp=p.with_suffix('.part');temp.write_bytes(raw);temp.replace(p)
 return p.read_bytes()
lawURL=data['statute']
indexURL='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/190_84_10'
index=download('schedule9.html',indexURL).decode()
law=download('regulation.html',lawURL).decode()
def plain(s):return ' '.join(html.unescape(re.sub('<[^>]*>',' ',s)).split())
titles=[plain(t) for t in re.findall(r'class="schIndent1">(.*?)</p>',index,re.S) if re.match(r'20\d\d ',plain(t))]
assert len(titles)>=31 and len(set(titles))==len(titles)
entries=inv['entries']
partial=[e for e in entries if e['kind']=='partial']
rows=[]
def add(group,key,title,status,detail,url,region='',units='',species=''):
 rows.append(dict(group=group,key=key,title=title,status=status,detail=detail,url=url,region=region,units=units,species=species))
def mus(s):return list(dict.fromkeys(re.sub('-0','-',v) for v in re.findall(r'(?<!\d)[1-8]-\d{1,2}\b',s)))
for t in titles:
 refs=sorted(set(e['ref'] for e in partial if t in e['source']))
 ids=sorted(set(e['boundary'] for e in partial if e['ref'] in refs and e['boundary'] and (not mus(t) or e['units'][0] in mus(t))))
 add('Schedule 9','map-'+digest(t.encode())[:12],t,'Preview link' if ids else 'Review', 'References '+(', '.join(refs) or 'unmatched')+' · '+(', '.join(ids) or 'Obtain source or reconcile title'),indexURL,units=', '.join(mus(t)))
for g in inv['geometry']:
 add('Geometry',g['id'],g['species']+' · '+g['id'],'Preview',g['status']+' · '+', '.join(g['refs']),g['source'],units=', '.join(g['units']),species=g['species'])
for e in partial:
 u=e['units'][0]
 direct=bool(re.search(r'Zone [A-Z] of (?:M\.U\. )?'+re.escape(u)+r'\b',e['source']))
 candidate=''
 if 'Limited Entry Hunting Regulation' in e['source'] and direct:
  letter=re.search(r'Zone ([A-Z]) of (?:M\.U\. )?'+re.escape(u)+r'\b',e['source'])[1]
  k='E_'+u+letter
  if e['species']=='Elk' and k in zones:candidate=' · LEH candidate '+k
 status='Preview link' if e['boundary'] else 'WMU context' if e['status']=='unit-context' else 'Review'
 add('Season links',e['ref']+'@'+u,e['species']+' · '+u+' · '+e['cls'],status,e['season']+' · '+e['method']+' · '+e['source']+candidate+' · '+(e['boundary'] or ('Unit named separately in mixed clause' if status=='WMU context' else 'F2 failed registration. Inspect the PDF.')),e.get('sourceMap',lawURL),e['region'],u,e['species'])
extra=read(root/'expanded.json')
for e in partial:
 if e['status']=='review-required':
  add('Review queue',e['ref']+'@'+e['units'][0],e['species']+' · '+e['units'][0],'Source only',e['source']+' · '+extra['stats']['F2']['reason'] if e.get('sourceMap') else e['source'],e.get('sourceMap',lawURL),e['region'],e['units'][0],e['species'])
for k,f in extra['features'].items():
 a=f['properties']
 add('Review queue',k,a['map']+' · '+a['wmu']+' · '+a['zone'],'Conflict' if k.startswith('H2') else 'Estimate',a['warning'],a['source'],'7B',a['wmu'],'Elk')
for k,c in report.items():
 for v in c['variants']:
  a=v['properties']
  add('Review queue',k+'@'+a['zone'],a['species']+' · '+a['wmu']+' · '+a['zone'],'Preview',a['status']+' · Check the source edition and independent landmarks before approval.',a['source'],units=a['wmu'],species=a['species'])
for i,r in enumerate(inv['unresolved']):
 add('Exceptions',str(i),r['reason'],'Review',json.dumps(r['source'],ensure_ascii=False),lawURL,str(r.get('region','')))
# Separated clauses retain surrounding language for human interpretation.
pattern=r'closed area|closed season|no open season|portion[s]? of|zone [A-Z] of|boundary|boundaries|confluence|watershed|elevation|height of land|shown on map|within \d+ (?:m|km)\b'
blocks=list(dict.fromkeys(plain(b) for b in re.findall(r'<p\b[^>]*>(.*?)</p>',law,re.S|re.I)))
for b in blocks:
 if re.search(pattern,b,re.I) and len(b)>24:
  add('Legal text',digest(b.encode())[:16],b[:110],'Screen',b,lawURL,units=', '.join(mus(b)))
prefix={'1':'A','2':'B','3':'C','4':'D','5':'E','6':'F','7A':'G','7B':'H','8':'J'}
def get(k):return download('current-'+k+'.pdf',data['pdfs'][k]['url'])
sources={}
with concurrent.futures.ThreadPoolExecutor(3) as pool:
 for k,raw in zip(data['pdfs'],pool.map(get,data['pdfs'])):
  meta=data['pdfs'][k];h=digest(raw);url=meta['url'];sources[k]=h
  add('Regional PDFs',k,'Region '+k,'Hash match' if h==meta['sha256'] else 'Changed','Current '+h+' · season extract '+meta['sha256'],url,k)
  doc=pymupdf.open(stream=raw,filetype='pdf')
  found=collections.defaultdict(list)
  for page in doc:
   for block in page.get_text('blocks'):
    text=' '.join(block[4].split())
    for m in re.finditer(r'\bMap\s*('+prefix[k]+r'\s*\d{1,3}[a-z]?)\b',text,re.I):
     code=m[1].replace(' ','').upper()
     found[code].append((m.start()==0,page.number+1,text[m.start():m.start()+600]))
  for code,hits in sorted(found.items()):
   first,page,cap=max(hits,key=lambda x:(x[0],len(x[2])))
   group='Access' if re.search('motor vehicle|motorized|motorised|vehicle restriction',cap,re.I) else 'Closure' if re.search('closed|closure|no hunting|no shooting',cap,re.I) else 'Season' if re.search('open season|GOS|agricultural',cap,re.I) else 'Screen'
   add('Synopsis maps',code,cap[:115],group if first and len(cap)>12 else 'Reference only',cap+' · PDF pages '+', '.join(map(str,sorted(set(x[1] for x in hits)))),url+'#page='+str(page),k,', '.join(mus(cap)))
  for i in range(1,max([int(re.search(r'\d+',x)[0]) for x in found]+[0])+1):
   if not any(re.match(prefix[k]+str(i)+r'[A-Z]?$',c) for c in found):
    add('Numbering gaps',prefix[k]+str(i),'Check skipped or image-only map number','Review','Sequence check only. A skipped number need not indicate an existing map.',url,k)
assert len(sources)==9
for c in report.values():
 if not c['sourcePdf'].startswith('syn-'):continue
 k=c['sourcePdf'][4:-4]
 if sources[k]!=c['sourceSha256']:add('Pilot drift',c['file'],c['caption'],'Changed','Recheck geometry against regional PDF',data['pdfs'][k]['url'],k)
wmus={f['properties']['wmu_id'] for f in read('site/map-tiles/bc-success-boundaries.json')['bc']['index']['features']}
pairs=collections.defaultdict(list)
for r in data['rows']:
 for u in r['management_units'].split(', '):
  pairs[r['species'],u].append(r)
for (sp,u),rr in sorted(pairs.items()):
 add('WMU context',sp+'@'+u,sp+' · '+u,'Context' if u in wmus else 'Review',' | '.join(r['class']+' · '+r['season_text']+' · '+r['weapon_type']+' · '+r['source_units'] for r in rr),rr[0]['source_synopsis'],str(rr[0]['source_region']),u,sp)
from gos_workload import reconcile
workload=reconcile(root,rows,law,zones,download)
assert len({(r['group'],r['key']) for r in rows})==len(rows)
output={'workload':workload,'edition':data['edition'],'consolidation':re.search(r'current to ([^.]+)',plain(law))[1],'sources':sources,'rows':rows}
dest=root/'census.json'
if dest.exists():
 def byid(o):return {r['group']+' / '+r['key']:r for r in o['rows']}
 old,new=byid(read(dest)),byid(output)
 diff={k:[old.get(k),new.get(k)] for k in sorted(old.keys()|new.keys()) if old.get(k)!=new.get(k)}
 if diff:(cache/'last-census-changes.json').write_text(json.dumps(diff,ensure_ascii=False))
 print('Changed records',len(diff))
dest.write_text(json.dumps(output,ensure_ascii=False,separators=(',',':'))+'\n')
print(collections.Counter(r['group'] for r in rows))
print(collections.Counter(r['status'] for r in rows))
local=Path('site/gos-coverage')
local.mkdir(exist_ok=True)
(local/'index.html').write_bytes(Path('scripts/gos-coverage.html').read_bytes())
(local/'census.json').write_bytes(dest.read_bytes())
