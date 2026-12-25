#!/usr/bin/env python3
"""Read the big game season tables of the official 2026-27 Saskatchewan Hunters Guide (pages 14-20).

Source: https://publications.saskatchewan.ca/api/v1/products/121483/formats/140653/download (2026_Hunters_Guide.pdf),
cached at ~/Library/Caches/HuntSmart/gos-sources/saskatchewan/hunters-guide.pdf. Needs PyMuPDF.
Each table row is paired with the species heading above it in the same column (the pages have two columns).
Writes source-data/saskatchewan/sk-seasons-raw.json; scripts/build-sk-gos.py turns it into per-zone data."""
import json, os, re, sys, hashlib
import pymupdf

PDF = os.path.expanduser('~/Library/Caches/HuntSmart/gos-sources/saskatchewan/hunters-guide.pdf')
OUT = os.path.join(os.path.dirname(__file__), '..', 'source-data', 'saskatchewan', 'sk-seasons-raw.json')
SOURCE = 'https://publications.saskatchewan.ca/api/v1/products/121483/formats/140653/download'
MID = 289  # page column split (points)

def clean(s):
    s = (s or '').replace('\u2013', '-').replace('\u2014', '-').replace('\u00a0', ' ')
    s = re.sub(r'-\s*\n\s*', '-', s)  # "either-\nsex"
    return re.sub(r'\s+', ' ', s).strip()

doc = pymupdf.open(PDF)
rows, last = [], {0: None, 1: None}
for p in range(14, 21):
    page = doc[p - 1]
    heads = []
    for b in page.get_text('dict')['blocks']:
        for l in b.get('lines', []):
            sz = max(s['size'] for s in l['spans']); t = ''.join(s['text'] for s in l['spans']).strip()
            if 15.5 <= sz <= 16.5 and t:
                heads.append((l['bbox'][1], 0 if l['bbox'][0] < MID else 1, t))
    heads.sort()
    def heading(col, y):
        hs = [h for h in heads if h[1] == col and h[0] < y]
        if len(hs) >= 2 and hs[-1][0] - hs[-2][0] < 25:  # species line + residency line
            return hs[-2][2], hs[-1][2]
        return None
    for t in page.find_tables().tables:
        extracted = t.extract()
        for r, ext in zip(t.rows, extracted):
            cells = r.cells
            for half in (0, 1):
                part = list(zip(cells, ext))[half * 3: half * 3 + 3]
                if len(part) < 3 or not part[0][0]:
                    continue
                zones, dates, bag = (clean(x[1]) for x in part)
                if not zones or zones.startswith('Wildlife management zones open') or 'Additional information' in zones:
                    continue
                col = 0 if part[0][0][0] < MID else 1
                # A right-hand column with no heading of its own on this page continues the left heading (e.g. antlerless moose, p.14).
                h = heading(col, part[0][0][1]) or (heading(0, part[0][0][1]) if col == 1 and not any(x[1] == 1 and x[0] < part[0][0][1] for x in heads) else None) or last[col]
                if not h:
                    continue
                last[col] = h
                rows.append(dict(page=p, species=h[0], who=h[1], zones=zones, dates=dates, bag=bag))
digest = hashlib.sha256(open(PDF, 'rb').read()).hexdigest()
json.dump(dict(source=SOURCE, sha256=digest, edition='2026-27', rows=rows), open(OUT, 'w'), indent=1, ensure_ascii=False)
print(len(rows), 'rows ->', os.path.relpath(OUT))
