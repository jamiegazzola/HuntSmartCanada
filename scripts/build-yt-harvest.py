"""Build source-data/yukon/yt-harvest.json: licensed big game harvest by Game Management Subzone, 1995-2023.

Source: Government of Yukon, "Big game licensed harvest trends in the Yukon: 1995 to 2023" (October 2026).
The report publishes per-subzone harvest only as shaded maps (4 classes per species, one small map per period),
so each map is read by fitting the GeoYukon subzones onto it and sampling the shade inside every subzone:

  fit_whole.py   whole-Yukon maps (moose, Northern Mountain caribou, sheep, black bear, grizzly)
  fit_border.py  zoomed northern map fitted on the visible Yukon border (migratory caribou)
  fit_labels.py  zoomed southern maps fitted on their printed subzone numbers (bison, elk, deer)

Fits are cached in ~/Library/Caches/HuntSmart/gos-sources/yukon/harvest-fits/; pass --refit to redo them (≈20 min).
A reading is kept only when it is a clean match for a legend colour; anything else is stored as null ("unclear"),
never guessed. Mountain goat is left out: its maps cover two tiny areas with 0-3 goats a year, too small to read.

usage: python -I scripts/build-yt-harvest.py [--refit]
"""
import hashlib, json, os, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'source-data' / 'yukon' / 'yt-harvest.json'
CACHE = Path.home() / 'Library/Caches/HuntSmart/gos-sources/yukon'
PDF = CACHE / 'user-2026-12-21' / 'env-big-game-licensed-harvest-trends-yukon-1995-2023.pdf'
FITS = CACHE / 'harvest-fits'
URL = 'https://yukon.ca/sites/default/files/env/env-big-game-licensed-harvest-trends-yukon-1995-2023.pdf'
HERE = Path(__file__).resolve().parent / 'yt-harvest'

