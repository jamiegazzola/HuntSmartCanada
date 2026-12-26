from pathlib import Path
import json,html,re,hashlib
s=(Path.home()/'Library/Caches/HuntSmart/gos-sources/regulation.html').read_text()
rows=json.load(open('site/gos-zone-pilot/reconciliation.json'))['unassigned']
keys={r['id'] for r in rows}
prev=[];out={}
for b in re.findall(r'<p\b[^>]*>(.*?)</p>',s,re.S|re.I):
 t=' '.join(html.unescape(re.sub('<[^>]*>',' ',b)).split())
 k=hashlib.sha256(t.encode()).hexdigest()[:16]
 if k in keys:
  out[k]=prev[-3:]+[t]
  print(next(i for i,r in enumerate(rows) if r['id']==k),prev[-1][:75],'=>',t[:45])
 prev.append(t)
Path('source-data/bc-harvest/gos-zone-pilot/area-context.json').write_text(json.dumps(out))
