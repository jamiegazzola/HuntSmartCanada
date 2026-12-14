"""Re-extract all four diagram paths with PyMuPDF 1.26.5 and compare against the gallery."""
from gos_spatial import D as base,P,json,hashlib
import pymupdf
out={}
for name,reg,pg,clip,seq,mode in [('deer-2-11','2',4,(33,399,338,710),169,'open'),('sheep-3-32','3',3,(332,536,450,663),1104,'closure'),('goat-6-20','6',5,(235,30,485,221),5,'open'),('elk-7-20','7B',4,(34,186,264,458),153,'open')]:
 p=pymupdf.open(base/f'syn-{reg}.pdf')[pg];d=next(x for x in p.get_drawings() if x['seqno']==seq)
 x0,y0,x1,y1=clip;w=x1-x0;h=y1-y0
 def pt(a):return f'{a.x-x0:.3f},{a.y-y0:.3f}'
 path='';last=None
 for it in d['items']:
  if it[0] not in ('l','c'):continue
  if last is None or (it[1]-last).norm()>.01:
   if path:path+=' Z '
   path+='M '+pt(it[1])+' '
  if it[0]=='l':path+='L '+pt(it[2])+' '
  else:path+='C '+pt(it[2])+' '+pt(it[3])+' '+pt(it[4])+' '
  last=it[-1]
 path+=' Z'
 assert len(path)>100
 out[name]={'space':'published-map','viewBox':[0,0,w,h],'path':path,'kind':mode,'sourcePathSequence':seq,'sourcePdf':f'syn-{reg}.pdf','sourcePage':pg+1,'sourceSha256':hashlib.sha256((base/f'syn-{reg}.pdf').read_bytes()).hexdigest()}
expected=json.load(open(P/'previews/source-polygons.json'))
assert len(out)==4
for key,actual in out.items():
 for field,value in actual.items():
  assert expected[key][field]==value,(key,field)
 print('PASS',key,actual['sourcePathSequence'],actual['sourcePage'])
