// Saskatchewan big game seasons on the Hunt Map (local preview). Same panel and map conventions as Yukon (yt-open-seasons.js).
// Data (loaded when Saskatchewan opens): window.HS_SK_GOS_URL (scripts/build-sk-gos.py, from the 2026–27 Saskatchewan Hunters Guide),
// zones window.HS_SK_GOS_GEO (Government of Saskatchewan Wildlife Management Zones + Fort à la Corne WMU) and
// window.HS_SK_GOS_CLOSURES (Road Corridor Game Preserves, same GIS service). Installed by scripts/install-sk-gos.cjs.
(function () {
  'use strict';
  if (!window.HS_SK_GOS_URL) return;
  let data = null, loading = null, zones = null, closures = null, closuresLoading = null, draws = null, drawsLoading = null;
  const SRC = 'hs-sk-gos-src', FILL = 'hs-sk-gos-fill', LINE = 'hs-sk-gos-line', SEL = 'hs-sk-gos-sel', LSRC = 'hs-sk-gos-label-src', LBL = 'hs-sk-gos-label';
  const CSRC = 'hs-sk-closed-src', CFILL = 'hs-sk-closed-fill', CLINE = 'hs-sk-closed-line', COPEN = 'hs-sk-park-open';
  const st = { active: false, open: true, edit: false, sp: '', cls: '', who: '', wmu: '', tab: 'seasons', bound: null, handlers: null, layers: { closed: true }, k: 1, pool: '' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const map = () => (typeof fullMapInstance !== 'undefined' ? fullMapInstance : null);
  const isSK = () => typeof fullMapProvince !== 'undefined' && fullMapProvince === 'SK';
  const PDF = 'https://publications.saskatchewan.ca/api/v1/products/121483/formats/140653/download';
  const BOOK = '2026–27 Saskatchewan Hunters Guide';
  const GIS = 'https://gis.saskatchewan.ca/arcgis/rest/services/WildlifeManagement/MapServer';
  const link = (href, text) => '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(text) + '</a>';
  const page = (n, text) => link(PDF + '#page=' + n, text || 'Guide p. ' + n + ' ↗');
  const SHORT = { SWMZ: 'Saskatoon', RWMZ: 'Regina/MJ', PWMZ: 'Prince Albert', FLC: 'Fort à la Corne' };
  const label = u => (data?.names?.[u]) || 'WMZ ' + u;          // "WMZ 37", "Saskatoon WMZ", "Fort à la Corne WMU"
  const chip = u => SHORT[u] || u;
  const ord = u => data.wmus.indexOf(u);
  const byOrd = (a, b) => ord(a) - ord(b);
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';

  function load() {
    if (data) return Promise.resolve(data);
    const get = u => fetch(u).then(r => { if (!r.ok) throw Error('Saskatchewan season data unavailable'); return r.json(); });
    if (!loading) loading = Promise.all([get(window.HS_SK_GOS_URL), get(window.HS_SK_GOS_GEO)])
      .then(([d, g]) => { data = d; zones = g; if (st.active) { render(); paint(); } return d; }).catch(e => { loading = null; throw e; });
    return loading;
  }
  function loadClosures() {
    if (closures || closuresLoading || !window.HS_SK_GOS_CLOSURES) return closuresLoading;
    closuresLoading = fetch(window.HS_SK_GOS_CLOSURES).then(r => r.json()).then(d => { closures = d; if (st.active) { paint(); render(); } }).catch(() => { closuresLoading = null; });
    return closuresLoading;
  }

  // ---- who may hunt (the guide's table headings) ----
  // "Canadian resident" in the guide means a Canadian resident who does not live in Saskatchewan.
  const WHO = { SK: 'Saskatchewan resident', CA: 'Canadian resident (other province)', NR: 'Non-resident (outside Canada)' };
  const whoSet = w => /Canadian and non-resident/i.test(w) ? ['CA', 'NR'] : /^All hunters/i.test(w) ? ['SK', 'CA', 'NR'] : /Canadian residents only/i.test(w) ? ['CA'] : ['SK'];
  const whoShort = w => /second licence/i.test(w) ? 'Sask residents · second bear licence' : /Canadian and non-resident/i.test(w) ? 'Canadian & non-residents · with an outfitter' :
    /^All hunters/i.test(w) ? 'All hunters' + (/guided/i.test(w) ? ' (non-residents with an outfitter)' : '') : /Canadian residents only/i.test(w) ? 'Canadian residents (not Sask)' : 'Sask residents only';
  const rowsFor = (sp, cls) => data.rows.filter(r => (!sp || r.species === sp) && (!cls || r.cls === cls) && (!st.who || whoSet(r.who).includes(st.who)));
  const classes = sp => [...new Set(data.rows.filter(r => r.species === sp).map(r => r.cls))];
  const drawRow = r => r.seasons.some(s => s.draw);
  function unitStatus(sp, cls) {
    const out = {};
    for (const r of rowsFor(sp, cls)) for (const u of r.units) { const s = drawRow(r) ? 'draw' : 'open'; if (out[u] !== 'open') out[u] = s; }
    return out;
  }

  // ---- dates (licence year Apr 1 2026 – Mar 31 2027; Dec 30 – Jan 14 runs into 2027) ----
  const MI = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, June: 5, July: 6, Aug: 7, Sept: 8, Oct: 9, Nov: 10, Dec: 11 };
  const T0 = Date.UTC(2026, 3, 1), SPAN = 365;
  const ends = d => { const [a, b = a] = d.split(' – '); return [a, b.includes(' ') ? b : a.split(' ')[0] + ' ' + b]; };
  const day = lbl => { const [m, d] = lbl.split(' '); const mi = MI[m]; return (Date.UTC(mi >= 3 ? 2026 : 2027, mi, +d) - T0) / 864e5; };
  const range = d => { const [a, b] = ends(d); return [day(a), day(b) + 1]; };
  const short = s => s.replace(/Sept/g, 'Sep').replace(/June/g, 'Jun').replace(/July/g, 'Jul');
  const fmt = d => { const [a, b] = ends(d); return short(a) + (a === b ? '' : '–' + (a.split(' ')[0] === b.split(' ')[0] ? b.split(' ')[1] : short(b))); };  // Sep 15–30, Oct 15–Nov 14
  const daysOf = d => { const [a, b] = range(d); return b - a; };

  // ---- styles: the Yukon panel's (scripts/install-sk-gos.cjs copies them in, renamed) ----
  function style() {
    if (document.getElementById('hsSkGosStyle')) return;
    const css = document.createElement('style');
    css.id = 'hsSkGosStyle';
    css.textContent = (window.HS_SK_GOS_CSS || '') +
      '#hsSkGosPanel .ag-dtable{width:100%;border-collapse:collapse;margin:6px 0 12px;font-size:12.5px}' +
      '#hsSkGosPanel .ag-dtable th{text-align:left;font-weight:600;color:#9fb3a5;padding:4px 6px;border-bottom:1px solid rgba(255,255,255,.12)}' +
      '#hsSkGosPanel .ag-dtable td{padding:4px 6px;border-bottom:1px solid rgba(255,255,255,.06)}' +
      '#hsSkGosPanel .ag-dtable tr.is-mine td{background:rgba(74,222,128,.12);color:#fff}' +
      '#hsSkGosPanel .ag-pool{flex:1}' +
      '#hsSkGosPanel .ag-swatch.parkopen{background:transparent;border:1.5px dashed #eef3ef}';
    document.head.appendChild(css);
  }
  function panel() {
    let p = document.getElementById('hsSkGosPanel');
    if (p) return p;
    const host = document.getElementById('mapPage') || document.body;
    p = document.createElement('aside');
    p.id = 'hsSkGosPanel';
    p.dataset.snap = 'half';
    p.setAttribute('aria-label', 'Saskatchewan seasons');
    p.innerHTML = '<button type="button" class="ag-grip" aria-label="Resize panel">Expand</button>' +
      '<header class="ag-header"><div class="ag-heading"><div><small id="hsSkGosKicker">Saskatchewan · Seasons</small><strong id="hsSkGosTitle">Saskatchewan</strong></div>' +
      '<button type="button" class="ag-back" data-ag-back hidden></button><button type="button" class="ag-icon" data-ag-close aria-label="Close panel">×</button></div>' +
      '<button type="button" class="ag-edit" data-ag-edit aria-expanded="false" hidden></button>' +
      '<div class="ag-filters" id="hsSkGosFilters"><div class="ag-pair"><label class="ag-field"><span>Species</span><select id="hsSkGosSp"></select></label>' +
      '<label class="ag-field"><span>Licence</span><select id="hsSkGosCls"></select></label></div>' +
      '<div class="ag-pair"><label class="ag-field"><span>Hunter</span><select id="hsSkGosWho"></select></label><label class="ag-field"><span>Zone</span><select id="hsSkGosWmu"></select></label></div></div></header>' +
      '<div class="ag-tabs" role="tablist">' + ['seasons', 'draws', 'timing'].map(t => '<button type="button" role="tab" data-ag-tab="' + t + '">' + cap(t) + '</button>').join('') + '</div>' +
      '<div class="ag-body" id="hsSkGosBody"></div>';
    host.appendChild(p);
    const reopen = document.createElement('button');
    reopen.id = 'hsSkGosReopen'; reopen.type = 'button'; reopen.hidden = true; reopen.textContent = '‹ Seasons';
    reopen.addEventListener('click', () => openPanel(true));
    host.appendChild(reopen);
    const legend = document.createElement('div');
    legend.id = 'hsSkGosLegend';
    host.appendChild(legend);
    p.querySelector('#hsSkGosSp').addEventListener('change', e => { st.sp = e.target.value; st.cls = ''; st.edit = false; render(); paint(); });
    p.querySelector('#hsSkGosCls').addEventListener('change', e => { st.cls = e.target.value; render(); paint(); });
    p.querySelector('#hsSkGosWho').addEventListener('change', e => { st.who = e.target.value; st.cls = ''; st.pool = ''; render(); paint(); });
    p.querySelector('#hsSkGosWmu').addEventListener('change', e => select(e.target.value, true));
    p.addEventListener('change', e => {
      if (e.target.matches('[data-ag-pool]')) { st.pool = e.target.value; render(); paint(); return; }
      const lay = e.target.closest('[data-ag-layer]');
      if (lay) { st.layers[lay.dataset.agLayer] = lay.checked; paint(); render(); }
    });
    p.addEventListener('click', e => {
      if (e.target.closest('.ag-grip')) { snap(p.dataset.snap === 'half' ? 'full' : p.dataset.snap === 'full' ? 'peek' : 'half'); return; }
      const t = e.target.closest('[data-ag-tab]');
      if (t) { st.tab = t.dataset.agTab; if (st.tab === 'draws') loadDraws(); render(); paint(); p.scrollTop = Math.min(p.scrollTop, p.querySelector('.ag-tabs').offsetTop); return; }
      if (e.target.closest('[data-ag-edit]')) { st.edit = !st.edit; render(); return; }
      if (e.target.closest('[data-ag-close]')) { openPanel(false); return; }
      const sp = e.target.closest('[data-ag-sp]');
      if (sp) { e.preventDefault(); st.sp = sp.dataset.agSp; st.cls = ''; render(); paint(); return; }
      const b = e.target.closest('[data-ag-wmu]');
      if (b) { e.preventDefault(); select(b.dataset.agWmu, true); return; }
      if (e.target.closest('[data-ag-back]')) { if (st.wmu) select('', false); else { st.sp = ''; st.cls = ''; render(); paint(); } }
    });
    // Drag the grip to resize the mobile sheet (same three heights as the BC sheet).
    const grip = p.querySelector('.ag-grip');
    grip.addEventListener('pointerdown', e => {
      if (window.innerWidth > 760) return;
      const y0 = e.clientY; let moved = false;
      const mv = ev => { if (Math.abs(ev.clientY - y0) > 8) moved = true; };
      const up = ev => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
        if (!moved) return; const dy = ev.clientY - y0, order = ['peek', 'half', 'full'], i = order.indexOf(p.dataset.snap);
        snap(order[Math.max(0, Math.min(2, i + (dy < -40 ? 1 : dy > 40 ? -1 : 0)))]); grip.dataset.dragged = '1'; setTimeout(() => delete grip.dataset.dragged, 0); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    grip.addEventListener('click', e => { if (grip.dataset.dragged) e.stopImmediatePropagation(); }, true);
    return p;
  }
  function snap(s) {
    const p = panel(); p.dataset.snap = s;
    const g = p.querySelector('.ag-grip');
    g.textContent = s === 'full' ? 'Collapse' : 'Expand';
    g.setAttribute('aria-label', (s === 'peek' ? 'Peek' : s === 'half' ? 'Half open' : 'Full height') + '. Resize panel');
    if (s === 'peek') p.scrollTop = 0;
  }
  function openPanel(on) {
    st.open = on;
    const p = panel(), mobile = window.innerWidth <= 760;
    if (mobile) { snap(on ? 'half' : 'peek'); p.classList.remove('is-closed'); document.getElementById('hsSkGosReopen').hidden = true; return; }
    p.classList.toggle('is-closed', !on);
    document.body.classList.toggle('hs-sk-gos-closed', !on && st.active);
    document.getElementById('hsSkGosReopen').hidden = on || !st.active;
  }

  // ---- seasons tab ----
  const METHOD = s => s.draw ? ['draw', 'Draw'] : s.kind === 'archery' ? ['bow', 'Bow only'] : s.guided ? ['any', 'Guided season'] : ['any', 'Over the counter'];
  const COLOR = s => s.draw ? '#4f6ee0' : s.kind === 'archery' ? '#c9a548' : '#32b66b';
  const bookLink = r => page(r.page, BOOK + ' · p. ' + r.bookPage + ' ↗');
  const bagShort = b => b.replace(/^one /i, '1 ').replace(/^two /i, '2 ');
  function seasonCard(r, s) {
    const [m, lab] = METHOD(s), d = s.dates[0];
    const ref = '<div class="ag-ref"><b>' + esc(r.printed) + '</b>' +
      (s.weapons ? '<p>Weapons · ' + esc(cap(s.weapons)) + '</p>' : '') +
      '<p>Bag limit · ' + esc(r.bag) + '</p>' + (r.notes || []).map(n => '<p>' + esc(n) + '</p>').join('') +
      (r.partial.length ? '<p>Only part of ' + esc(r.partial.map(label).join(', ')) + ' is listed; check the guide for the exact area.</p>' : '') +
      (s.draw && r.designates.length ? '<p>Draw choice codes · ' + esc(r.designates.join(', ')) + '</p>' : '') +
      '<p>Listed for · ' + esc(r.unitsText) + '</p><p>' + bookLink(r) + '</p></div>';
    return '<details class="ag-season"><summary><span class="ag-season-title"><strong>' + esc(r.cls) + '</strong><span class="ag-method ' + m + '">' + esc(lab) + '</span></span>' +
      '<span class="ag-season-date">' + esc(fmt(d)) + '</span>' +
      '<span class="ag-season-area">' + esc(whoShort(r.who) + (s.weapons ? ' · ' + cap(s.weapons) : '')) + '</span>' +
      '<span class="ag-season-meta"><span>' + daysOf(d) + ' days · Bag ' + esc(bagShort(r.bag)) + '</span><span>Limits &amp; source</span></span></summary>' + ref + '</details>';
  }
  function openDays(list) {
    const on = new Set();
    for (const r of list) for (const s of r.seasons) if (!s.draw) for (const d of s.dates) { const [a, b] = range(d); for (let i = a; i < b; i++) on.add(i); }
    return on.size;
  }
  const LEGEND = () => st.tab === 'draws' && st.sp
    ? '<span>Best ' + esc(lastYearLabel()) + ' odds in zone' + (st.pool ? ' (' + esc(poolNames()[+st.pool]) + ')' : '') + ':</span><span><i style="background:#3f9646"></i>50%+</span><span><i style="background:#f4d03f"></i>10–50%</span><span><i style="background:#e07b39"></i>Under 10%</span><span><i style="background:#242828;border:1px solid #556259"></i>No draw hunt</span>' + (st.layers.closed ? '<span><i style="background:#e45762"></i>No hunting (park, refuge, preserve)</span><span><i style="background:transparent;border:1.5px dashed #eef3ef"></i>Park: listed seasons only</span>' : '')
    : st.sp
    ? '<span><i style="background:#3f9646"></i>Over-the-counter licence</span><span><i style="background:#4f6ee0"></i>Draw only</span><span><i style="background:#242828;border:1px solid #556259"></i>No season</span>' + (st.layers.closed ? '<span><i style="background:#e45762"></i>No hunting (park, refuge, preserve)</span><span><i style="background:transparent;border:1.5px dashed #eef3ef"></i>Park: listed seasons only</span>' : '')
    : '<span><i style="background:#5f8f69"></i>Wildlife management zones · tap one</span>' + (st.layers.closed ? '<span><i style="background:#e45762"></i>No hunting (park, refuge, preserve)</span><span><i style="background:transparent;border:1.5px dashed #eef3ef"></i>Park: listed seasons only</span>' : '');
  const footer = () => '<footer>Seasons from the ' + link(PDF, BOOK) + ' (Government of Saskatchewan). The guide says it "is not a legal document"; The Wildlife Regulations, 1981 are the law. ' +
    'Zone boundaries: ' + link(GIS + '/0', 'Wildlife Management Zones') + ' (Government of Saskatchewan GIS), legally described in the ' + link(data.legal, 'Wildlife Management Zones and Special Areas Boundaries Regulations') + '.</footer>';
  function layerToggles(n) {
    return '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch closed"></span><div><strong>Closed areas and parks on the map</strong><span>Red = no hunting (parks, refuges, game preserves, road corridors). Dashed outline = park open only for the seasons the guide lists' + (n == null ? '' : ' · ' + n + ' in this zone') + '</span></div>' +
      '<label class="ag-rtoggle"><input type="checkbox" data-ag-layer="closed"' + (st.layers.closed ? ' checked' : '') + ' aria-label="Show closed areas and parks on the map"></label></div></div>';
  }
  const KIND = { 'road-corridor': 'Road corridor game preserves', 'game-preserve': 'Game preserves', 'national-park': 'National parks and historic sites', 'provincial-park': 'Provincial parks', 'recreation-site': 'Recreation sites',
    'regional-park': 'Regional parks', 'wildlife-refuge': 'Wildlife refuges', 'bird-sanctuary': 'Migratory bird sanctuaries', 'air-weapons-range': 'Air weapons range' };
  // Guide p. 13 "Areas closed to hunting" and p. 12 "Private Land Considerations" (not drawn: no official province-wide layer here).
  const RULES = () => '<details class="ag-more"><summary>Where you can\'t hunt (not all drawn)</summary><div>' +
    '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch closed"></span><div><strong>Closed to all hunting</strong><span>National parks, wildlife refuges, game preserves, migratory bird sanctuaries, CFB Dundurn and the Cold Lake Air Weapons Range.</span>' + page(13) + '</div></div></div>' +
    '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch restricted"></span><div><strong>Provincial parks, regional parks, recreation sites</strong><span>Closed unless the season tables list the park. On the map, closed ones are red; the 18 the tables can open have a dashed outline and are named in each season\'s "Listed for" text.</span>' + page(13) + '</div></div></div>' +
    '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch restricted"></span><div><strong>Private land</strong><span>Landowner permission is required before you access or hunt private land.</span>' + page(6) + '</div></div></div>' +
    '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch restricted"></span><div><strong>First Nation reserves</strong><span>Closed to licensed hunting unless permission is granted.</span>' + page(13) + '</div></div></div>' +
    '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch restricted"></span><div><strong>Fort à la Corne WMU</strong><span>Closed unless a season lists it. Community pasture WMUs have their own conditions.</span>' + page(13) + '</div></div></div>' +
    '</div></details>';
  function closedMarkup(wmu) {
    if (!closures) loadClosures();
    const list = closures ? closures.features.filter(f => (f.properties.wmus || []).includes(wmu)) : [];
    const card = f => { const p = f.properties;
      return '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch ' + (p.open ? 'parkopen' : 'closed') + '"></span><div><strong>' + esc(p.title) + '</strong><span>' + esc(p.detail) + '</span>' + link(p.source, 'Government GIS ↗') + ' · ' + page(13) + '</div></div></div>'; };
    const openParks = list.filter(f => f.properties.open), shut = list.filter(f => !f.properties.open);
    const groups = Object.keys(KIND).map(k => [k, shut.filter(f => (f.properties.kind || 'road-corridor') === k)]).filter(([, l]) => l.length);
    return '<section class="ag-rgroup"><div class="ag-section-title"><strong>Closed areas and parks</strong><small>' + (closures ? shut.length + ' closed · ' + openParks.length + ' open park' + (openParks.length === 1 ? '' : 's') + ' in ' + esc(label(wmu)) : 'Loading…') + '</small></div>' +
      layerToggles(closures ? list.length : null) +
      (openParks.length ? '<details class="ag-more" open><summary>Parks open for listed seasons (' + openParks.length + ')</summary><div>' + openParks.map(card).join('') + '</div></details>' : '') +
      groups.map(([k, l]) => '<details class="ag-more"' + (l.length <= 3 ? ' open' : '') + '><summary>' + esc(KIND[k]) + ' · no hunting (' + l.length + ')</summary><div>' + l.map(card).join('') + '</div></details>').join('') + RULES() + '</section>';
  }
  function noSeason() {
    const here = data.species.filter(x => rowsFor(x).some(r => r.units.includes(st.wmu)));
    return '<div class="ag-empty"><b>No ' + esc(st.sp || 'big game') + (st.cls ? ' (' + esc(st.cls) + ')' : '') + ' season in ' + esc(label(st.wmu)) + '</b>' +
      (st.who ? ' for a ' + esc(WHO[st.who].toLowerCase()) : '') + ' in the 2026–27 guide.' + (here.length ? ' Seasons here:' : '') + '</div>' +
      (here.length ? '<div class="ag-choices">' + here.map(x => '<button type="button" class="ag-choice" data-ag-sp="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>' : '') +
      (st.sp ? '<button type="button" class="ag-next" data-ag-sp="">Show every species in ' + esc(label(st.wmu)) + '</button>' : '');
  }
  const DRAW_NOTE = '<p class="ag-note"><b>Draw</b> = Big Game Draw licence (apply in May on HAL). <b>Over the counter</b> = buy the licence, no draw. "Canadian resident" means you live in Canada but not in Saskatchewan; non-residents must hunt big game with a licensed outfitter.</p>';
  function parkRows(sp) {
    const list = rowsFor(sp, st.cls).filter(r => r.parkOnly);
    if (!list.length) return '';
    return '<div class="ag-section-title"><strong>Parks with their own season</strong><small>' + list.length + '</small></div>' +
      '<p class="ag-note">These seasons cover named provincial parks and recreation sites, not whole zones, so they are not shaded on the map.</p>' +
      list.flatMap(r => r.seasons.map(s => seasonCard(r, s))).join('');
  }
  function seasonsTab() {
    const legend = '<div class="ag-legend">' + LEGEND() + '</div>';
    if (st.wmu) {
      const list = rowsFor(st.sp, st.cls).filter(r => r.units.includes(st.wmu));
      const groups = new Map();
      for (const r of list) { if (!groups.has(r.species)) groups.set(r.species, []); groups.get(r.species).push(r); }
      const sections = [...groups].map(([sp, rs]) => {
        const cards = rs.flatMap(r => r.seasons.map(s => seasonCard(r, s)));
        return '<div class="ag-section-title"><strong>' + esc(sp) + '</strong><small>' + cards.length + ' season' + (cards.length > 1 ? 's' : '') + '</small></div>' + cards.join('');
      }).join('');
      const od = st.sp ? openDays(list) : 0;
      return (list.length ? sections : noSeason()) +
        (od ? '<div class="ag-total"><span>Days open without a draw</span><strong>' + od + '</strong></div>' : '') +
        (list.length ? '<button type="button" class="ag-next" data-ag-tab="timing">See the season calendar →</button>' : '') +
        DRAW_NOTE + closedMarkup(st.wmu) + footer();
    }
    if (!st.sp) {
      return legend + '<div class="ag-section-title"><strong>Big Game</strong><small>' + data.species.length + ' species</small></div><div class="ag-choices">' +
        data.species.map(s => '<button type="button" class="ag-choice" data-ag-sp="' + esc(s) + '">' + esc(s) + '</button>').join('') + '</div>' + DRAW_NOTE +
        '<section class="ag-rgroup"><div class="ag-section-title"><strong>Closed areas</strong><small>Map layer</small></div>' + layerToggles(null) + RULES() + '</section>' + footer();
    }
    const status = unitStatus(st.sp, st.cls);
    const pick = k => Object.keys(status).filter(u => status[u] === k).sort(byOrd);
    const open = pick('open'), draw = pick('draw');
    const grid = (us, cls) => '<div class="ag-units">' + us.map(u => '<button type="button"' + (cls ? ' class="' + cls + '"' : '') + ' data-ag-wmu="' + u + '" title="' + esc(label(u)) + '">' + esc(chip(u)) + '</button>').join('') + '</div>';
    const block = (title, us, cls) => '<div class="ag-section-title"><strong>' + title + '</strong><small>' + us.length + ' zone' + (us.length === 1 ? '' : 's') + '</small></div>' + grid(us, cls);
    return legend +
      (open.length ? block('Over-the-counter licence', open) : '<p class="ag-empty"><b>' + esc(st.sp) + (st.cls ? ' (' + esc(st.cls) + ')' : '') + ' has no over-the-counter season' + (st.who ? ' for a ' + esc(WHO[st.who].toLowerCase()) : '') + '.</b> ' + (draw.length ? 'You need a draw licence.' : 'No zone is listed.') + '</p>') +
      (draw.length ? block('Draw only', draw, 'is-draw') : '') +
      parkRows(st.sp) + DRAW_NOTE +
      '<section class="ag-rgroup"><div class="ag-section-title"><strong>Closed areas</strong><small>Map layer</small></div>' + layerToggles(null) + RULES() + '</section>' + footer();
  }

  // ---- timing tab: season calendar (licence year Apr 1 – Mar 31) ----
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayLabel = t => { const d = new Date(T0 + t * 864e5); return MON[d.getUTCMonth()] + ' ' + d.getUTCDate(); };
  const todayIdx = () => Math.floor((Date.now() - T0) / 864e5);
  const methodShort = s => s.draw ? 'Draw' : s.kind === 'archery' ? 'Bow only' : 'Over the counter';
  function timeline(lanes) {
    const segs = lanes.flatMap(l => l.segs);
    if (!segs.length) return '';
    let lo = Math.min(...segs.map(x => x.a)), hi = Math.max(...segs.map(x => x.b));
    const pad = Math.max(4, Math.round((hi - lo) * .04));
    lo = Math.max(0, lo - pad); hi = Math.min(SPAN, hi + pad);
    const span = hi - lo, pct = t => ((t - lo) / span * 100).toFixed(2) + '%';
    const ticks = [];
    for (let t = lo; t <= hi; t++) { const dd = new Date(T0 + t * 864e5).getUTCDate(); if (dd === 1 || (span <= 130 && dd === 15)) ticks.push(t); }
    const now = todayIdx();
    const grid = ticks.map(t => '<i class="ag-tl-grid" style="left:' + pct(t) + '"></i>').join('') +
      (now >= lo && now <= hi ? '<i class="ag-tl-today" style="left:' + pct(now) + '"><span>Today</span></i>' : '');
    const lanesHtml = lanes.map(l => '<div class="ag-tl-label">' + esc(l.label) + (l.sub ? '<small>' + esc(l.sub) + '</small>' : '') + '</div>' +
      '<div class="ag-tl-lane">' + l.segs.map(x => {
        const w = (x.b - x.a) / span * 100;
        return '<span class="ag-tl-bar" style="left:' + pct(x.a) + ';width:' + w.toFixed(2) + '%;background:' + COLOR(x.s) + '" title="' + esc(methodShort(x.s) + ' · ' + fmt(x.d) + ' · ' + (x.b - x.a) + ' days') + '">' +
          (w > 24 ? '<em>' + esc(w > 48 ? methodShort(x.s) + ' · ' + fmt(x.d) : fmt(x.d)) + '</em>' : '') + '</span>'; }).join('') + '</div>').join('');
    let last = -1e9; const shown = ticks.filter(t => { const x = (t - lo) / span * 100; if (x - last < 17) return false; last = x; return true; });
    return '<div class="ag-box ag-tl"><div class="ag-tl-body">' + grid + lanesHtml + '</div><div class="ag-tl-axis">' + shown.map(t => '<span style="left:' + pct(t) + '">' + dayLabel(t) + '</span>').join('') + '</div></div>';
  }
  const segsOf = r => r.seasons.flatMap(s => s.dates.map(d => { const [a, b] = range(d); return { a, b, s, d, r }; }));
  function headline(list) {
    const now = todayIdx(), segs = list.flatMap(segsOf);
    const rank = x => (x.s.draw ? 1 : 0);
    const open = segs.filter(x => x.a <= now && now < x.b).sort((x, y) => rank(x) - rank(y) || x.b - y.b)[0];
    const next = segs.filter(x => x.a > now).sort((x, y) => x.a - y.a || rank(x) - rank(y))[0];
    const pick = open || next;
    const big = open ? (open.s.draw ? 'Draw licences only now' : 'Open now') : next ? dayLabel(next.a) : 'Closed';
    const lbl = open ? 'Open until ' + dayLabel(open.b - 1) : next ? 'Next opening' + (next.s.draw ? ' (draw)' : '') : 'This licence year\'s seasons are over';
    const sub = pick ? (st.sp ? '' : pick.r.species + ' · ') + pick.r.cls + ' · ' + methodShort(pick.s) : 'Check the 2027–28 guide for next year.';
    const od = openDays(list);
    return '<div class="ag-tl-head"><div><span>' + esc(lbl) + '</span><b>' + esc(big) + '</b><small>' + esc(sub) + '</small></div>' +
      '<div class="r"><b>' + od + '</b><small>days open<br>(no draw needed)</small></div></div>';
  }
  const tlLegend = '<div class="ag-legend ag-tl-legend"><span><i style="background:#32b66b"></i>Over the counter</span><span><i style="background:#c9a548"></i>Bow only</span><span><i style="background:#4f6ee0"></i>Draw</span><span><i class="ag-today-key"></i>Today</span></div>';
  const tlNote = '<p class="ag-note">Legal season dates from the 2026–27 guide (licence year April 1 – March 31). Saskatchewan does not publish harvest by date, so this is not a harvest-timing chart.</p>';
  const laneLabel = r => (st.sp ? '' : r.species + ' · ') + r.cls;
  function timingTab() {
    if (st.wmu) {
      const list = rowsFor(st.sp, st.cls).filter(r => r.units.includes(st.wmu));
      if (!list.length) return '<p class="ag-empty">No seasons to show for ' + esc(label(st.wmu)) + '.</p>';
      const lanes = list.map(r => ({ label: laneLabel(r), sub: whoShort(r.who), segs: segsOf(r) }));
      return '<div class="ag-section-title"><strong>Season calendar</strong><small>' + esc(label(st.wmu)) + ' · 2026–27</small></div>' +
        headline(list) + timeline(lanes) + tlLegend + tlNote;
    }
    if (!st.sp) return '<p class="ag-empty">Choose a species or a zone to see when seasons are open.</p>';
    const groups = new Map();
    for (const r of rowsFor(st.sp, st.cls)) {
      const key = r.cls + '|' + r.who + '|' + JSON.stringify(r.seasons.map(s => [s.kind, s.draw, s.dates]));
      const g = groups.get(key) || { r, units: new Set() };
      r.units.forEach(u => g.units.add(u)); groups.set(key, g);
    }
    const list = [...groups.values()].sort((a, b) => b.units.size - a.units.size);
    const unitsTxt = g => { const u = [...g.units].sort(byOrd); return u.length ? u.length + ' zone' + (u.length > 1 ? 's' : '') + ' · ' + u.slice(0, 6).map(chip).join(', ') + (u.length > 6 ? '…' : '') : 'Named parks only'; };
    const lanes = list.map(g => ({ label: g.r.cls, sub: unitsTxt(g), segs: segsOf(g.r) }));
    return '<div class="ag-section-title"><strong>When ' + esc(st.sp) + ' seasons run</strong><small>' + list.length + ' season pattern' + (list.length > 1 ? 's' : '') + '</small></div>' +
      headline(rowsFor(st.sp, st.cls)) + timeline(lanes) + tlLegend +
      '<p class="ag-note">Each row is one season pattern and the zones that use it. Tap a zone on the map for its own calendar.</p>' + tlNote;
  }

  // ---- toolbar species picker (same approach as Yukon: borrow #fullMapSpeciesSelect while Saskatchewan is on, restore on exit) ----
  function onToolbarSpecies(e) { e.stopImmediatePropagation(); st.sp = e.target.value; st.cls = ''; st.edit = false; render(); paint(); }
  function toolbarSpecies(on) {
    const sel = document.getElementById('fullMapSpeciesSelect');
    if (!sel) return;
    if (on) {
      if (!st.saved) { st.saved = { html: sel.innerHTML, value: sel.value, onchange: sel.onchange, title: sel.title }; sel.onchange = null; sel.addEventListener('change', onToolbarSpecies, true); }
      if (!st.selObs && window.MutationObserver) { st.selObs = new MutationObserver(() => { if (st.active && data && !sel.querySelector('option[data-sk-gos-own]')) toolbarSpecies(true); }); st.selObs.observe(sel, { childList: true }); }
      if (data && (sel.dataset.skGos !== '1' || !sel.querySelector('option[data-sk-gos-own]'))) {
        sel.innerHTML = '<option value="" data-sk-gos-own>All big game</option>' + data.species.map(x => '<option>' + esc(x) + '</option>').join('');
        sel.dataset.skGos = '1'; sel.title = 'Show where this species has a season in Saskatchewan';
      }
      if (data) sel.value = st.sp;
      const t = document.getElementById('hsSpeciesBtnText');
      if (t) t.textContent = st.sp || 'All big game';
    } else if (st.saved) {
      sel.removeEventListener('change', onToolbarSpecies, true);
      sel.innerHTML = st.saved.html; sel.value = st.saved.value; sel.onchange = st.saved.onchange; sel.title = st.saved.title;
      delete sel.dataset.skGos; st.saved = null;
      const t = document.getElementById('hsSpeciesBtnText');
      if (t) t.textContent = (sel.options[sel.selectedIndex] || {}).text || 'All species';
    }
  }

  function render() {
    const p = panel();
    p.querySelectorAll('.ag-tabs [data-ag-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.agTab === st.tab)));
    const body = p.querySelector('#hsSkGosBody');
    if (!data) { body.innerHTML = '<p class="ag-empty">Loading Saskatchewan seasons…</p>'; load().catch(() => { body.innerHTML = '<p class="ag-empty">Saskatchewan season data could not be loaded.</p>'; }); return; }
    const spSel = p.querySelector('#hsSkGosSp'), clsSel = p.querySelector('#hsSkGosCls'), whoSel = p.querySelector('#hsSkGosWho'), wSel = p.querySelector('#hsSkGosWmu');
    spSel.innerHTML = '<option value="">All big game</option>' + data.species.map(s => '<option' + (s === st.sp ? ' selected' : '') + '>' + esc(s) + '</option>').join('');
    const cl = st.sp ? classes(st.sp) : [];
    clsSel.innerHTML = '<option value="">All licences</option>' + cl.map(c => '<option' + (c === st.cls ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
    clsSel.disabled = cl.length < 2;
    whoSel.innerHTML = '<option value="">Any hunter</option>' + Object.entries(WHO).map(([k, v]) => '<option value="' + k + '"' + (k === st.who ? ' selected' : '') + '>' + esc(v) + '</option>').join('');
    if (!wSel.options.length) wSel.innerHTML = '<option value="">All zones</option>' + data.wmus.map(u => '<option value="' + u + '">' + esc(label(u)) + '</option>').join('');
    wSel.value = st.wmu;
    p.querySelector('#hsSkGosKicker').textContent = 'Saskatchewan · ' + (st.wmu ? 'Zone' : 'Seasons');
    p.querySelector('#hsSkGosTitle').textContent = st.wmu ? label(st.wmu) : st.sp || 'Saskatchewan';
    const back = p.querySelector('[data-ag-back]');
    back.hidden = !st.wmu && !st.sp;
    back.textContent = st.wmu ? '← All zones' : '← All species';
    const edit = p.querySelector('[data-ag-edit]');
    edit.hidden = !st.wmu;
    edit.textContent = (st.sp || 'All big game') + (st.cls ? ' · ' + st.cls : '') + (st.who ? ' · ' + WHO[st.who] : '') + ' · Change selection';
    edit.setAttribute('aria-expanded', String(!!st.edit));
    p.querySelector('#hsSkGosFilters').hidden = !!st.wmu && !st.edit;
    body.innerHTML = st.tab === 'timing' ? timingTab() : st.tab === 'draws' ? drawsTab() : seasonsTab();
    const lg = document.getElementById('hsSkGosLegend');
    if (lg) { lg.innerHTML = LEGEND(); lg.hidden = !st.active; }
    if (st.active) toolbarSpecies(true);
  }

  // ---- draws tab: official Big Game Draw results 2022–2026 (scripts/parse-sask-draws.py + build-sk-draws.py) ----
  function loadDraws() {
    if (draws || drawsLoading || !window.HS_SK_DRAWS_URL) return drawsLoading;
    drawsLoading = fetch(window.HS_SK_DRAWS_URL).then(r => { if (!r.ok) throw Error('draw results unavailable'); return r.json(); })
      .then(d => { draws = d; if (st.active) { render(); paint(); } }).catch(() => { drawsLoading = null; });
    return drawsLoading;
  }
  const lastYearLabel = () => draws ? String(draws.years[draws.years.length - 1]) : '';
  const DRAW_SPECIES = ['Moose', 'Elk', 'Mule Deer', 'Pronghorn', 'White-tailed Deer'];
  const drawRes = () => st.who === 'CA' ? 'CA' : 'SK';
  // SK pools: index 1-6 = Legacy, Super A, A, B, C, D (0 = all). CA: 1 = family sponsored, 2 = not family sponsored.
  const poolNames = () => drawRes() === 'CA' ? ['Family sponsored', 'Not family sponsored'] : draws.pools;
  const poolIdx = () => st.pool === '' ? 0 : +st.pool + 1;
  function odds(y, i) {
    if (!y || !y.drawn || y.drawn[i] == null) return null;
    const den = y.unsuccessful && y.unsuccessful[i] != null ? y.drawn[i] + y.unsuccessful[i] : y.applied && y.applied[i];
    return den ? y.drawn[i] / den : null;
  }
  const pct = v => v == null ? '—' : v >= .995 ? '100%' : v < .005 && v > 0 ? '<1%' : Math.round(v * 100) + '%';
  const oneIn = v => v == null ? 'No applicants' : v >= .995 ? 'Everyone drawn' : v <= 0 ? 'Nobody drawn' : '1 in ' + (1 / v < 10 ? (1 / v).toFixed(1).replace(/\.0$/, '') : Math.round(1 / v));
  const lastYear = () => draws.years[draws.years.length - 1];
  const huntsFor = (sp, u) => Object.values(draws.species[sp] || {}).filter(h => h.residency === drawRes() && h.years[lastYear()] && (!u || h.units.includes(u)));
  function lowestPool(y) {
    if (!y || !y.drawn || y.drawn.length < 7) return '';
    for (let i = 6; i >= 1; i--) if (y.drawn[i] > 0) return draws.pools[i - 1];
    return '';
  }
  const huntTitle = h => (h.units.length ? h.units.map(chip).join(' + ') : h.group || h.name || h.code) + (h.partial ? ' (part)' : '');
  function huntCard(sp, h) {
    const Y = lastYear(), y = h.years[Y], i = poolIdx(), names = poolNames();
    const mine = odds(y, i), low = lowestPool(y);
    const rows = names.map((n, k) => { const o = odds(y, k + 1), den = y.unsuccessful ? y.drawn[k + 1] + y.unsuccessful[k + 1] : y.applied[k + 1];
      return '<tr' + (i === k + 1 ? ' class="is-mine"' : '') + '><td>' + esc(n) + '</td><td>' + (den ?? '—') + '</td><td>' + (y.drawn[k + 1] ?? '—') + '</td><td><b>' + pct(o) + '</b></td></tr>'; }).join('');
    const hist = draws.years.filter(yr => h.years[yr]).map(yr => { const r = h.years[yr];
      return '<tr><td>' + yr + '</td><td>' + r.quota + '</td><td>' + (r.applied ? r.applied[0] : '—') + '</td><td>' + esc(oneIn(odds(r, 0))) + '</td>' + (drawRes() === 'SK' ? '<td>' + esc(lowestPool(r) || '—') + '</td>' : '') + '<td>' + (r.harvest && r.harvest.success != null ? r.harvest.success + '%' : '—') + '</td></tr>'; }).join('');
    const hy = draws.years.slice().reverse().find(yr => h.years[yr] && h.years[yr].harvest && h.years[yr].harvest.success != null), hv = hy && h.years[hy].harvest;
    const succ = hv ? '<p><b>Hunter success ' + hy + ': ' + hv.success + '%</b> · about ' + hv.harvest + ' taken (95% range ' + hv.lo + '–' + hv.hi + ') · ' + hv.surveys + ' of ' + hv.sold + ' licence holders surveyed · ' +
      link(draws.harvestFiles[hy] + '#page=' + hv.page, hy + ' Hunter Harvest Survey ↗') + '</p>' : '';
    const src = draws.files[Y][drawRes()];
    return '<details class="ag-season ag-draw"><summary><span class="ag-season-title"><strong>' + esc(sp) + ' · ' + esc(h.type) + '</strong><span class="ag-method draw">Hunt ' + esc(h.code) + '</span></span>' +
      '<span class="ag-season-date">' + esc(i ? pct(mine) + ' in ' + names[i - 1] : oneIn(odds(y, 0))) + '</span>' +
      '<span class="ag-season-area">' + esc(huntTitle(h)) + '</span>' +
      '<span class="ag-season-meta"><span>' + Y + ' · ' + y.quota + ' licences · ' + (y.applied ? y.applied[0] : '?') + ' applied' + (low ? ' · drawn down to ' + low : '') + (hy ? ' · ' + hv.success + '% success' : '') + '</span><span>Pools &amp; history</span></span></summary>' +
      '<div class="ag-ref"><b>' + Y + ' draw by ' + (drawRes() === 'CA' ? 'applicant type' : 'priority pool') + '</b>' +
      '<table class="ag-dtable"><thead><tr><th>' + (drawRes() === 'CA' ? 'Type' : 'Pool') + '</th><th>In the running</th><th>Drawn</th><th>Odds</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<b>History</b><table class="ag-dtable"><thead><tr><th>Year</th><th>Quota</th><th>Applied</th><th>Overall</th>' + (drawRes() === 'SK' ? '<th>Lowest pool drawn</th>' : '') + '<th>Success</th></tr></thead><tbody>' + hist + '</tbody></table>' +
      succ + (h.group ? '<p>Hunt area · ' + esc(h.group) + '</p>' : '') +
      '<p>"In the running" leaves out applicants who were drawn for another of their choices.</p>' +
      '<p>' + link(src + '#page=' + y.page, Y + ' draw results (Government of Saskatchewan) ↗') + '</p></div></details>';
  }
  function poolPicker() {
    const names = poolNames();
    return '<label class="ag-field ag-pool"><span>' + (drawRes() === 'CA' ? 'Your application' : 'Your pool') + '</span><select data-ag-pool><option value="">All applicants</option>' +
      names.map((n, k) => '<option value="' + k + '"' + (st.pool === String(k) ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></label>';
  }
  const DRAW_HELP = () => drawRes() === 'CA'
    ? '<p class="ag-note">Canadian residents (not Saskatchewan) can enter only the white-tailed deer draw. "Family sponsored" = sponsored by a Saskatchewan resident family member.</p>'
    : '<p class="ag-note">Pools from lowest to highest: <b>D</b> (new or drawn last year) → C → B → A → <b>Super A</b> → <b>Legacy</b> (10+ years in Super A without a draw). Higher pools are drawn first; your pool is in your HAL account.</p>';
  function drawsTab() {
    if (!draws) { loadDraws(); return '<p class="ag-empty">Loading draw results…</p>'; }
    if (st.who === 'NR') return '<p class="ag-empty"><b>Non-residents cannot enter the Saskatchewan big game draw.</b> Non-resident big game hunting is through licensed outfitters.</p>';
    const res = drawRes(), Y = lastYear();
    const sps = st.sp ? [st.sp] : DRAW_SPECIES;
    const head = '<div class="ag-pair">' + poolPicker() + '</div>' + DRAW_HELP();
    const foot = '<footer>Official ' + link('https://www.saskatchewanhal.ca/cust.biggamedrawinformation.page', 'Big Game Draw results') + ' ' + draws.years[0] + '–' + Y + ' (Government of Saskatchewan); hunter success from the ' + link(draws.harvestFiles['2025'], '2025') + ' and ' + link(draws.harvestFiles['2024'], '2024') + ' Hunter Harvest Surveys (estimates from surveyed hunters). ' + esc(draws.note) + ' Past results do not guarantee future odds.</footer>';
    if (st.wmu) {
      const list = sps.flatMap(sp => huntsFor(sp, st.wmu).map(h => [sp, h]));
      if (!list.length) return head + '<p class="ag-empty">No ' + esc(st.sp || '') + ' draw hunt covers ' + esc(label(st.wmu)) + ' for ' + (res === 'CA' ? 'Canadian residents' : 'Saskatchewan residents') + '.</p>' + foot;
      return head + '<div class="ag-section-title"><strong>Draw hunts in ' + esc(label(st.wmu)) + '</strong><small>' + Y + ' results</small></div>' + list.map(([sp, h]) => huntCard(sp, h)).join('') + foot;
    }
    if (!st.sp) return head + '<p class="ag-empty">Choose a species to rank its draw hunts, or tap a zone.</p><div class="ag-choices">' +
      DRAW_SPECIES.filter(x => res === 'SK' || x === 'White-tailed Deer').map(x => '<button type="button" class="ag-choice" data-ag-sp="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>' + foot;
    const i = poolIdx();
    const list = huntsFor(st.sp).map(h => ({ h, o: odds(h.years[Y], i) })).sort((a, b) => (b.o ?? -1) - (a.o ?? -1));
    if (!list.length) return head + '<p class="ag-empty">No ' + esc(st.sp) + ' draw for ' + (res === 'CA' ? 'Canadian residents' : 'Saskatchewan residents') + '.</p>' + foot;
    return head + '<div class="ag-section-title"><strong>' + esc(st.sp) + ' hunts by ' + Y + ' odds' + (i ? ' in ' + esc(poolNames()[i - 1]) : '') + '</strong><small>' + list.length + ' hunts</small></div>' +
      list.map(({ h }) => huntCard(st.sp, h)).join('') + foot;
  }
  // Best odds at the chosen pool among the hunts that cover each zone (Draws tab map colours).
  function zoneOdds() {
    const out = {};
    if (!draws || !st.sp) return out;
    const Y = lastYear(), i = poolIdx();
    for (const h of huntsFor(st.sp)) { const o = odds(h.years[Y], i); if (o == null) continue; for (const u of h.units) if (!(u in out) || o > out[u]) out[u] = o; }
    return out;
  }

  // ---- map ----
  function features() {
    if (!zones || !data) return { type: 'FeatureCollection', features: [] };
    const status = st.sp ? unitStatus(st.sp, st.cls) : {};
    const zo = st.tab === 'draws' ? zoneOdds() : {};
    return { type: 'FeatureCollection', features: zones.features.map(f => { const u = f.properties.gms;
      return { type: 'Feature', geometry: f.geometry, properties: { wmu: u, flc: u === 'FLC', status: st.sp ? (status[u] || 'none') : 'any', odds: u in zo ? zo[u] : -1, sel: u === st.wmu } }; }) };
  }
  const labels = () => ({ type: 'FeatureCollection', features: (zones?.features || []).map(f => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [f.properties.lx, f.properties.ly] }, properties: { label: chip(f.properties.gms) } })) });
  const FILL_COLOR = () => ['case', ['get', 'sel'], '#4ade80', ['==', ['get', 'status'], 'open'], '#3f9646', ['==', ['get', 'status'], 'draw'], '#4f6ee0', ['==', ['get', 'status'], 'none'], '#242828', '#5f8f69'];
  const FILL_OPACITY = () => ['case', ['get', 'sel'], .62, ['==', ['get', 'status'], 'any'], ['case', ['get', 'flc'], .3, .16], ['==', ['get', 'status'], 'none'], .55, .5];
  const baseOpacity = {};
  // Draws tab: odds at your pool (green good, yellow middling, orange poor; red stays for closed areas); grey = no draw hunt for this species.
  const ODDS_COLOR = ['case', ['get', 'sel'], '#4ade80', ['<', ['get', 'odds'], 0], '#242828', ['step', ['get', 'odds'], '#e07b39', .1, '#f4d03f', .5, '#3f9646']];
  const ODDS_OPACITY = ['case', ['get', 'sel'], .62, ['<', ['get', 'odds'], 0], .5, .55];
  function paint() {
    const m = map();
    if (!m || !st.active || !isSK()) return;
    if (!m.isStyleLoaded()) {
      if (!st.waiting) { st.waiting = true; m.once('idle', () => { st.waiting = false; paint(); }); }
      return;
    }
    const fc = features();
    if (!m.getSource(SRC)) m.addSource(SRC, { type: 'geojson', data: fc }); else m.getSource(SRC).setData(fc);
    if (!m.getSource(LSRC)) m.addSource(LSRC, { type: 'geojson', data: labels() }); else if (zones && !st.labelled) m.getSource(LSRC).setData(labels());
    if (zones) st.labelled = true;
    if (!m.getLayer(FILL)) {
      m.addLayer({ id: FILL, type: 'fill', source: SRC, paint: { 'fill-color': FILL_COLOR(), 'fill-opacity': FILL_OPACITY() } });
      m.addLayer({ id: LINE, type: 'line', source: SRC, paint: { 'line-color': ['case', ['get', 'flc'], '#f2d38a', '#d6dfd8'], 'line-width': ['case', ['get', 'flc'], 1.4, .9], 'line-opacity': .7 } });
      m.addLayer({ id: LBL, type: 'symbol', source: LSRC, minzoom: 4.6, layout: { 'text-field': ['get', 'label'], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 10, 8, 13], 'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'] }, paint: { 'text-color': '#eef3ef', 'text-halo-color': '#0d110f', 'text-halo-width': 1.2 } });
      m.addLayer({ id: SEL, type: 'line', source: SRC, filter: ['==', ['get', 'sel'], true], paint: { 'line-color': '#ffffff', 'line-width': 3 } });
    }
    const oddsView = st.tab === 'draws' && !!st.sp && !!draws;
    m.setPaintProperty(FILL, 'fill-color', oddsView ? ODDS_COLOR : FILL_COLOR());
    baseOpacity[FILL] = oddsView ? ODDS_OPACITY : FILL_OPACITY();
    if (closures) {
      if (!m.getSource(CSRC)) m.addSource(CSRC, { type: 'geojson', data: closures });
      if (!m.getLayer(CFILL)) {
        m.addLayer({ id: CFILL, type: 'fill', source: CSRC, filter: ['!=', ['get', 'open'], true], paint: { 'fill-color': '#e45762', 'fill-opacity': .55 } });
        m.addLayer({ id: CLINE, type: 'line', source: CSRC, filter: ['!=', ['get', 'open'], true], paint: { 'line-color': '#ff8a93', 'line-width': 1.2 } });
        m.addLayer({ id: COPEN, type: 'line', source: CSRC, filter: ['==', ['get', 'open'], true], paint: { 'line-color': '#eef3ef', 'line-width': 1.6, 'line-dasharray': [2, 1.5], 'line-opacity': .85 } });
        baseOpacity[CFILL] = .55;
      }
      for (const id of [CFILL, CLINE, COPEN]) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', st.layers.closed ? 'visible' : 'none');
    } else loadClosures();
    for (const id of [CFILL, CLINE, COPEN, LBL, SEL]) if (m.getLayer(id)) m.moveLayer(id);
    applyOpacity(m);
    if (st.handlers !== m) {
      st.handlers = m;
      m.on('click', e => {  // a zone selects it (again: clears it); Fort à la Corne WMU sits inside zones and wins when both are hit
        if (!st.active || !m.getLayer(FILL)) return;
        const hits = m.queryRenderedFeatures(e.point, { layers: [FILL] });
        const f = hits.find(x => x.properties.wmu === 'FLC') || hits[0];
        const u = f ? String(f.properties.wmu) : '';
        if (!u) { if (st.wmu) select('', false); return; }
        select(u === st.wmu ? '' : u, u !== st.wmu);
      });
      m.on('mouseenter', FILL, () => { if (st.active) m.getCanvas().style.cursor = 'pointer'; });
      m.on('mousemove', FILL, () => { if (st.active) m.getCanvas().style.cursor = 'pointer'; });
      m.on('mouseleave', FILL, () => { m.getCanvas().style.cursor = ''; });
    }
  }
  function unpaint() {
    const m = map();
    if (!m) return;
    for (const id of [SEL, LBL, COPEN, CLINE, CFILL, LINE, FILL]) if (m.getLayer(id)) m.removeLayer(id);
    for (const id of [SRC, LSRC, CSRC]) if (m.getSource(id)) m.removeSource(id);
    st.labelled = false;
  }
  const padFor = () => window.innerWidth <= 760 ? { top: 130, bottom: Math.round(window.innerHeight * .45) + 80, left: 40, right: 40 } : { top: 140, bottom: 60, left: 60, right: Math.min(470, Math.max(380, window.innerWidth * .29)) + 60 };
  function select(wmu, zoom) {
    st.wmu = wmu && data && data.wmus.includes(wmu) ? wmu : '';
    st.edit = false;
    if (st.wmu && !st.open) openPanel(true);
    if (st.wmu && window.innerWidth <= 760 && panel().dataset.snap === 'peek') snap('half');
    render(); paint();
    panel().scrollTop = 0;
    const m = map(), b = st.wmu && data.bounds[st.wmu];
    if (zoom && m && b) m.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: padFor(), maxZoom: 9, duration: 600 });
  }
  // Settings > Overlay opacity: maps.js fullMapSetLEHOpacity(n), n = transparency (0 = solid). Applied to this module's fills while on.
  function applyOpacity(m) {
    if (!m) return;
    for (const id of [FILL, CFILL]) {
      if (!m.getLayer(id) || !(id in baseOpacity)) continue;
      m.setPaintProperty(id, 'fill-opacity', st.k === 1 ? baseOpacity[id] : ['*', st.k, baseOpacity[id]]);
    }
  }
  function hookOpacity() {
    const orig = window.fullMapSetLEHOpacity;
    if (typeof orig !== 'function' || orig.__hsSk) return;
    const wrapped = function (val) {
      if (st.active) { const n = Number(val); if (Number.isFinite(n)) { st.k = Math.max(0, Math.min(1, 1 - n)); applyOpacity(map()); } return; }
      return orig.apply(this, arguments);
    };
    wrapped.__hsSk = true;
    window.fullMapSetLEHOpacity = wrapped;
  }
  const SK_BOUNDS = [[-110.1, 48.9], [-101.3, 60.1]];
  function fitSask(m, duration = 0) {
    const mobile = window.innerWidth <= 760;
    m.fitBounds(SK_BOUNDS, { padding: mobile ? { top: 120, bottom: Math.round(window.innerHeight * .45) + 70, left: 30, right: 30 } : { top: 90, bottom: 40, left: 40, right: Math.min(470, Math.max(380, window.innerWidth * .29)) + 40 }, duration });
  }
  function setActive(on) {
    hookOpacity();
    st.active = !!on && isSK();
    document.body.classList.toggle('hs-sk-gos', st.active);
    style();
    const p = panel();
    p.hidden = !st.active;
    const lg = document.getElementById('hsSkGosLegend');
    if (lg) lg.hidden = !st.active;
    if (st.active) {
      openPanel(true);
      render();
      loadClosures();
      const m = map();
      if (m) {
        if (!st.wmu) fitSask(m);
        if (m.isStyleLoaded()) paint(); else m.once('idle', paint);
        if (st.bound !== m) { st.bound = m; m.on('style.load', () => { if (st.active) { st.labelled = false; requestAnimationFrame(paint); } }); }
      }
    } else {
      toolbarSpecies(false);
      document.body.classList.remove('hs-sk-gos-closed');
      const r = document.getElementById('hsSkGosReopen'); if (r) r.hidden = true;
      unpaint();
    }
  }
  window.HSSKGOS = { get data() { return data; }, get draws() { return draws; }, load, setActive, isActive: () => st.active, select, selectZone: select, state: st, openPanel };
})();