P7 = ['1995–99', '2000–04', '2005–09', '2010–14', '2015–19', '2020', '2021–23']
Y7 = [5, 5, 5, 5, 5, 1, 3]
# key: panel species name, figure, page, who, classes (upper bounds of classes 1-4), periods, fitter
SPECIES = {
  'moose':       dict(species='Moose', label='Moose', fig='Figure 18', page=27, who='All licensed hunters', top=[5, 10, 15, 24], periods=P7, years=Y7, fit='whole'),
  'caribou-nm':  dict(species='Caribou', label='Northern Mountain caribou', fig='Figure 29', page=38, who='All licensed hunters', top=[3, 6, 9, 18], periods=P7, years=Y7, fit='whole'),
  'caribou-mig': dict(species='Caribou', label='Migratory caribou (98% Porcupine herd)', fig='Appendix 2, Figure 2', page=90, who='All licensed hunters', top=[5, 10, 50, 138], periods=P7, years=Y7, fit='border', scale=(0.5, 0.8)),
  'sheep':       dict(species='Thinhorn Sheep', label='Thinhorn sheep', fig='Figure 39', page=47, who='All licensed hunters', top=[2, 4, 6, 13], periods=P7, years=Y7, fit='whole'),
  'bison':       dict(species='Wood Bison', label='Wood bison', fig='Figure 47', page=55, who='All licensed hunters', top=[8, 16, 24, 33],
                      periods=['1997–99', '2000–04', '2005–09', '2010–14', '2015–19', '2020', '2021–23'], years=[3, 5, 5, 5, 5, 1, 3], fit='labels',
                      anchors={"panel": 1, "pts": {"5-23": [1371, 199], "5-43": [1475, 298], "7-05": [1509, 521], "5-41": [1388, 463], "5-26": [1464, 240], "5-49": [1513, 469]}, "legend": [[117, 251], [117, 299], [117, 348], [117, 397]]}),
  'blackbear':   dict(species='Black Bear', label='Black bear', fig='Figure 54', page=60, who='All licensed hunters', top=[1, 2, 3, 7], periods=P7, years=Y7, fit='whole'),
  'grizzly':     dict(species='Grizzly Bear', label='Grizzly bear', fig='Figure 64', page=68, who='All licensed hunters', top=[0.5, 1, 2, 3], periods=P7, years=Y7, fit='whole'),
  'elk':         dict(species='Elk', label='Elk', fig='Figure 79', page=82, who='Resident hunters (elk is resident-only)', top=[2, 4, 6, 9],
                      periods=['2009', '2010–14', '2015–19', '2020–23'], years=[1, 5, 5, 4], fit='labels',
                      anchors={"panel": 0, "pts": {"5-43": [1092, 264], "8-01": [1165, 283], "8-04": [1205, 368], "5-47": [1076, 446], "7-02": [1066, 490], "7-01": [1020, 479], "5-49": [1133, 451]}, "legend": [[198, 322], [198, 371], [198, 420], [198, 469]]}),
  'deer':        dict(species='Deer', label='Deer', fig='Figure 81', page=84, who='Resident hunters', top=[1, 2, 3, 6],
                      periods=['2006–09', '2010–14', '2015–19', '2020–23'], years=[4, 5, 5, 4], fit='labels',
                      anchors={"panel": 0, "pts": {"4-14": [1181, 206], "8-01": [1165, 283], "8-04": [1205, 368], "5-46": [1057, 430], "8-16": [1323, 544], "7-02": [1066, 490], "8-14": [1265, 496]}, "legend": [[198, 322], [198, 371], [198, 420], [198, 469]]}),
}
# Subzone numbers printed on the zoomed maps (read from the report), per period. These are always kept.
LABELS = {
  'bison': ['525 530 535 539 540 542 543 544 545 546 547 548 549 704 705',
            '523 525 526 530 533 535 539 540 541 542 543 544 545 546 547 548 549 701 704 705',
            '525 526 530 533 534 535 536 538 539 540 541 542 543 544 545 546 547 548 549 550 701 702 703 704 705 706',
            '525 530 532 533 534 536 538 539 540 541 542 543 544 545 546 547 548 549 550 701 702 704 705 801',
            '524 525 526 530 532 533 534 535 536 538 539 540 541 542 543 544 545 546 547 548 549 550 704 705 713 801 802',
            '523 525 526 530 533 536 538 539 540 541 542 543 544 545 546 547 548 549 550 551 701 801',
            '514 525 526 528 530 533 535 536 537 538 539 540 541 542 543 544 545 546 547 548 549 550 701 702 704 801'],
  'elk': ['543 801 804 550 547 549 701 702 715', '544 804 550 549 715 705', '801 544 804 550 546 549 701 715', '801 544 545 804 546 547 550 701 715 813'],
  'deer': ['414 801 804 546 549 550 701 702 705 813 814 816', '413 801 804 541 701 549 550 715 813 705', '414 543 801 802 804 541 701 549 550 813 907', '414 801 804 541 550 813'],
}
GREYS = [255, 189, 128, 66, 5]  # no harvest, class 1..4 (whole-Yukon and migratory maps)


def gms(code):  # '542' -> '5-42', '1019' -> '10-19'
  return code[:-2] + '-' + code[-2:]


def run_fit(key, cfg):
  img = FITS / (key + '.jpg')
  if not img.exists():
    import fitz
    doc = fitz.open(PDF)
    best = max(doc[cfg['page'] - 1].get_images(full=True), key=lambda i: i[2] * i[3])
    img.write_bytes(doc.extract_image(best[0])['image'])
  py = [sys.executable, '-I', '-W', 'ignore']
  out = str(FITS / key)
  if cfg['fit'] == 'whole': cmd = py + [str(HERE / 'fit_whole.py'), str(img), out]
  elif cfg['fit'] == 'border': cmd = py + [str(HERE / 'fit_border.py'), str(img), out, *map(str, cfg['scale'])]
  else: cmd = py + [str(HERE / 'fit_labels.py'), str(img), out, json.dumps(cfg['anchors'])]
  print('fitting', key, flush=True)
  subprocess.run(cmd, check=True)


def classify_grey(v):
  """Whole-Yukon / migratory maps: median grey of the subzone -> class, or None when it is not a clean reading."""
  med, n, p75 = v['med'], v['n'], v['p75']
  dist = [abs(med - g) for g in GREYS]
  c = dist.index(min(dist))
  if n < 8: return None                       # a few pixels: too small to read
  if min(dist) > (10 if n < 15 else 18): return None
  if c == 4 and p75 > 30: return None         # dark only in part: a road line, not a black fill
  return c


