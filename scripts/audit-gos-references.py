"""Audit the BC schedule strings used by the local pilot. Does not certify legal geography."""
from pathlib import Path
import hashlib, html, json, re, subprocess, sys
root=Path('source-data/bc-harvest/gos-zone-pilot')
def get(url):
    raw=subprocess.check_output(['curl','-fsSL','--max-time','60','--retry','2',url])
    s=' '.join(html.unescape(re.sub('<[^>]+>',' ',raw.decode())).split())
    return s,hashlib.sha256(raw).hexdigest()
law=json.loads((root.parent/'gos-current-2026-2028.json').read_text())['statute']
updates='https://www2.gov.bc.ca/gov/content/sports-culture/recreation/fishing-hunting/hunting/regulations-synopsis/regulation-synopsis-corrections-and-updates'
text,sha=get(law)
changes,update_sha=get(updates)
rows=json.loads(re.search('const HS_GOS_REFERENCE_ROWS = (.*);',Path('bc-open-seasons.js').read_text())[1])
out={'source':law,'hash':sha,'consolidation':re.search('This consolidation is current to ([^.]+)',text)[1],'corrections':updates,'updatesHash':update_sha,'updatesDate':re.search('Last updated on ([A-Za-z]+ [0-9]+, [0-9]+)',changes)[1],'partialRows':{}}
for r in rows:
    if r['kind']!='partial':continue
    phrase=' '.join(r[key] for key in ('item','animal','text','season'))
    out['partialRows'][r['id']]={'phrase':phrase,'matchCount':text.count(phrase)}
out['closureClause']='there is no open season on mountain sheep in M.U. 3-32' in text
out['pilotUpdateTerms']=[x for x in ['6-20','3-17','2-11','3-32','7-20','7-42','7-57','7-58','Cranbrook','Camelsfoot','Spatsizi','Pemberton'] if x.lower() in changes.lower()]
out['scope']='Text matching only. Review amendments, footnotes, map edition and schedule scope separately. An empty keyword result cannot rule out regional changes.'
bad=[k for k,v in out['partialRows'].items() if v['matchCount']!=1]
print(out['consolidation'],len(out['partialRows']),'partial rows. Mismatches',bad,'Update terms',out['pilotUpdateTerms'])
if bad or not out['closureClause']:sys.exit(1)
(root/'legal-review.json').write_text(json.dumps(out,indent=2)+'\n')
