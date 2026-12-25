#!/usr/bin/env python3
"""Read Saskatchewan Big Game Draw results (official HAL PDFs, 2022-2026) into one JSON.

Sources: https://www.saskatchewanhal.ca/cr/<file>.pdf, linked from the HAL "Big Game Draw Information" page, cached in
~/Library/Caches/HuntSmart/gos-sources/saskatchewan/draws/. Each hunt row: Hunt, Season type, Quota, then Applied / Drawn /
Unsuccessful / Drawn for other hunt choice, each split Total, Legacy, @ (Super A), A, B, C, D.
Checks every row: Applied = Drawn + Unsuccessful + Drawn for other choice, for the total and every pool; pools sum to the total.
Writes source-data/saskatchewan/sk-draws.json. Needs PyMuPDF."""
import json, os, re, hashlib
import pymupdf
D = os.path.expanduser('~/Library/Caches/HuntSmart/gos-sources/saskatchewan/draws')
OUT = os.path.join(os.path.dirname(__file__), '..', 'source-data', 'saskatchewan', 'sk-draws.json')
BASE = 'https://www.saskatchewanhal.ca/cr/'
FILES = {2022: ['2022-SaskatchewanResidentBigGameDrawResultsUpdated.pdf', '2022CanadianResidentWhite-tailedDeerDrawResults.pdf'],
         2023: ['2023-Saskatchewan-Resident-BigGameDraw-Results.pdf', '2023-CAResWTD-Draw-Results.pdf'],
         2024: ['2024-Sask-Resident-Big-Game-Draw-Results.pdf', '2024-Canadian-Resident WTD-Draw-Results.pdf'],
         2025: ['2025-SaskResBGD-Results-b.pdf', '2025-Can-Res-WTD-Draw-Results.pdf'],
         2026: ['2026-SaskResBGD-Results.pdf', '2026-Can-Res-WTD-Draw-result.pdf']}
h_skip = lambda code: code == '99'   # zone 99: apply only to keep or advance pool status, not a hunt
POOLS = ['legacy', 'superA', 'A', 'B', 'C', 'D']
SPECIES = [('WHITE-TAILED', 'White-tailed Deer'), ('WHITE TAILED', 'White-tailed Deer'), ('MULE', 'Mule Deer'), ('ELK', 'Elk'), ('MOOSE', 'Moose'), ('PRONGHORN', 'Pronghorn'), ('ANTELOPE', 'Pronghorn')]
num = lambda s: int(str(s).replace(',', '').strip() or 0)
hunts, problems, files, idgap = [], [], [], []
for year, names in FILES.items():
    for fname in names:
        path = os.path.join(D, fname)
        res = 'CA' if re.search(r'Canadian|CAN|CARes|Can-Res', fname) else 'SK'
        files.append({'year': year, 'residency': res, 'url': BASE + fname.replace(' ', '%20'), 'sha256': hashlib.sha256(open(path, 'rb').read()).hexdigest()})
        doc = pymupdf.open(path)
        species = None
        title = ''
        for pno, page in enumerate(doc, 1):
            tm = re.search(r'20\d\d\s*DRAW\s+([^\n]+)', page.get_text().replace('\xa0', ' ').replace('\u2010', '-'))
            if tm:
                title = tm.group(1).strip().upper()
                for k, v in SPECIES:
                    if k in title: species = v; break
            for t in page.find_tables().tables:
                for row in t.extract():
                    cells = [re.sub(r'\s+', ' ', (c or '')).replace('\u2010', '-').replace('\u2011', '-').strip() for c in row]
                    first = cells[0] if cells else ''
                    m = re.search(r'DRAW (.*)$', first.upper())
                    if m:
                        title = m.group(1).strip()
                        for k, v in SPECIES:
                            if k in title: species = v; break
                        continue
                    hm = re.match(r'^([0-9]{1,2}[A-Z]{0,3}|[A-Z]{2,5}[A-Z0-9]{0,2})(?:\s*-\s*(.+))?$', first)
                    if not hm: continue
                    rest = [c for c in cells[1:] if c]
                    typ = ''
                    if rest and not re.match(r'^[\d,]+( |$)', rest[0]): typ = rest.pop(0)
                    nums = [num(x) for c in rest for x in c.split() if re.match(r'^[\d,]+$', x)]
                    if not nums: continue
                    quota, vals = nums[0], nums[1:]
                    if h_skip(hm.group(1)): continue
                    if not typ:   # older mule deer / pronghorn pages: the page title says which draw
                        typ = 'Youth antlerless' if 'YOUTH' in title else 'Antlerless only' if 'ANTLERLESS' in title else 'Either-sex' if 'EITHER' in title or 'PRONGHORN' in title else ''
                    h = {'year': year, 'residency': res, 'species': species or ('White-tailed Deer' if res == 'CA' else None), 'hunt': hm.group(1),
                         'name': (hm.group(2) or '').title(), 'type': typ.replace('\u2010', '-'), 'quota': quota, 'page': pno, 'file': fname}
                    if res == 'SK' and len(vals) == 28:
                        blk = {k: vals[i * 7:(i + 1) * 7] for i, k in enumerate(['applied', 'drawn', 'unsuccessful', 'other'])}
                        for k, v in blk.items():
                            if sum(v[1:]) != v[0]: problems.append((year, fname, h['hunt'], k, 'pools do not sum'))
                        if blk['applied'][0] != blk['drawn'][0] + blk['unsuccessful'][0] + blk['other'][0]: idgap.append((year, h['hunt']))
                        for k, v in blk.items(): h[k] = dict(total=v[0], **dict(zip(POOLS, v[1:])))
                    elif res == 'SK' and len(vals) == 4:   # antlerless mule deer: totals only, no pools
                        for k, v in zip(['applied', 'drawn', 'unsuccessful', 'other'], vals): h[k] = {'total': v}
                    elif res == 'CA' and len(vals) in (6, 9, 12):   # Canadian resident WTD: Total / Family sponsored / Not family sponsored
                        names = ['applied', 'drawn', 'unsuccessful', 'other'][:len(vals) // 3]
                        for i, k in enumerate(names):
                            a, fs, nfs = vals[i * 3:i * 3 + 3]
                            if fs + nfs != a: problems.append((year, fname, h['hunt'], k, 'family split does not sum'))
                            h[k] = {'total': a, 'familySponsored': fs, 'notFamilySponsored': nfs}
                    else:
                        problems.append((year, fname, h['hunt'], len(vals), 'unexpected column count')); continue
                    if not h['species']: problems.append((year, fname, h['hunt'], 'no species')); continue
                    hunts.append(h)
json.dump({'files': files, 'pools': POOLS, 'hunts': hunts}, open(OUT, 'w'), separators=(',', ':'))
from collections import Counter
print(len(hunts), 'hunts', Counter((h['year'], h['residency'], h['species']) for h in hunts))
print('problems', len(problems), problems[:12])
print('rows where applied != drawn+unsuccessful+other (total):', Counter(y for y, _ in idgap))