def main():
  refit = '--refit' in sys.argv
  FITS.mkdir(parents=True, exist_ok=True)
  units = [f['properties']['gms'] for f in json.load(open(ROOT / 'source-data/yukon/yt-subzones.json'))['features']]
  species, summary = {}, []
  # Road-covered subzones: narrow highway-corridor subzones read as shaded on every period of every whole-Yukon map,
  # because the black highway line covers them. Their whole-Yukon readings are unreadable, not harvest.
  shaded, total = {}, 0
  for key, cfg in SPECIES.items():
    if cfg['fit'] != 'whole': continue
    fp = FITS / (key + '.json')
    if refit or not fp.exists(): run_fit(key, cfg)
    for p in json.load(open(fp)).values():
      total += 1
      for u, v in p['units'].items():
        if v['med'] < 222: shaded[u] = shaded.get(u, 0) + 1
  road = sorted(u for u, k in shaded.items() if k == total)
  print('road-covered subzones', road)
  for key, cfg in SPECIES.items():
    fp = FITS / (key + '.json')
    if not fp.exists(): run_fit(key, cfg)
    fit = json.load(open(fp))
    panels = [fit[k] for k in sorted(fit, key=int)]
    assert len(panels) == len(cfg['periods']), (key, len(panels))
    if cfg['fit'] == 'whole':
      bad = [round(p['fit'][0], 3) for p in panels if p['fit'][0] < 0.9]
      assert not bad, (key, 'weak fit', bad)
    if cfg['fit'] == 'border':
      bad = [round(p['fit'][0], 3) for p in panels if p['fit'][0] < 0.9]
      assert not bad, (key, 'weak fit', bad)
    table, unclear = {}, 0
    for i, p in enumerate(panels):
      lab = {gms(c) for c in LABELS[key][i].split()} if key in LABELS else None
      for u, v in p['units'].items():
        if lab is not None:
          c = v['cls'] if (u in lab or v['dist'] <= 4) else 0
          if u in lab and c == 0: c = None   # a printed label means harvest; a white reading there is a misfit
        else:
          c = None if (cfg['fit'] == 'whole' and u in road) else classify_grey(v)
        if c is None: unclear += 1
        if c != 0: table.setdefault(u, [0] * len(panels))[i] = c
      if lab is not None:
        missing = lab - set(p['units'])
        assert not missing, (key, i, 'labelled subzones outside the fit', missing)
    table = {u: table[u] for u in sorted(table, key=lambda s: (int(s.split('-')[0]), int(s.split('-')[1])))}
    assert set(table) <= set(units), (key, set(table) - set(units))
    lo = [0] + cfg['top'][:-1]
    species[key] = dict(species=cfg['species'], label=cfg['label'], figure=cfg['fig'], page=cfg['page'], who=cfg['who'],
                        classes=[[lo[i], cfg['top'][i]] for i in range(4)], periods=cfg['periods'], years=cfg['years'], units=table)
    recent = sum(1 for r in table.values() if r[-1])
    summary.append((key, len(table), recent, unclear))
  out = dict(
    title='Big game licensed harvest trends in the Yukon: 1995 to 2023', publisher='Government of Yukon, Fish and Wildlife Branch',
    published='October 2026', url=URL, sha256=hashlib.sha256(PDF.read_bytes()).hexdigest(),
    method='Read from the report\'s shaded subzone maps. Each value is the report\'s class (annual average harvest range) for that period; '
           'null means the subzone is too small or too covered by a road line to read on the map.',
    roadCovered=road,
    notPublished={'Mountain Goat': 'The report\'s goat maps cover only small parts of the Liard and Southern Lakes areas, with 0–3 goats a year per subzone. See Figure 73, page 76.'},
    species=species)
  OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
  print('wrote', OUT.relative_to(ROOT), f'{OUT.stat().st_size // 1024} KB')
  print('species        subzones-with-harvest  in-latest-period  unclear-readings')
  for k, n, r, u in summary: print(f'  {k:13} {n:5} {r:12} {u:12}')


if __name__ == '__main__':
  main()
