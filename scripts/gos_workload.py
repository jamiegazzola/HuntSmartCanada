"""Reconcile review items without equating document links with verified boundaries."""
import hashlib,json,re,html,collections,unicodedata
PARK_URL='https://openmaps.gov.bc.ca/geo/pub/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=pub:WHSE_TANTALIS.TA_PARK_ECORES_PA_SVW&outputFormat=json&propertyName=ADMIN_AREA_SID,PROTECTED_LANDS_NAME,PROTECTED_LANDS_CODE,PROTECTED_LANDS_DESIGNATION,FEATURE_AREA_SQM&maxFeatures=10000'
def norm(s):
 return re.sub('[^a-z0-9]','',unicodedata.normalize('NFKD',s).lower())
def reconcile(root,rows,law,zones,download):
 rules=json.loads((root/'review-links.json').read_text())
 def group(g):return {r['key']:r for r in rows if r['group']==g}
 maps=group('Synopsis maps');legal=group('Legal text');titles=group('Schedule 9')
 geometry=group('Geometry')
 def add(g,k,title,status,detail,url,units='',region=''):
  rows.append(dict(group=g,key=k,title=title,status=status,detail=detail,url=url,region=region,units=units,species=''))
 for g,v in [('legal',legal),('schedule',titles)]:
  if set(v)!=set(rules[g]):raise ValueError('Reconcile changed '+g+' source identifiers before recounting')
 assert collections.Counter(id for ids in rules['geometry'].values() for id in ids)==collections.Counter(geometry.keys())
 # Detect exact geometry reuse irrespective of the species name.
 features=json.loads((root/'zones.json').read_text())['features']+list(json.loads((root/'expanded.json').read_text())['features'].values())
 def fp(g):return hashlib.sha256(json.dumps(g,sort_keys=True,separators=(',',':')).encode()).hexdigest()
 shapes={fp(f['geometry']) for f in features}
 assert len(shapes)==len(geometry)
 packets={k:dict(row=v,clauses=[],titles=[]) for k,v in maps.items()}
 for k,t in titles.items():
  code=rules['schedule'][k] or '@'+k
  packets.setdefault(code,dict(row=t,clauses=[],titles=[]))['titles'].append(t['title'])
  t['detail']+=' · Review with '+code
 dispositions=collections.Counter()
 def zone_index(s):
  return tuple(sorted(set(re.findall(r'[1-8]-\d{1,2}',re.sub(r'-0(?=\d)','-',s)))))
 reuse=collections.defaultdict(list)
 for k,z in zones.items():
  if k.startswith(('G_','M_')) and k[-1].isalpha() and z.get('g'):
   reuse[k[0],zone_index(k),k[-1]].append(k)
 for k,a in legal.items():
  code=rules['legal'][k]
  if code in ['parks','context']:
   a['status']='Park list' if code=='parks' else 'Context'
  else:
   if code.startswith('@'):code=rules['schedule'][code[1:]] or code
   if code.startswith('law-'):packets.setdefault(code,dict(row=a,clauses=[],titles=[]))
   for part in code.split():packets[part]['clauses'].append(a)
   a['status']='Written area' if code.startswith('law-') else 'Linked'
   a['detail']+=' · Review with '+code
  dispositions[a['status']]+=1
 candidates=set()
 for k,p in packets.items():
  r=p['row'];ids=rules['geometry'].get(k,[])
  more=[];refs=[]
  for a in p['clauses']:
   text=a['detail'].split(' · Review with')[0]
   refs.append(a['key'])
   m=re.search(r"(Mountain Goat|Moose) Zone ([A-Z]) of ",text,re.I)
   if m and not re.search('GOS',text,re.I):
    key=('G' if 'goat' in m[1].lower() else 'M',zone_index(text.split('as shown')[0]),m[2].upper())
    more.extend(reuse.get(key,[]))
  more=sorted(set(more));candidates.update(more)
  status='Preview' if ids else 'LEH candidate' if more else 'Map review' if k in maps else 'Title only' if k.startswith('@') else 'Written area'
  title=r['title'] if k!='J22' else 'J22 · Crater Mountain citation only. Compare with J20.'
  if k.startswith('law-'):title+=' · '+k
  details=[r['detail'].split(' · Review with')[0]]
  if p['titles']:details.append('Schedule 9 • '+' / '.join(p['titles']))
  if ids:details.append('Preview IDs • '+', '.join(ids))
  if more:details.append('Check LEH source edition • '+', '.join(more))
  if refs:details.append('Search Legal text by ID • '+', '.join(refs))
  if k in ('E16','F1'):details.append('Tweedsmuir overlaps another sheet. Preserve the different unit scopes.')
  add('Boundary work',k,title,status,' · '.join(details),r['url'],r['units'],r['region'])
 # Section 19 is a list, so matching only keywords in individual paragraphs misses most names.
 paragraphs=[' '.join(html.unescape(re.sub('<[^>]*>',' ',b)).split()) for b in re.findall(r'<p\b[^>]*>(.*?)</p>',law,re.I|re.S)]
 start=next(i for i,x in enumerate(paragraphs) if x.startswith('19 (1) Between June 16'))
 end=paragraphs.index('Schedule 1',start)
 parks=collections.defaultdict(list);sub=1
 for x in paragraphs[start+1:end]:
  if re.match(r'^\([2-6]\) ',x):sub=int(x[1]);continue
  if 'M.U.' not in x:continue
  name=re.split(r'\s+\(M\.U\.|\s+—\s+th(?:at|ose) portion|, that portion',x)[0]
  if sub==6:name=name.split(' in ',1)[1]
  key=norm(name)
  assert 'M.U.' not in name
  parks[key].append((name,sub,x))
 dataset=json.loads(download('park-ids.json',PARK_URL))
 assert len(dataset['features'])==dataset['numberMatched']
 index=collections.defaultdict(set)
 for f in dataset['features']:
  props=f['properties']
  index[norm(props['PROTECTED_LANDS_NAME'])].add(str(props['ADMIN_AREA_SID']))
 for key,values in sorted(parks.items()):
  name=values[0][0];ids=sorted(index[key]);clauses=' / '.join('19('+str(n)+') '+x for _,n,x in values)
  status='Check name' if len(ids)!=1 else 'Check scope' if len(values)>1 or 'portion' in clauses else 'Registry candidate'
  add('Protected lands',key,name,status,clauses+' · Provincial registry ID '+(', '.join(ids) or 'unresolved')+' · Verify geographic scope, exceptions and dates separately.',next(iter(legal.values()))['url'],', '.join(zone_index(clauses)))
 groups=collections.Counter(r['status'] for r in rows if r['group']=='Boundary work')
 park_counts=collections.Counter(r['status'] for r in rows if r['group']=='Protected lands')
 assert sum(groups.values())==len(packets) and groups['Preview']==len(rules['geometry'])
 assert sum(park_counts.values())==len(parks)
 results=dict(maps=len(maps),mapsWithPreview=len(rules['geometry']),previewShapes=len(shapes),mapIDsWithoutPreview=len(maps)-len(rules['geometry']),reviewItems=len(packets),breakdown=dict(groups),legal=dict(dispositions),lehCandidates=sorted(candidates),parkEntries=sum(map(len,parks.values())),parkNames=len(parks),parkBreakdown=dict(park_counts),parkSource=PARK_URL)
 print(results)
 return results
