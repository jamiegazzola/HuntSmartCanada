#!/usr/bin/env python3
"""Saskatchewan Hunter Harvest Survey: draw-licence results by hunt (designate) code, 2024 and 2025 reports
(publications.saskatchewan.ca). Writes source-data/saskatchewan/sk-harvest.json:
  {files:[{year,url,sha256}], hunts:[{year, species, residency, kind, code, sold, surveys, success, harvest, lo, hi, page}]}
success = harvest success (%) printed in the report; harvest/lo/hi = estimated total harvest and its 95% bounds.

2025 rows print their licence type ("Draw Elk | 1 | 15 | 11 | 82 | 12 | 8 | 14").
2024 rows are grouped under a licence-type cell that spans many rows, so its label does not sit next to its first row in
the text; each type's codes are printed in sorted order, so a new type starts where the sort order restarts, and the
types come in the order their labels appear. Checked: sold licences close to that year's draw quota."""
import hashlib, json, os, re, sys
import pymupdf

CACHE = os.path.expanduser('~/Library/Caches/HuntSmart/gos-sources/saskatchewan/harvest')
OUT = os.path.join(os.path.dirname(__file__), '..', 'source-data', 'saskatchewan')
FILES = {2025: ('hhs-2025.pdf', 'https://publications.saskatchewan.ca/api/v1/products/128485/formats/154142/download'),
         2024: ('hhs-2024.pdf', 'https://publications.saskatchewan.ca/api/v1/products/126864/formats/149029/download')}
CODE = re.compile(r'^(\d{1,2}[A-Z]{0,3}|FLC|GP|GPA|[RSP]WMZ|[RSP]MZA)$')
VAL = re.compile(r'^(\d[\d,]*%?|-{2,})$')

def kind_of(label):
    l = label.upper().replace('-', ' ')
    if 'YOUTH' in l: return None
    res = 'CA' if 'CANADIAN' in l else 'SK'
    for k, v in [('ELK', 'Elk'), ('MOOSE', 'Moose'), ('PRONGHORN', 'Pronghorn'), ('WHITE TAILED', 'White-tailed Deer'), ('MULE', 'Mule Deer')]:
        if k in l: return v, res, ('Antlerless only' if 'ANTLERLESS' in l else '')
    return 'unknown', res, ''

def n(x):
    return None if x.startswith('--') else int(x.rstrip('%').replace(',', ''))

def sort_key(c):
    return c  # the report sorts codes as text ("1" < "13" < "13A" < "2E" < "FLC")

hunts, problems = [], []
files = []
for year, (fname, url) in FILES.items():
    path = os.path.join(CACHE, fname)
    files.append({'year': year, 'url': url, 'sha256': hashlib.sha256(open(path, 'rb').read()).hexdigest()})
    doc = pymupdf.open(path)
    if year == 2025:
        for pno, page in enumerate(doc, 1):
            if pno < 7: continue
            text = page.get_text()
            if 'Management Licences by Wildlife' in text or 'Licence Type\nSpecies' in text: break
            toks = [t.strip() for t in text.split('\n') if t.strip()]
            i = 0
            while i < len(toks):
                if toks[i].startswith('Draw '):
                    label = toks[i]; j = i + 1
                    while j < len(toks) and not CODE.match(toks[j]) and not VAL.match(toks[j]): label += ' ' + toks[j]; j += 1
                    if j + 6 < len(toks) and CODE.match(toks[j]) and all(VAL.match(t) for t in toks[j + 1:j + 7]):
                        k = kind_of(label)
                        if k:
                            v = [n(t) for t in toks[j + 1:j + 7]]
                            hunts.append({'year': year, 'species': k[0], 'residency': k[1], 'kind': k[2], 'code': toks[j], 'sold': v[0], 'surveys': v[1], 'success': v[2], 'harvest': v[3], 'lo': v[4], 'hi': v[5], 'page': pno})
                        i = j + 7; continue
                i += 1
    else:
        labels, rows = [], []
        for pno, page in enumerate(doc, 1):
            text = page.get_text()
            if pno < 8: continue
            toks = [t.strip() for t in text.split('\n') if t.strip()]
            lab = ''
            for t in toks:
                if re.match(r'^DRAW\b', t): lab = t
                elif lab and re.match(r'^[A-Z ]+$', t) and not CODE.match(t): lab += ' ' + t
                else:
                    if lab: labels.append(lab); lab = ''
            i = 0
            while i < len(toks):   # read rows in sequence: a code then 9 values (codes like "37" also look like values)
                t = toks[i]
                if CODE.match(t) and i + 9 < len(toks) and all(VAL.match(x) for x in toks[i + 1:i + 10]) and '%' in toks[i + 3] + ('%' if toks[i + 3].startswith('--') else ''):
                    rows.append((pno, t, [n(x) for x in toks[i + 1:i + 10]])); i += 10
                else: i += 1
        if not labels or labels[0] != 'DRAW ELK': labels = ['DRAW ELK'] + labels   # the first type's label can sit in the page-8 header block
        seg, prev = 0, None
        for pno, code, v in rows:
            if prev is not None and sort_key(code) <= sort_key(prev): seg += 1
            prev = code
            if seg >= len(labels): problems.append((year, 'more segments than labels', code)); break
            k = kind_of(labels[seg])
            if k: hunts.append({'year': year, 'species': k[0], 'residency': k[1], 'kind': k[2], 'code': code, 'sold': v[0], 'surveys': v[1], 'success': v[2], 'harvest': v[3], 'lo': v[4], 'hi': v[5], 'page': pno})
        print('2024 types in order:', labels, '| segments', seg + 1)
        if seg + 1 != len(labels): problems.append((year, 'segments', seg + 1, 'labels', len(labels)))

# check: licences sold vs that year's draw results (drawn = licences issued; sold can differ a little)
draws = json.load(open(os.path.join(OUT, 'sk-draws.json')))
drawn = {}
for h in draws['hunts']:
    t = h['type'].lower()
    if t.startswith('youth'): continue
    kind = 'Antlerless only' if h['species'] == 'Mule Deer' and 'antlerless' in t else ''
    drawn[(h['year'], h['species'], h['residency'], kind, h['hunt'])] = h['drawn']['total'] if h.get('drawn') else None
off = []
matched = 0
for h in hunts:
    d = drawn.get((h['year'], h['species'], h['residency'], h['kind'], h['code']))
    if d is None: off.append((h['year'], h['species'], h['kind'], h['code'], 'no draw hunt')); continue
    matched += 1
    if h['sold'] > d + max(2, .05 * d):   # not every drawn hunter buys the licence, so only more-than-drawn is wrong
        off.append((h['year'], h['species'], h['kind'], h['code'], 'sold', h['sold'], 'drawn', d))
json.dump({'files': files, 'hunts': hunts}, open(os.path.join(OUT, 'sk-harvest.json'), 'w'), ensure_ascii=False, indent=0)
from collections import Counter
print(len(hunts), 'harvest rows', Counter((h['year'], h['species'], h['residency'], h['kind']) for h in hunts))
print('matched to draw hunts', matched, '| mismatches', len(off), off[:25])
print('problems', problems)
