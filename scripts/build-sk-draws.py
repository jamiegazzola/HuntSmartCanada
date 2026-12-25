#!/usr/bin/env python3
"""Saskatchewan draw odds for the Hunt Map: joins the official draw results (sk-draws.json, scripts/parse-sask-draws.py)
to map zones using the 2026-27 Hunters Guide wording "(Designate WMZ X)" (sk-gos-panel.json rows, scripts/build-sk-gos.py).

Hunt code -> zones:
  1. a guide designate: the zone group printed just before "(Designate WMZ X)", e.g. elk 6 = "Combined WMZs 6 and 7E";
  2. pronghorn: the hunt name in the results ("COMBINED WMZS 1, 15 AND 18");
  3. otherwise the code itself when it is a zone (37, 2E), or a zone + A (antlerless, 37A), or a split zone (29E -> 29, partial).
Codes with no zone (parks such as GP, Greenwater Lake Provincial Park) are kept, listed without map shading.
Odds per pool = drawn / (drawn + unsuccessful): applicants drawn for another of their hunt choices are left out (the 2022
results do not balance applied = drawn + unsuccessful + other, so the "applied" column is not used for odds).
Writes source-data/saskatchewan/sk-draws-panel.json."""
import json, os, re, importlib.util
ROOT = os.path.join(os.path.dirname(__file__), '..')
OUT = os.path.join(ROOT, 'source-data', 'saskatchewan')
spec = importlib.util.spec_from_file_location('skg', os.path.join(os.path.dirname(__file__), 'build-sk-gos.py'))
panel = json.load(open(os.path.join(OUT, 'sk-gos-panel.json')))
draws = json.load(open(os.path.join(OUT, 'sk-draws.json')))
WMUS = panel['wmus']
NUMBERED = [u for u in WMUS if re.match(r'\d', u)]

def zkey(z):
    m = re.match(r'(\d+)([A-Z]*)$', z); return (int(m.group(1)), m.group(2)) if m else (999, z)

def units_of(text):
    """Zones named in a short zone-group text ('Combined WMZs 6 and 7E', 'WMZ 37 including Duck Mountain Provincial Park')."""
    t = text.replace('68 South', '68S').replace('68 North', '68N').replace('–', '-')
    out = []
    for m in re.finditer(r'\b(?:WMZs?|ZONES?|WMZS)\s*(\d{1,2}[EWNS]?(?:\s*(?:,\s*and|,|and|AND|-)\s*\d{1,2}[EWNS]?)*)', t, re.I):
        for piece in re.split(r'\s*(?:,|\band\b)\s*', m.group(1), flags=re.I):
            piece = piece.strip()
            if not piece: continue
            if '-' in piece:
                a, b = [x.strip() for x in piece.split('-')]
                ka, kb = zkey(a), zkey(b)
                out += [z for z in NUMBERED if (ka[0], ka[1]) <= zkey(z) <= (kb[0], kb[1] or 'ZZ')]
            elif piece in NUMBERED: out.append(piece)
            else:
                n = int(re.match(r'\d+', piece).group(0)); out += [z for z in NUMBERED if zkey(z)[0] == n]
    low = t.lower()
    if 'saskatoon' in low: out.append('SWMZ')
    if 'regina' in low: out.append('RWMZ')
    if 'prince albert' in low: out.append('PWMZ')
    if re.search(r'fort [aà] la corne', low) and not re.search(r'not including fort', low): out.append('FLC')
    return sorted(set(out), key=WMUS.index)

# 1. designates from the guide
desig = {}   # species -> code -> {units, text}
for r in panel['rows']:
    t = r['unitsText']
    prev = 0
    for m in re.finditer(r'\(Designate(?: WMZ)? ([A-Z0-9]+)\)', t):
        seg = t[prev:m.start()]
        prev = m.end()
        starts = [x.start() for x in re.finditer(r'Combined WMZs?|WMZs?\s*\d|Saskatoon Wildlife|Regina/Moose Jaw|Prince Albert Wildlife|Fort [aà] la Corne WMU|Greenwater Lake Provincial Park', seg)]
        if not starts: continue
        # the group starts at the last zone keyword, unless that keyword sits inside "including ... within WMZ n" text
        # the group starts at the last zone keyword that is not just locating a park ("... within WMZ 56")
        s0 = next((x for x in reversed(starts) if not re.search(r'(within|portion of)\s*$', seg[max(0, x - 15):x])), starts[0])
        grp = seg[s0:].strip()
        u = [] if grp.startswith('Greenwater') else units_of(grp)
        desig.setdefault(r['species'], {})[m.group(1)] = {'units': u, 'text': grp}

