'use strict';
/* Adds Yukon to the Species Map (site/species-map), after install-alberta-species.cjs.
   Yukon data is public (Government of Yukon, Open Government Licence - Yukon): Wildlife Key Areas for big game and
   caribou herd ranges, built by scripts/build-yt-species.py into source-data/yukon/. BC layers and behaviour are untouched:
   every Yukon branch is keyed on province === 'yt'. Safe to re-run: data and the Yukon module are refreshed, patches apply once. */
(function installYukon() {
  const fs = require('node:fs');
  const path = require('node:path');
  const target = path.join('site', 'species-map');
  const appFile = path.join(target, 'app.js'), htmlFile = path.join(target, 'index.html'), cssFile = path.join(target, 'app.css');
  const assert = (ok, m) => { if (!ok) throw Error('Yukon species installer: ' + m); };
  assert(fs.existsSync(appFile) && fs.existsSync(htmlFile), 'species map missing');

  // data + module (always refreshed)
  const src = path.join('source-data', 'yukon'), out = path.join(target, 'data', 'yukon');
  fs.mkdirSync(out, { recursive: true });
  const files = fs.readdirSync(path.join(src, 'yt-species')).filter(f => /^[a-z]+\.json$/.test(f));
  assert(files.length >= 9, 'Yukon species data missing (run scripts/build-yt-species.py)');
  for (const f of files) fs.copyFileSync(path.join(src, 'yt-species', f), path.join(out, f));
  fs.copyFileSync(path.join(src, 'yt-caribou-herds.json'), path.join(out, 'caribou-herds.json'));
  // mapped key-area coverage grid (scripts/build-yt-coverage.py) for sheep, moose and caribou
  if (fs.existsSync(path.join(src, 'yt-coverage.json'))) fs.copyFileSync(path.join(src, 'yt-coverage.json'), path.join(out, 'coverage.json'));
  fs.copyFileSync(path.join('species-map', 'yukon-species.js'), path.join(target, 'yukon-species.js'));
  const ver = require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(target, 'yukon-species.js'))).digest('hex').slice(0, 12);

  let app = fs.readFileSync(appFile, 'utf8'), html = fs.readFileSync(htmlFile, 'utf8'), css = fs.readFileSync(cssFile, 'utf8');
  if (app.includes('HUNTSMART_YUKON_SPECIES')) {
    html = html.replace(/yukon-species\.js\?v=[0-9a-f]+/, 'yukon-species.js?v=' + ver);
    fs.writeFileSync(htmlFile, html);
    console.log('Yukon species map already installed; data and module refreshed.');
    return;
  }
  assert(app.includes('const ALBERTA_BOUNDS ='), 'run install-alberta-species.cjs first');
  const once = (before, after, label) => {
    assert(app.includes(before), label + ' anchor missing');
    assert(app.indexOf(before) === app.lastIndexOf(before), label + ' anchor not unique');
    app = app.replace(before, after);
  };
  const all = (before, after, label, min = 1) => {
    const n = app.split(before).length - 1;
    assert(n >= min, label + ' anchor missing');
    app = app.split(before).join(after);
  };
  once("  const ALBERTA_BOUNDS = { north: 60.0, south: 49.0, east: -110.0, west: -120.0 };",
    "  const ALBERTA_BOUNDS = { north: 60.0, south: 49.0, east: -110.0, west: -120.0 };\n" +
    "  const YT = window.HUNTSMART_YUKON_SPECIES;\n  const yukonByKey = Object.fromEntries((YT?.list || []).map(item => [item.key, item]));\n  const YUKON_BOUNDS = YT?.bounds || { north: 69.7, south: 60.0, east: -123.8, west: -141.0 };", 'bounds');
  // species list, storage keys, defaults
  once("    const list = province === 'ab' ? AB_SPECIES : SPECIES.filter(item => DISPLAYED_SPECIES.has(item.key));",
    "    const list = province === 'yt' ? YT.list : province === 'ab' ? AB_SPECIES : SPECIES.filter(item => DISPLAYED_SPECIES.has(item.key));", 'list');
  once("    const storageKey = province === 'ab' ? 'alberta-species-map-v1' : 'bc-species-map-v2';",
    "    const storageKey = province === 'yt' ? 'yukon-species-map-v1' : province === 'ab' ? 'alberta-species-map-v1' : 'bc-species-map-v2';", 'storage');
  once("(province === 'ab' ? 'caribou' : 'mule_deer');", "(province === 'yt' ? 'sheep' : province === 'ab' ? 'caribou' : 'mule_deer');", 'default');
  all("eraControl.hidden = province === 'ab';", "eraControl.hidden = province !== 'bc';", 'era hidden', 2);
  all("eraControl.style.display = province === 'ab' ? 'none' : '';", "eraControl.style.display = province !== 'bc' ? 'none' : '';", 'era display');
  once("    abProvinceButton.setAttribute('aria-pressed', String(province === 'ab'));",
    "    abProvinceButton.setAttribute('aria-pressed', String(province === 'ab'));\n    document.getElementById('province-yukon')?.setAttribute('aria-pressed', String(province === 'yt'));\n    document.body.classList.toggle('province-yukon', province === 'yt');\n    if (province !== 'yt') YT?.clear();", 'buttons');
  once("    if (next !== 'bc' || next === province) return;", "    if ((next !== 'bc' && next !== 'yt') || next === province) return;", 'switch');
  all("province === 'ab' ? ALBERTA_BOUNDS : BOUNDS", "province === 'yt' ? YUKON_BOUNDS : province === 'ab' ? ALBERTA_BOUNDS : BOUNDS", 'fit bounds', 2);
  once("  abProvinceButton.addEventListener('click', () => changeProvince('ab'));",
    "  abProvinceButton.addEventListener('click', () => changeProvince('ab'));\n  document.getElementById('province-yukon')?.addEventListener('click', () => changeProvince('yt'));", 'Yukon button');
  once("    if (province === 'ab') return;\n    const wasTrophy", "    if (province !== 'bc') return;\n    const wasTrophy", 'era change');
  all("(province === 'ab' ? albertaByKey : speciesByKey)[select.value]", "(province === 'yt' ? yukonByKey : province === 'ab' ? albertaByKey : speciesByKey)[select.value]", 'selected item');
  once("    evidenceToggle.hidden = province === 'ab' ||", "    evidenceToggle.hidden = province !== 'bc' ||", 'evidence');
  once("    localStorage.setItem(province === 'ab' ? 'alberta-species-map-v1' : 'bc-species-map-v2', item.key);",
    "    localStorage.setItem(province === 'yt' ? 'yukon-species-map-v1' : province === 'ab' ? 'alberta-species-map-v1' : 'bc-species-map-v2', item.key);", 'save species');
  all("province === 'ab' ? 'alberta-species-map-view-v1' : 'bc-species-map-view-v2'",
    "province === 'yt' ? 'yukon-species-map-view-v1' : province === 'ab' ? 'alberta-species-map-view-v1' : 'bc-species-map-view-v2'", 'view storage', 2);
  once("(province === 'ab' ? { lat: 54.5, lng: -114.8 } : { lat: 54.4, lng: -125.7 })",
    "(province === 'yt' ? YT.center : province === 'ab' ? { lat: 54.5, lng: -114.8 } : { lat: 54.4, lng: -125.7 })", 'center');
  // WMU hover is BC / Alberta only
  once("{blocked:()=>terrainEnabled}", "{blocked:()=>terrainEnabled||province==='yt'}", 'hover');
  // render branch: before Alberta's
  once("      } else if (province === 'ab') {\n        const note = document.getElementById('layer-note');",
    "      } else if (province === 'yt') {\n        const ytLayer = await YT.draw(item, makeDataLayer, map, renderAbort?.signal);\n        if (version !== renderVersion) { ytLayer.setMap(null); return; }\n        activeData = ytLayer;\n" +
    "      } else if (province === 'ab') {\n        const note = document.getElementById('layer-note');", 'render');
  new Function(app);

  // markup: show the province switch (BC | YT; Alberta stays hidden), module script, title
  const ctl = '<div class="province-control" role="group" aria-label="Province" hidden style="display:none">';
  assert(html.includes(ctl), 'province control markup');
  html = html.replace(ctl, '<div class="province-control" role="group" aria-label="Province">');
  const abBtn = html.match(/ *<button id="province-alberta"[^\n]*<\/button>\n/);
  assert(abBtn, 'Alberta button');
  html = html.replace(abBtn[0], abBtn[0] + '      <button id="province-yukon" type="button" aria-pressed="false" title="Yukon">YT</button>\n');
  const abScript = html.match(/<script src="alberta-species\.js\?v=[^"]+"><\/script>/);
  assert(abScript, 'Alberta catalogue script');
  html = html.replace(abScript[0], abScript[0] + '\n  <script src="yukon-species.js?v=' + ver + '"></script>');
  html = html.replace(/app\.js\?v=([^"]+)"/, (m, v) => 'app.js?v=' + v + '-yt"');
  css += '\n/* Yukon species legend and popups (install-yukon-species.cjs). */\n' + [
    'body #yt-species-legend:not([hidden]){position:fixed!important;left:auto!important;right:max(12px,env(safe-area-inset-right,0px))!important;bottom:calc(24px + env(safe-area-inset-bottom,0px))!important;box-sizing:border-box;max-width:min(365px,calc(100vw - 24px));max-height:min(22dvh,150px);overflow:auto}',
    '@media(max-width:768px){body #yt-species-legend:not([hidden]){bottom:calc(env(safe-area-inset-bottom,0px) + 136px)!important;right:9px!important;max-width:calc(100vw - 18px);max-height:min(24dvh,150px);font-size:10.5px}#yt-species-legend .hs-modern-legend-note{display:none}}',
    '.yt-species-legend b{font-weight:650;opacity:.75}',
    '#yt-species-legend{pointer-events:auto}',
    '.yt-lick-switch{display:inline-flex;align-items:center;gap:4px;margin:0;white-space:nowrap;cursor:pointer}',
    '.yt-lick-switch input{margin:0 2px 0 0;accent-color:#e3c84a;width:14px;height:14px}',
    '.yt-lick-warn{margin-top:4px;font-size:10.5px;line-height:1.35;color:#f0d77a}',
    'body.province-yukon .layer-note:not([hidden]){display:block!important}',
    // Yukon hides the Modern/Historical buttons, so Settings sits at the left edge: open its panel rightward.
    'body.province-yukon .hs-settings-panel{left:0;right:auto}',
    '.yt-species-pop{font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1d2620;max-width:240px}',
    '.yt-species-pop small{color:#4c5a51}',
    '.yt-province-toggle{border:1px solid rgba(255,255,255,.18);border-radius:9px;background:transparent;min-height:34px;padding:0 9px;cursor:pointer;font-family:inherit}',
    '.yt-province-toggle:focus-visible{outline:2px solid #fff;outline-offset:2px}',
  ].join('\n') + '\n';
  fs.writeFileSync(appFile, app); fs.writeFileSync(htmlFile, html); fs.writeFileSync(cssFile, css);
  console.log('Installed Yukon on the Species Map: ' + files.length + ' key-area layers and caribou herd ranges (BC unchanged).');
})();
