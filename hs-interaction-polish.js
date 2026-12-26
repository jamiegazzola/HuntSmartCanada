/* HuntSmart interaction polish.
 * Skeleton loading, forgiving search, remembered research views, sliding
 * selection indicators, smooth disclosures, sticky research controls and
 * map-to-panel transitions for the LEH and GOS maps.
 * Presentation only: no hunting data, geometry or legal text is changed.
 */
(function (root) {
  'use strict';

  /* ── Pure helpers (also exported for Node tests) ─────────────────────── */
  const norm = v => String(v == null ? '' : v)
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[^a-z0-9#\- ]+/g, ' ').replace(/\s+/g, ' ').trim();

  // BC WMU ids are "<region 1-8>-<unit>". Accept 317, 3-17, 3 17, 3.17, 3/17, WMU 317, MU 3-017.
  function parseUnit(query) {
    const q = norm(query).replace(/^(?:wmu|m ?u|unit)\s*/, '');
    // Leading zeros only after a separator ("3-017"), so "4054" stays a hunt code.
    const m = q.match(/^([1-8])(?:\s*[-./ ]\s*0*(\d{1,2})|(\d{1,2}))$/);
    if (!m) return '';
    const n = Number(m[2] || m[3]);
    return n ? m[1] + '-' + n : '';
  }
  // "Region 3", "R3", "7a", "region 7 b"
  function parseRegion(query) {
    const q = norm(query);
    const m = q.match(/^(?:region|reg|r)\s*([1-8])\s*([ab])?$/) || q.match(/^([1-8])\s*([ab])$/);
    if (!m) return '';
    if (m[1] === '7') return m[2] ? '7' + m[2].toUpperCase() : '';
    return m[2] ? '' : m[1];
  }
  // LEH hunt codes are four digits ("4054"). "#4054", "hunt 4054", "code 54" (zero-padded).
  function parseHuntCode(query) {
    const q = norm(query);
    let m = q.match(/^(?:#|hunt\s*#?|code\s*#?|leh\s*#?)\s*(\d{1,4})$/);
    if (m) return m[1].padStart(4, '0');
    m = q.match(/^(\d{4})$/);
    return m ? m[1] : '';
  }

  // Optimal string alignment distance with an early exit above `max`.
  function editDistance(a, b, max) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const prev2 = new Array(b.length + 1), prev = new Array(b.length + 1), cur = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      cur[0] = i; let best = cur[0];
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
        cur[j] = v; if (v < best) best = v;
      }
      if (best > max) return max + 1;
      for (let j = 0; j <= b.length; j++) { prev2[j] = prev[j]; prev[j] = cur[j]; }
    }
    return prev[b.length];
  }
  const typoBudget = q => q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0;

  // 0 exact, 1 prefix, 2 word prefix, 3 contains, 5 typo, 99 none.
  function matchText(label, query) {
    const a = norm(label), q = norm(query);
    if (!q || !a) return 99;
    if (a === q) return 0;
    if (a.startsWith(q)) return 1;
    const words = a.split(/[ \-]/);
    if (words.some(w => w.startsWith(q))) return 2;
    if (q.length >= 3 && a.includes(q)) return 3;
    const max = typoBudget(q);
    if (!max || !/[a-z]{3}/.test(q)) return 99;
    const cands = [a, a.slice(0, q.length), ...words, ...words.map(w => w.slice(0, q.length))];
    for (let i = 0; i < words.length - 1; i++) cands.push(words[i] + ' ' + words[i + 1]);
    return cands.some(c => c.length >= 3 && editDistance(c, q, max) <= max) ? 5 : 99;
  }

  // Everyday hunter names → words found in official species labels.
  const SPECIES_ALIASES = {
    whitetail: ['white-tailed'], 'white tail': ['white-tailed'], whitetails: ['white-tailed'], wtd: ['white-tailed'],
    blacktail: ['mule deer'], 'black tail': ['mule deer'], blacktails: ['mule deer'], muley: ['mule deer'], mulie: ['mule deer'], mulies: ['mule deer'], muleys: ['mule deer'],
    deer: ['deer'], elk: ['elk'], wapiti: ['elk'], sheep: ['sheep'], ram: ['sheep'], rams: ['sheep'],
    bighorn: ['bighorn'], stone: ['thinhorn'], 'stone sheep': ['thinhorn'], stones: ['thinhorn'], dall: ['thinhorn'], 'dall sheep': ['thinhorn'], thinhorn: ['thinhorn'],
    goat: ['mountain goat'], goats: ['mountain goat'], 'mtn goat': ['mountain goat'], bear: ['bear'], bears: ['bear'], bou: ['caribou'],
    buffalo: ['bison'], lion: ['cougar'], 'mountain lion': ['cougar'], puma: ['cougar'], geese: ['geese'], goose: ['geese'], duck: ['duck'], grouse: ['grouse']
  };
  function speciesMatches(labels, query) {
    const q = norm(query);
    if (q.length < 2 || /^\d/.test(q)) return [];
    const alias = SPECIES_ALIASES[q];
    const out = [];
    for (const label of labels) {
      const a = norm(label);
      let score = 99;
      if (alias && alias.some(w => a.includes(w))) score = a === q ? 0 : 1;
      score = Math.min(score, matchText(label, q));
      if (score < 99) out.push({ label, score });
    }
    return out.sort((x, y) => x.score - y.score || x.label.length - y.label.length || x.label.localeCompare(y.label));
  }

  const api = { norm, parseUnit, parseRegion, parseHuntCode, editDistance, matchText, speciesMatches };
  root.HSInteractionPolish = api;
  if (typeof document === 'undefined') return;
  if (root.__HS_INTERACTION_POLISH__) return;
  root.__HS_INTERACTION_POLISH__ = true;

  /* ── Runtime utilities ───────────────────────────────────────────────── */
  const doc = document;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = () => matchMedia('(max-width: 820px)').matches;
  const DUR = 200, EASE = 'cubic-bezier(.2,.8,.2,1)';
  const animate = (el, frames, opts) => (!reduced() && el && el.animate) ? el.animate(frames, Object.assign({ duration: DUR, easing: EASE }, opts)) : null;
  const visible = el => !!(el && el.isConnected && el.offsetWidth > 0 && el.offsetHeight > 0);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const has = name => typeof root[name] === 'function';
  // Write only on change: every write would otherwise re-trigger the MutationObserver.
  const setVar = (el, name, value) => { if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value); };
  const cls = (el, name, on) => { if (el.classList.contains(name) !== !!on) el.classList.toggle(name, !!on); };
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('hsPolish:' + k)); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem('hsPolish:' + k, JSON.stringify(v)); } catch (_) {} }
  };
  let lastPointer = { x: 0, y: 0, t: 0, target: null };
  doc.addEventListener('pointerdown', e => { lastPointer = { x: e.clientX, y: e.clientY, t: performance.now(), target: e.target }; }, true);
  const recentPointer = (ms = 1600) => performance.now() - lastPointer.t < ms ? lastPointer : null;

  /* ── 1. Skeleton loading ─────────────────────────────────────────────── */
  const LOADING_TEXT = /^(Loading|Searching)\b[^]{0,70}(…|\.\.\.)$/;
  function skeletonKind(text) {
    if (/search/i.test(text)) return 'list';
    if (/history|harvest|records|estimates|period|research|years/i.test(text)) return 'chart';
    return 'text';
  }
  function markSkeleton(el) {
    if (!el || el.nodeType !== 1 || el.closest('button,select,option,label,[data-hs-no-skeleton]')) return;
    const text = el.childNodes.length === 1 && el.firstChild.nodeType === 3 ? el.firstChild.nodeValue.trim() : '';
    const loading = !!text && LOADING_TEXT.test(text);
    if (loading) {
      el.classList.add('hs-skel');
      el.dataset.hsSkel = skeletonKind(text);
      if (!el.hasAttribute('role')) el.setAttribute('role', 'status');
    } else if (el.classList.contains('hs-skel')) {
      el.classList.remove('hs-skel'); delete el.dataset.hsSkel;
      if (el.getAttribute('role') === 'status' && !el.hasAttribute('aria-live')) el.removeAttribute('role');
      animate(el, [{ opacity: .35 }, { opacity: 1 }], { duration: 180 });
    }
  }

  /* ── 2. Forgiving search ─────────────────────────────────────────────── */
  const REGION_NAMES = { '1': 'Vancouver Island', '2': 'Lower Mainland', '3': 'Thompson', '4': 'Kootenay', '5': 'Cariboo', '6': 'Skeena', '7A': 'Omineca', '7B': 'Peace', '8': 'Okanagan' };
  const cleanMU = mu => String(mu || '').replace(/\*+$/, '').replace(/^(\d)-0*(\d+)/, '$1-$2');
  const optionValues = id => [...(doc.getElementById(id)?.options || [])].map(o => o.value).filter(Boolean);
  function setSelect(id, value) {
    const sel = doc.getElementById(id);
    if (!sel || ![...sel.options].some(o => o.value === value)) return false;
    sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  function regionItems(query) {
    const key = parseRegion(query);
    const out = [];
    for (const [k, name] of Object.entries(REGION_NAMES)) {
      const s = key ? (key === k ? 0 : 99) : Math.min(matchText(name, query), matchText('region ' + k + ' ' + name, query));
      if (s < 99 && !/^\d+$/.test(norm(query))) out.push({ key: k, name, score: s });
    }
    return out.sort((a, b) => a.score - b.score).slice(0, 2);
  }
  function cityTypos(cities, query) {
    const q = norm(query);
    if (q.length < 4 || /\d/.test(q)) return [];
    return (cities || []).filter(c => {
      const s = matchText(c.label, q);
      return s === 5;
    }).slice(0, 2);
  }
  function hasDrawsFor(mu) {
    try { return typeof DATA !== 'undefined' && DATA.some(r => cleanMU(r.MU) === mu); } catch (_) { return false; }
  }

  // LEH smart results: hunt codes, species, regions, typo cities.
  function lehSmartItems(query) {
    const items = [];
    const province = typeof fullMapProvince !== 'undefined' ? fullMapProvince : 'BC';
    const code = province === 'BC' ? parseHuntCode(query) : '';
    if (code && typeof DATA !== 'undefined') {
      DATA.filter(r => String(r.Code) === code).slice(0, 2).forEach(r => items.push({
        type: 'hunt', badge: 'Hunt', label: 'Hunt #' + code + ' · ' + r.Species,
        sub: 'WMU ' + cleanMU(r.MU) + (r.Class ? ' · ' + r.Class : '') + (r.Season ? ' · ' + r.Season : ''),
        _score: 1, action: () => lehOpenHunt(r)
      }));
    }
    for (const m of speciesMatches(optionValues('fullMapSpeciesSelect'), query).slice(0, 2)) {
      items.push({ type: 'species', badge: 'Species', label: m.label, sub: m.score >= 5 ? 'Did you mean ' + m.label + '?' : 'Highlight WMUs with ' + m.label + ' draws', _score: 2 + m.score, action: () => setSelect('fullMapSpeciesSelect', m.label) });
    }
    if (province === 'BC') {
      for (const r of regionItems(query)) items.push({ type: 'region', badge: 'Region', label: 'Region ' + r.key + ' · ' + r.name, sub: 'LEH draws across the region', _score: 4 + r.score, action: () => lehOpenRegion(r.key) });
    }
    const cities = typeof FULLMAP_LOCAL_CITIES !== 'undefined' ? FULLMAP_LOCAL_CITIES.filter(c => !c.prov || c.prov === province) : [];
    for (const c of cityTypos(cities, query)) items.push({ type: 'city', badge: 'City', label: c.label, sub: 'Did you mean ' + c.label + '?', coords: c.coords, _score: 9, action: () => has('_searchFlyToCoords') && _searchFlyToCoords(c.coords, 9.5) });
    return items.sort((a, b) => a._score - b._score);
  }
  function lehOpenRegion(key) {
    try {
      if (has('_fullMapClearLEHZoneFilter')) _fullMapClearLEHZoneFilter(false);
      fullMapResearchRegion = key; fullMapSelRegions.clear(); fullMapSelectedWMU = '';
      fullMapRefreshStyles(); fullMapUpdateChips(); fullMapShowResults(); fullMapUpdateLEHSpeciesDropdown();
      root.HSMapResearch?.fitLEHRegion?.(key);
      if (has('fullMapMobileRefresh')) fullMapMobileRefresh();
    } catch (e) { console.warn('[HuntSmart polish] region search', e); }
  }
  function lehOpenHunt(row) {
    const mu = cleanMU(row.MU);
    try { fullMapSelectWMU(mu, true); } catch (_) {}
    setSelect('fullMapSpeciesSelect', row.Species);
    focusHuntRow(row.Code, 0);
  }
  function focusHuntRow(code, attempt) {
    const grid = doc.getElementById('fullMapResultsGrid');
    const hit = grid && [...grid.querySelectorAll('.fullmap-result-card,[class*="card"],tr,li,div')].find(el => el.children.length && el.textContent.includes('#' + code) && !el.querySelector('[class*="card"]'));
    if (!hit) { if (attempt < 8) setTimeout(() => focusHuntRow(code, attempt + 1), 120); return; }
    hit.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
    hit.classList.add('hs-flash'); setTimeout(() => hit.classList.remove('hs-flash'), 1600);
  }

  // GOS smart results: WMUs with unit normalisation, species, regions, typo cities.
  function gosSmartItems(query) {
    const items = [];
    const unit = parseUnit(query);
    if (unit) {
      const geo = has('osGetWMUGeoJSON') ? osGetWMUGeoJSON() : (typeof BC_WMU_GEOJSON !== 'undefined' ? BC_WMU_GEOJSON : null);
      const feats = (geo && geo.features || []).filter(f => {
        const id = has('osNormalizeWMU') ? osNormalizeWMU(f.properties && (f.properties.wmu_id || f.properties.MU)) : cleanMU(f.properties && f.properties.wmu_id);
        return id === unit || (!/\d{2}$/.test(unit.split('-')[1] || '') && id.startsWith(unit));
      });
      feats.slice(0, 3).forEach(f => {
        const id = has('osNormalizeWMU') ? osNormalizeWMU(f.properties.wmu_id || f.properties.MU) : f.properties.wmu_id;
        const reg = has('osWMURegion') ? osWMURegion(id) : id.split('-')[0];
        items.push({ type: 'WMU', label: 'WMU ' + id, sub: (typeof OS_REGION_LABELS !== 'undefined' && OS_REGION_LABELS[reg]) || 'BC WMU', score: id === unit ? 0 : 5, feature: f, id, action: () => osSearchSelectWMU(id, f) });
      });
    }
    for (const m of speciesMatches(optionValues('osSpeciesSel'), query).slice(0, 2)) {
      items.push({ type: 'Species', label: m.label, sub: m.score >= 5 ? 'Did you mean ' + m.label + '?' : 'Highlight WMUs with ' + m.label + ' seasons', score: 2 + m.score, action: () => setSelect('osSpeciesSel', m.label) });
    }
    for (const r of regionItems(query)) {
      const label = (typeof OS_REGION_LABELS !== 'undefined' && OS_REGION_LABELS[r.key]) || 'Region ' + r.key + ' – ' + r.name;
      items.push({ type: 'Region', label, sub: 'BC hunting region', score: 4 + r.score, action: () => has('osSearchSelectRegion') && osSearchSelectRegion(r.key) });
    }
    const cities = typeof OS_LOCAL_CITIES !== 'undefined' ? OS_LOCAL_CITIES : [];
    for (const c of cityTypos(cities, query)) items.push({ type: 'City', label: c.label, sub: 'Did you mean ' + c.label + '?', coords: c.coords, score: 9, action: () => has('osFlyToCoords') && osFlyToCoords(c.coords) });
    return items.sort((a, b) => a.score - b.score);
  }
  function mergeItems(first, rest, limit) {
    const seen = new Set(), out = [];
    for (const it of [...first, ...rest]) {
      const flat = norm(it.label).replace(/[^a-z0-9]/g, '');
      // "Region 7A – Omineca" and "Region 7A" are the same place.
      const k = (flat.match(/^(region[1-8][ab]?|wmu[1-8]\d{2,3}[a-z]?)/) || [flat])[0];
      if (seen.has(k)) continue;
      seen.add(k); out.push(it);
      if (out.length >= limit) break;
    }
    return out;
  }
  const canonicalQuery = q => {
    const province = typeof fullMapProvince !== 'undefined' ? fullMapProvince : 'BC';
    const unit = province === 'BC' ? parseUnit(q) : '';
    return unit || q;
  };

  function installSearch() {
    // Desktop LEH map search.
    if (has('_searchRun') && has('_searchRenderResults') && !root._searchRun.__hsPolish) {
      const run = root._searchRun, render = root._searchRenderResults;
      let smart = [];
      root._searchRenderResults = function (items) { return render.call(this, mergeItems(smart, items || [], 6)); };
      root._searchRun = function (query) { smart = lehSmartItems(query); return run.call(this, canonicalQuery(query)); };
      root._searchRun.__hsPolish = true;
    }
    // Desktop GOS map search.
    if (has('osBuildSearchItems') && has('osRenderSearchItems') && !root.osBuildSearchItems.__hsPolish) {
      const build = root.osBuildSearchItems;
      root.osBuildSearchItems = function (query) {
        const unit = parseUnit(query);
        return mergeItems(gosSmartItems(query), build.call(this, unit || query), 6);
      };
      root.osBuildSearchItems.__hsPolish = true;
      root.osRenderSearchItems = function (items, emptyText) {
        const box = doc.getElementById('osSearchResults');
        if (!box) return;
        _osSearchItems = Array.isArray(items) ? items.slice(0, 6) : [];
        box.innerHTML = _osSearchItems.length ? _osSearchItems.map((it, i) =>
          `<button type="button" class="os-search-result" onmousedown="event.preventDefault();osSelectSearchResult(${i})"><b>${esc(it.label)}</b><span>${esc(it.sub || '')}</span><em>${esc(it.type)}</em></button>`
        ).join('') : `<div class="os-search-empty">${esc(emptyText || 'No results found')}</div>`;
        box.classList.add('visible');
      };
    }
    // Mobile LEH search sheet.
    if (has('hsHandleSearch') && !root.hsHandleSearch.__hsPolish) {
      const handle = root.hsHandleSearch;
      root.hsHandleSearch = function (val) {
        const q = String(val || '').trim();
        const out = handle.call(this, canonicalQuery(q));
        if (!q) return out;
        const smart = lehSmartItems(q).map(it => ({ label: it.label, sub: it.sub, badge: it.type, action: it.action }));
        root._hsSearchRows = mergeItems(smart, root._hsSearchRows || [], 8);
        renderLehMobileRows(root._hsSearchRows);
        return out;
      };
      root.hsHandleSearch.__hsPolish = true;
      // Late Mapbox place results re-render through this; keep species/hunt badges correct.
      if (has('_hsRenderSearchResults')) root._hsRenderSearchResults = renderLehMobileRows;
    }
    // Mobile LEH search sheet used by the current phone toolbar (WMU ids only before).
    if (typeof root.hsSearch === 'function' && !root.hsSearch.__hsPolish) {
      const search = root.hsSearch;
      root.hsSearch = function (val) {
        const q = String(val || '').trim();
        const out = search.call(this, canonicalQuery(q));
        if (!q) return out;
        const smart = lehWMUItems(q).concat(lehSmartItems(q).map(it => ({ label: it.label, sub: it.sub, badge: it.type.toLowerCase(), fly: it.action })));
        root._hsRows = mergeItems(smart, root._hsRows || [], 8);
        renderHsRows();
        return out;
      };
      root.hsSearch.__hsPolish = true;
    }
    // Mobile GOS search sheet (previously regions only).
    if (typeof root.gosSearch === 'function' && !root.gosSearch.__hsPolish) {
      const search = root.gosSearch;
      root.gosSearch = function (val) {
        const q = String(val || '').trim();
        const out = search.call(this, q);
        if (!q) return out;
        const smart = gosSmartItems(q).map(it => ({ label: it.label, sub: it.sub, badge: it.type.toLowerCase(), fly: () => { it.action(); if (has('gosCloseModal')) gosCloseModal(); } }));
        root._gR = mergeItems(smart, root._gR || [], 8);
        renderGosMobileRows(root._gR);
        return out;
      };
      root.gosSearch.__hsPolish = true;
    }
  }
  const BADGE = { 'hs-badge-wmu': 'WMU', 'hs-badge-city': 'City', wmu: 'WMU', city: 'City', species: 'Species', hunt: 'Hunt', region: 'Region', 'hs-badge-reg': 'Region', coordinates: 'GPS' };
  // Same markup as the original mobile renderers, with a badge name for every result type.
  function renderLehMobileRows(rows) {
    const box = doc.getElementById('hsSearchResults');
    if (!box) return;
    box.innerHTML = (rows || []).map((r, i) => `<div class="hs-search-result" onclick="hsPickSearch(${i})"><div><div class="hs-search-result-name">${esc(r.label)}</div><div class="hs-search-result-sub">${esc(r.sub || '')}</div></div><span class="hs-search-badge ${r.badge === 'city' ? 'city' : 'wmu'}">${esc(BADGE[r.badge] || 'City')}</span></div>`).join('');
  }
  // The phone LEH sheet's own rows carry a malformed inline onclick, so its
  // handler never compiles; pick by position for any row without a handler.
  addEventListener('click', e => {
    const row = e.target.closest && e.target.closest('#hsSearchResults .hs-sres');
    if (!row || row.onclick || typeof root.hsPickSearch !== 'function') return;
    root.hsPickSearch([...row.parentElement.children].indexOf(row));
  }, true);
  // BC WMUs for the phone LEH sheet. Its own lookup reads window.bcWmuGeoJSON,
  // which is a script-level binding and never set on window.
  function lehWMUItems(query) {
    if ((typeof fullMapProvince !== 'undefined' ? fullMapProvince : 'BC') !== 'BC') return [];
    const unit = parseUnit(query);
    if (!unit) return [];
    const geo = (typeof bcWmuGeoJSON !== 'undefined' && bcWmuGeoJSON) || (typeof BC_WMU_GEOJSON !== 'undefined' && BC_WMU_GEOJSON);
    return (geo && geo.features || []).filter(f => (f.properties.wmu_id || '') === unit).slice(0, 1).map(f => ({
      label: 'WMU ' + unit, sub: 'BC Wildlife Management Unit', badge: 'hs-badge-wmu',
      fly: () => { if (has('fullMapSelectWMU')) fullMapSelectWMU(unit, true); else if (has('_searchFlyToWMU_BC')) _searchFlyToWMU_BC(unit, f); }
    }));
  }
  function renderHsRows() {
    const box = doc.getElementById('hsSearchResults');
    if (!box) return;
    box.innerHTML = (root._hsRows || []).map((r, i) => `<div class="hs-sres" data-hs-pick="${i}"><div><div class="hs-sres-name">${esc(r.label)}</div><div class="hs-sres-sub">${esc(r.sub || '')}</div></div><span class="hs-badge ${/^hs-badge-/.test(r.badge) ? r.badge : 'hs-badge-reg'}">${esc(BADGE[r.badge] || 'Place')}</span></div>`).join('');
  }
  // Late place results are drawn by the sheet's own renderer; redraw them here.
  function syncHsRows() {
    const box = doc.getElementById('hsSearchResults');
    if (box && root.hsSearch && root.hsSearch.__hsPolish && box.querySelector('.hs-sres:not([data-hs-pick])')) {
      root._hsRows = mergeItems([], root._hsRows || [], 8);
      renderHsRows();
    }
  }
  function renderGosMobileRows(rows) {
    const box = doc.getElementById('gosSearchResults');
    if (!box) return;
    box.innerHTML = (rows || []).map((r, i) => `<div class="hs-sres" onclick="gosPickSearch(${i})"><div><div class="hs-sres-name">${esc(r.label)}</div><div class="hs-sres-sub">${esc(r.sub || '')}</div></div><span class="hs-badge hs-badge-reg">${esc(BADGE[r.badge] || 'Region')}</span></div>`).join('');
  }

  /* ── 3. Smart defaults: remember research view choices ───────────────── */
  const PREF_GROUPS = '.hs-research-segments[aria-label]';
  const prefKey = group => 'seg:' + norm(group.getAttribute('aria-label'));
  const btnLabel = b => norm(b.textContent);
  doc.addEventListener('click', e => {
    if (!e.isTrusted) return;
    const b = e.target.closest && e.target.closest('button');
    const group = b && b.parentElement && b.parentElement.matches(PREF_GROUPS) ? b.parentElement : null;
    if (group) store.set(prefKey(group), btnLabel(b));
    if (b && b.matches('.fullmap-sort-btn')) store.set('lehSort', b.id);
  }, true);
  const replayed = new WeakSet();
  function applyPreferences() {
    for (const group of doc.querySelectorAll(PREF_GROUPS)) {
      if (replayed.has(group) || !visible(group)) continue;
      replayed.add(group);
      const want = store.get(prefKey(group));
      if (!want) continue;
      const btn = [...group.children].find(b => b.tagName === 'BUTTON' && btnLabel(b) === want);
      if (btn && !btn.disabled && btn.getAttribute('aria-pressed') !== 'true') btn.click();
    }
    const drawer = doc.getElementById('fullMapResultsDrawer');
    if (drawer && visible(drawer) && !replayed.has(drawer)) {
      replayed.add(drawer);
      const sortId = store.get('lehSort');
      const btn = sortId && doc.getElementById(sortId);
      if (btn && !btn.classList.contains('active')) btn.click();
    }
  }

  /* ── 4. Sliding selection indicators ─────────────────────────────────── */
  const SEGMENTS = [
    ['.hs-im-seg', 'button.active'],
    ['.os-basemap-buttons', 'button.active'],
    ['.fullmap-basemap-buttons', 'button.active'],
    ['.os-2d3d-toggle', 'button.active'],
    ['.province-toggle-group', 'button.active'],
    ['.saved-prov-toggle', 'button.active'],
    ['#hsLehContextModes', 'button[aria-pressed="true"]'],
    ['.hs-research-segments', 'button[aria-pressed="true"]'],
    ['.pv-tabs', 'button[aria-selected="true"]', 'underline']
  ];
  const segState = new WeakMap(), segTries = new WeakMap();
  // Carries a mode switch across the LEH and GOS pages, which are separate
  // page loads, so the new page's indicator can glide from the old choice.
  const FROM_KEY = 'hsPolish:segFrom';
  let pendingFrom = null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(FROM_KEY) || 'null');
    sessionStorage.removeItem(FROM_KEY);
    if (saved && Date.now() - saved.at < 6000) pendingFrom = { label: saved.label, text: saved.text, t: performance.now() };
  } catch (_) {}
  // Recorded on pointerdown as well as click: another capture listener in the
  // app stops the mode toggle's click before it reaches the document.
  const recordFrom = e => {
    if (e.type === 'click' && e.detail) return; // pointer clicks already recorded
    const b = e.target.closest && e.target.closest('.hs-im-seg button');
    if (!b) return;
    const group = b.parentElement, active = group.querySelector('button.active');
    if (!active || active === b) return;
    pendingFrom = { label: group.getAttribute('aria-label'), text: btnLabel(active), t: performance.now() };
    try { sessionStorage.setItem(FROM_KEY, JSON.stringify({ label: pendingFrom.label, text: pendingFrom.text, at: Date.now() })); } catch (_) {}
  };
  addEventListener('pointerdown', recordFrom, true);
  addEventListener('click', recordFrom, true);
  const transparent = c => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
  const segRO = typeof ResizeObserver === 'function' ? new ResizeObserver(entries => entries.forEach(en => {
    // Size changes keep the thumb on the button it currently marks, so a
    // glide that is under way is not cut short.
    const cur = en.target.querySelector(':scope > .hs-seg-active');
    if (cur && visible(en.target)) setThumb(en.target, cur, true);
  })) : null;
  function initSegment(group, activeSel, mode) {
    const buttons = [...group.children].filter(b => b.tagName === 'BUTTON');
    const active = group.querySelector(':scope > ' + activeSel);
    if (buttons.length < 2 || !active || !visible(active)) return;
    let kind = mode || 'pill';
    if (kind === 'underline') {
      const cs = getComputedStyle(active);
      const line = parseFloat(cs.borderBottomWidth) > 0 && !transparent(cs.borderBottomColor) ? cs.borderBottomColor : getComputedStyle(active).color;
      setVar(group, '--hs-thumb-bg', line);
    } else if (kind === 'pill') {
      const inactive = buttons.filter(b => b !== active);
      if (!inactive.every(b => transparent(getComputedStyle(b).backgroundColor))) {
        // A button that was just deactivated may still be fading its own
        // background out; measure again shortly before settling on 'fade'.
        const tries = (segTries.get(group) || 0) + 1;
        segTries.set(group, tries);
        if (tries < 8) { setTimeout(schedule, 80); return; }
        kind = 'fade';
      }
      else {
        const cs = getComputedStyle(active);
        if (transparent(cs.backgroundColor)) kind = 'fade';
        setVar(group, '--hs-thumb-bg', cs.backgroundColor);
        setVar(group, '--hs-thumb-shadow', cs.boxShadow === 'none' ? '0 0 0 0 transparent' : cs.boxShadow);
        setVar(group, '--hs-thumb-radius', cs.borderRadius);
      }
    }
    if (getComputedStyle(group).position === 'static') group.style.position = 'relative';
    segState.set(group, { activeSel, kind });
    cls(group, 'hs-seg', true); cls(group, 'hs-seg-' + kind, true);
    if (kind === 'fade') return;
    // Arrive from the button that was active on the previous page, if any.
    const from = pendingFrom && performance.now() - pendingFrom.t < 6000 && pendingFrom.label === group.getAttribute('aria-label')
      ? buttons.find(b => btnLabel(b) === pendingFrom.text) : null;
    if (from && from !== active) { pendingFrom = null; try { sessionStorage.removeItem(FROM_KEY); } catch (_) {} setThumb(group, from, true); requestAnimationFrame(() => requestAnimationFrame(() => placeSegment(group, true))); }
    else placeSegment(group, false);
    segRO && segRO.observe(group);
  }
  function setThumb(group, btn, instant) {
    cls(group, 'hs-seg-instant', !!instant || reduced());
    const kind = segState.get(group)?.kind;
    setVar(group, '--hs-x', btn.offsetLeft + 'px');
    setVar(group, '--hs-w', btn.offsetWidth + 'px');
    setVar(group, '--hs-y', (kind === 'underline' ? btn.offsetTop + btn.offsetHeight - 2 : btn.offsetTop) + 'px');
    setVar(group, '--hs-h', btn.offsetHeight + 'px');
    for (const b of group.children) if (b.classList) cls(b, 'hs-seg-active', b === btn);
    cls(group, 'hs-seg-ready', true);
  }
  function placeSegment(group, animateMove) {
    const st = segState.get(group);
    if (!st || st.kind === 'fade' || !visible(group)) return;
    const active = group.querySelector(':scope > ' + st.activeSel);
    if (!active) { cls(group, 'hs-seg-ready', false); return; }
    const moved = !active.classList.contains('hs-seg-active');
    setThumb(group, active, !(animateMove && moved));
  }
  function updateSegments() {
    for (const [sel, activeSel, mode] of SEGMENTS) {
      for (const group of doc.querySelectorAll(sel)) {
        if (!visible(group)) continue;
        if (!segState.has(group)) initSegment(group, activeSel, mode);
        else placeSegment(group, true);
      }
    }
  }

  /* ── 5. Smooth expandable panels ─────────────────────────────────────── */
  const running = new WeakMap();
  doc.addEventListener('click', e => {
    const summary = e.target.closest && e.target.closest('summary');
    if (!summary || e.defaultPrevented || reduced()) return;
    const details = summary.parentElement;
    if (!details || details.tagName !== 'DETAILS' || details.querySelector(':scope > summary') !== summary) return;
    if (details.closest('[data-hs-no-anim]')) return;
    const control = e.target.closest('a,button,select,input,label');
    if (control && summary.contains(control)) return; // controls inside a summary keep their own behaviour
    if (!visible(details)) return;
    e.preventDefault();
    const prev = running.get(details);
    const startH = details.getBoundingClientRect().height;
    if (prev) prev.cancel();
    const opening = prev ? prev.__closing : !details.open;
    const summaryH = summary.getBoundingClientRect().height + (parseFloat(getComputedStyle(details).paddingTop) || 0) + (parseFloat(getComputedStyle(details).paddingBottom) || 0) + (parseFloat(getComputedStyle(details).borderTopWidth) || 0) + (parseFloat(getComputedStyle(details).borderBottomWidth) || 0);
    details.style.overflow = 'hidden';
    let endH;
    if (opening) {
      details.open = true;
      endH = details.getBoundingClientRect().height;
      for (const child of details.children) if (child !== summary) animate(child, [{ opacity: 0, translate: '0 -4px' }, { opacity: 1, translate: '0 0' }], { duration: 200, delay: 40 });
    } else endH = summaryH;
    const dur = Math.max(150, Math.min(250, Math.abs(endH - startH) * 0.6));
    const anim = details.animate([{ height: startH + 'px' }, { height: endH + 'px' }], { duration: dur, easing: EASE });
    anim.__closing = !opening;
    running.set(details, anim);
    const done = () => {
      if (running.get(details) !== anim) return;
      running.delete(details);
      if (!opening) details.open = false;
      details.style.overflow = '';
    };
    anim.onfinish = done;
    anim.oncancel = () => { if (running.get(details) === anim) { running.delete(details); details.style.overflow = ''; } };
  });

  /* ── 6. Sticky research controls ─────────────────────────────────────── */
  const stuckWatch = new WeakSet();
  function updateSticky() {
    for (const [scrollerSel, barSel] of [['#bcOpenSeasonsPage .os-panel', '.pv-tabs'], ['#fullMapResultsDrawer', '.fullmap-results-header'], ['.fm-mobile-sheet', '.fm-mobile-sheet-head']]) {
      const scroller = doc.querySelector(scrollerSel);
      if (!scroller || stuckWatch.has(scroller)) continue;
      stuckWatch.add(scroller);
      let raf = 0;
      const sync = () => {
        raf = 0;
        const bar = scroller.querySelector(barSel);
        if (!bar) return;
        cls(bar, 'hs-sticky', true);
        const bg = getComputedStyle(scroller).backgroundColor;
        if (!transparent(bg)) setVar(bar, '--hs-sticky-bg', bg);
        const top = scroller.getBoundingClientRect().top;
        cls(bar, 'hs-is-stuck', scroller.scrollTop > 2 && Math.abs(bar.getBoundingClientRect().top - top) < 2);
      };
      scroller.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(sync); }, { passive: true });
      sync();
    }
  }

  /* ── 7. Origin-aware map → panel transitions ─────────────────────────── */
  const panels = [
    { sel: '#fullMapResultsDrawer', isOpen: el => getComputedStyle(el).display !== 'none', title: '#fullMapResultsTitle', map: '.fullmap-container', body: '#fullMapResultsGrid' },
    { sel: '#bcOpenSeasonsPage .os-panel', isOpen: el => el.classList.contains('open'), title: '.pv-heading strong, #osPanelTitle', map: '.os-map-wrap', body: '.pv-content, #osResultsPanel' }
  ];
  const panelState = new WeakMap();
  function ripple(mapWrap, pt) {
    if (!mapWrap || !pt || reduced()) return;
    const r = mapWrap.getBoundingClientRect();
    if (pt.x < r.left || pt.x > r.right || pt.y < r.top || pt.y > r.bottom) return;
    const dot = doc.createElement('span');
    dot.className = 'hs-map-ripple';
    dot.style.left = (pt.x - r.left) + 'px'; dot.style.top = (pt.y - r.top) + 'px';
    mapWrap.appendChild(dot);
    setTimeout(() => dot.remove(), 600);
  }
  function updatePanels() {
    for (const p of panels) {
      const el = doc.querySelector(p.sel);
      if (!el) continue;
      const title = (el.querySelector(p.title)?.textContent || '').trim();
      const prev = panelState.get(el) || { open: false, title: '', sig: null };
      // Speed: isOpen/visible force a full style recalc. Skip them when nothing that decides
      // visibility changed (own class/style/hidden, page visibility, viewport width).
      const page = el.closest('#mapPage, #bcOpenSeasonsPage');
      const sig = el.className + '|' + el.getAttribute('style') + '|' + el.hidden + '|' + (page ? page.getAttribute('style') : '') + '|' + innerWidth;
      const open = sig === prev.sig ? prev.open : (p.isOpen(el) && visible(el));
      panelState.set(el, { open, title, sig });
      if (!open) continue;
      const pt = recentPointer();
      const fromMap = pt && pt.target && pt.target.closest && pt.target.closest('canvas, .mapboxgl-canvas-container');
      const mapWrap = el.closest('#mapPage, #bcOpenSeasonsPage')?.querySelector(p.map);
      if (!prev.open) {
        const r = el.getBoundingClientRect();
        const ox = pt ? Math.max(0, Math.min(r.width, pt.x - r.left)) : 0;
        const oy = pt ? Math.max(0, Math.min(r.height, pt.y - r.top)) : r.height / 2;
        el.style.transformOrigin = ox + 'px ' + oy + 'px';
        const sheet = narrow() && r.top > innerHeight * 0.3;
        // Panels that already slide in with their own transform transition only
        // get the fade and the scale from the click origin, not a second slide.
        const cs = getComputedStyle(el);
        const slides = /\b(all|transform)\b/.test(cs.transitionProperty) && cs.transitionDuration.split(',').some(d => parseFloat(d) > 0);
        const shift = slides ? '0 0' : sheet ? '0 22px' : (pt && pt.x < r.left ? '-14px 0' : '14px 0');
        animate(el, [
          { opacity: slides ? .35 : 0, translate: shift, scale: '.985' },
          { opacity: 1, translate: '0 0', scale: '1' }
        ], { duration: 220 });
        if (fromMap) ripple(mapWrap, pt);
      } else if (title && prev.title && title !== prev.title) {
        const t = el.querySelector(p.title), body = el.querySelector(p.body);
        animate(t, [{ opacity: .4, translate: '6px 0' }, { opacity: 1, translate: '0 0' }], { duration: 180 });
        animate(body, [{ opacity: .55 }, { opacity: 1 }], { duration: 200 });
        if (fromMap) ripple(mapWrap, pt);
      }
    }
  }

  /* ── Scheduler ───────────────────────────────────────────────────────── */
  let scheduled = false;
  function tick() {
    scheduled = false;
    try { installSearch(); syncHsRows(); } catch (e) { console.warn('[HuntSmart polish] search', e); }
    try { updateSegments(); } catch (e) { console.warn('[HuntSmart polish] segments', e); }
    try { updatePanels(); } catch (e) { console.warn('[HuntSmart polish] panels', e); }
    try { updateSticky(); } catch (e) { console.warn('[HuntSmart polish] sticky', e); }
    try { applyPreferences(); } catch (e) { console.warn('[HuntSmart polish] preferences', e); }
  }
  const schedule = () => { if (!scheduled) { scheduled = true; requestAnimationFrame(tick); } };
  const IGNORE = '.mapboxgl-marker,.mapboxgl-popup,.mapboxgl-ctrl,.hs-map-ripple,[class*="hover-tip"],[class*="tooltip"]';
  new MutationObserver(records => {
    let relevant = false;
    for (const r of records) {
      const t = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!t || (t.closest && t.closest(IGNORE))) continue;
      if (r.type === 'childList' || r.type === 'characterData') {
        markSkeleton(t);
        for (const n of r.addedNodes) if (n.nodeType === 1) { markSkeleton(n); if (n.childElementCount && n.childElementCount < 40) n.querySelectorAll('p,div,section,span').forEach(markSkeleton); }
      }
      relevant = true;
    }
    if (relevant) {
      // Panel transitions start in the same frame as the app's DOM change; a
      // rAF can be held back for several frames while Mapbox eases the camera.
      try { updatePanels(); } catch (e) { console.warn('[HuntSmart polish] panels', e); }
      try { syncHsRows(); } catch (e) { console.warn('[HuntSmart polish] search', e); }
      schedule();
    }
  }).observe(doc.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-pressed', 'aria-selected', 'open', 'data-state'] });
  addEventListener('resize', schedule, { passive: true });
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', schedule); else schedule();
  addEventListener('load', schedule);
})(typeof window === 'undefined' ? globalThis : window);