def hunt_units(sp, code, name):
    d = desig.get(sp, {}).get(code)
    if d: return d['units'], False, d['text']
    if sp == 'Pronghorn' and name: return units_of('WMZs ' + re.sub(r'(?i)^combined wmzs?\s*', '', name)), False, name
    if code in WMUS: return [code], False, ''
    if code.endswith('A') and code[:-1] in WMUS: return [code[:-1]], False, ''
    m = re.match(r'^(\d{1,2})([EWNS])A?$', code)
    if m:
        z = [x for x in NUMBERED if zkey(x)[0] == int(m.group(1))]
        if z: return z, True, ''
    return [], False, ''

POOLS = draws['pools']
out = {}
unmapped = set()
for h in draws['hunts']:
    if h['type'].lower().startswith('youth'): continue      # youth antlerless mule deer: separate youth-only draw, not shown
    sp, res = h['species'], h['residency']
    key = res + '|' + h['hunt'] + '|' + h['type'].lower().replace('bulls only', 'bull only')
    units, partial, text = hunt_units(sp, h['hunt'], h.get('name', ''))
    if not units: unmapped.add((sp, h['hunt'], h['year']))
    e = out.setdefault(sp, {}).setdefault(key, {'code': h['hunt'], 'type': h['type'] or 'Either-sex', 'residency': res, 'units': units, 'partial': partial, 'group': text, 'name': h.get('name', ''), 'years': {}})
    def arr(k):
        b = h.get(k)
        if not b: return None
        if res == 'SK' and 'legacy' in b: return [b['total']] + [b[p] for p in POOLS]
        return [b['total'], b.get('familySponsored'), b.get('notFamilySponsored')] if 'familySponsored' in b else [b['total']]
    e['years'][h['year']] = {'quota': h['quota'], 'applied': arr('applied'), 'drawn': arr('drawn'), 'unsuccessful': arr('unsuccessful'), 'other': arr('other'), 'page': h['page'], 'file': h['file']}
# Hunter Harvest Survey success by hunt (scripts/parse-sask-harvest.py), joined on species + residency + code (+ antlerless for mule deer)
harvest = json.load(open(os.path.join(OUT, 'sk-harvest.json')))
joined = 0
for hv in harvest['hunts']:
    for key, e in out.get(hv['species'], {}).items():
        res_, code, typ = key.split('|')
        if res_ != hv['residency'] or code != hv['code'] or ('antlerless' in typ) != (hv['kind'] == 'Antlerless only' or (hv['species'] != 'Mule Deer' and 'antlerless' in typ)): continue
        y = e['years'].get(hv['year'])
        if y is not None:
            y['harvest'] = {k: hv[k] for k in ('sold', 'surveys', 'success', 'harvest', 'lo', 'hi', 'page')}; joined += 1
print('harvest rows joined', joined, 'of', len(harvest['hunts']))
files = {f['year']: {} for f in draws['files']}
for f in draws['files']: files[f['year']][f['residency']] = f['url']
res = {'years': sorted(files), 'files': files, 'harvestFiles': {str(f['year']): f['url'] for f in harvest['files']}, 'pools': ['Legacy', 'Super A', 'A', 'B', 'C', 'D'], 'species': out,
       'note': 'Odds = drawn / (drawn + unsuccessful) in each pool; applicants drawn for another hunt choice are excluded.'}
json.dump(res, open(os.path.join(OUT, 'sk-draws-panel.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print('hunts', {k: len(v) for k, v in out.items()}, '| KB', os.path.getsize(os.path.join(OUT, 'sk-draws-panel.json')) // 1024)
print('2026 hunts with no zone:', sorted({(s, c) for s, c, y in unmapped if y == 2026}))
print('designates', {k: len(v) for k, v in desig.items()})
