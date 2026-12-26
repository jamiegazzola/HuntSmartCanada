// Alberta general seasons on the Hunt Map (local preview).
// Layout and styles follow the BC research panel (bc-gos-research.css) so both provinces look the same.
// Data (loaded when the mode opens): window.HS_AB_GOS_URL, built by scripts/build-ab-gos.py from the 2026 Alberta Guide to
// Hunting Regulations (big game, game birds, special licences), the Wildlife Regulation Schedule 15 check
// (scripts/build-ab-lawcheck.py) and the Alberta resident harvest reports. Closed zones: window.HS_AB_GOS_CLOSURES; sheep & goat range: window.HS_AB_GOS_RANGE.
// Active when the Hunt Map is on Alberta and "General Open Seasons" is chosen; the draw layer is hidden meanwhile.
(function () {
  'use strict';
  if (!window.HS_AB_GOS_URL && !window.HS_AB_GOS) return;
  let data = window.HS_AB_GOS || null, loading = null;
  const SRC = 'hs-ab-gos-src', FILL = 'hs-ab-gos-fill', LINE = 'hs-ab-gos-line', SEL = 'hs-ab-gos-sel';
  const CSRC = 'hs-ab-closed-src', CFILL = 'hs-ab-closed-fill', CLINE = 'hs-ab-closed-line';
  const st = { active: false, open: true, edit: false, pairOpen: false, sp: '', cls: '', wmu: '', tab: 'seasons', compare: [], bound: null, handlers: null, layers: { closed: false, restricted: false }, range: false };
  let closures = null, closuresLoading = null;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = u => parseInt(u, 10);
  const byNum = (a, b) => num(a) - num(b);
  const map = () => (typeof fullMapInstance !== 'undefined' ? fullMapInstance : null);
  const isAB = () => typeof fullMapProvince !== 'undefined' && fullMapProvince === 'AB';
  const geo = () => (typeof AB_WMU_GEOJSON !== 'undefined' ? AB_WMU_GEOJSON : null);
  // Alberta's five regulation regions (same colours as maps.js abRegionColorExpression). Uses the map's helpers when they exist,
  // otherwise this copy, so the module also works on a maps.js without them.
  const AB_REGIONS = [['Prairie', '#d4b35d'], ['Parkland', '#619bcc'], ['Foothills', '#d3844b'], ['Mountain', '#9b82ce'], ['Northern Boreal', '#4eae94']];
  const regionColor = prop => (typeof abRegionColorExpression === 'function' ? abRegionColorExpression(prop)
    : ['match', ['match', ['to-string', ['get', prop]], '732', 1, ['728', '730', '936'], 2, '841', 5, ['floor', ['/', ['to-number', ['get', prop], 0], 100]]],
      ...AB_REGIONS.flatMap(([, c], i) => [i + 1, c]), '#727d82']);
  const regionLegend = () => (typeof abRegionLegendHTML === 'function' ? abRegionLegendHTML()
    : AB_REGIONS.map(([n, c]) => '<span><i style="background:' + c + '"></i>' + n + '</span>').join(''));
  const PDF = 'https://albertaregulations.ca/2026-Alberta-Hunting-Regulations.pdf';
  const link = (href, text) => '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(text) + '</a>';

  function load() {
    if (data) return Promise.resolve(data);
    if (!loading) loading = fetch(window.HS_AB_GOS_URL).then(r => { if (!r.ok) throw Error('Alberta season data unavailable'); return r.json(); })
      .then(d => { data = d; if (st.active) { render(); paint(); } return d; }).catch(e => { loading = null; throw e; });
    return loading;
  }
  function loadClosures() {
    if (closures || closuresLoading || !window.HS_AB_GOS_CLOSURES) return closuresLoading;
    closuresLoading = fetch(window.HS_AB_GOS_CLOSURES).then(r => r.json()).then(d => { closures = d; if (st.active) { paint(); render(); } }).catch(() => { closuresLoading = null; });
    return closuresLoading;
  }
  const closuresIn = wmu => (closures?.features || []).filter(f => f.properties.wmu === wmu || (f.properties.wmus || []).includes(wmu));

  // ---- data helpers ----
  const isBird = sp => (data.birds || []).includes(sp);
  const rowsFor = (sp, cls) => data.rows.filter(r => (!sp || r.species === sp) && (!cls || r.cls === cls) && (sp || !r.bird));
  const classes = sp => [...new Set(rowsFor(sp).map(r => r.cls))];
  const openSeason = r => r.seasons.some(s => !s.draw);
  const checks = (sp, wmu) => (data.lawcheck?.cards || []).filter(c => (!sp || c.species === sp) && (!wmu || c.unit === wmu) && (sp || !isBird(c.species) || wmu));
  function unitStatus(sp, cls) {
    const out = {};
    for (const r of rowsFor(sp, cls)) for (const u of r.units) {
      const s = openSeason(r) ? 'open' : 'draw';
      if (out[u] !== 'open') out[u] = s;
    }
    // Never hide a legal season: a law-only general season is shaded open (with the warning card).
    if (!cls) for (const c of checks(sp)) if (c.openGeneral && c.kind === 'law-only') out[c.unit] = 'open';
    return out;
  }
  const harvestFor = (sp, wmu) => data.harvest[sp + '|' + wmu] || [];
  // Averages use every reported year we have (2010 onward), not just the latest few.
  const recent = pts => { const r = pts.filter(p => p[1] != null); return r.length ? r.reduce((a, p) => a + p[1], 0) / r.length : null; };
  const recentSuccess = pts => { const r = pts.filter(p => p[2] != null); return r.length ? r.reduce((a, p) => a + p[2], 0) / r.length : null; };

  const yrSpan = pts => { const y = pts.filter(p => p[1] != null).map(p => p[0]); return y.length ? (y.length > 1 ? y[0] + '–' + String(y[y.length - 1]).slice(2) : String(y[0])) : ''; };
  const allYears = () => { let a = 1e9, b = 0; for (const k in data.harvest) for (const p of data.harvest[k]) if (p[1] != null) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); } return a + '–' + String(b).slice(2); };
  // ---- dates (season year Aug 1 2026 – July 31 2027) ----
  const MI = { Aug: 7, Sept: 8, Oct: 9, Nov: 10, Dec: 11, Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, June: 5, July: 6 };
  const T0 = Date.UTC(2026, 7, 1), SPAN = 365;
  const day = lbl => { const [m, d] = lbl.split(' '); const mi = MI[m]; return (Date.UTC(mi >= 7 ? 2026 : 2027, mi, +d) - T0) / 864e5; };
  const range = s => { const [a, b] = s.split(' – '); return [day(a), day(b.includes(' ') ? b : a.split(' ')[0] + ' ' + b) + 1]; };

  // ---- display helpers ----
  const short = s => s.replace(/Sept/g, 'Sep').replace(/June/g, 'Jun').replace(/July/g, 'Jul');
  const ends = d => { const [a, b = a] = d.split(' – '); return [a, b.includes(' ') ? b : a.split(' ')[0] + ' ' + b]; };
  const fmt = d => { const [a, b] = ends(d); return short(a) + (a === b ? '' : '–' + short(b)); };
  const daysOf = d => { const [a, b] = range(d); return b - a; };
  const zoneOf = wmu => (data?.rows.find(r => r.zone && r.units.includes(wmu)) || {}).zone || '';
  const lawUrl = page => data.lawcheck.law + (page ? '#page=' + page : '');
  const SHEEP = 'Bighorn Sheep';
  let range_ = null, rangeLoading = null;
  function loadRange() {
    if (range_ || rangeLoading || !window.HS_AB_GOS_RANGE) return rangeLoading;
    rangeLoading = fetch(window.HS_AB_GOS_RANGE).then(r => r.json()).then(d => { range_ = d; if (st.active) { paint(); render(); } }).catch(() => { rangeLoading = null; });
    return rangeLoading;
  }

  // ---- styles (values copied from the BC research panel so both provinces look the same) ----
  function style() {
    if (document.getElementById('hsAbGosStyle')) return;
    const css = document.createElement('style');
    css.id = 'hsAbGosStyle';
    css.textContent = `
body.hs-ab-gos #fullMapResultsDrawer{display:none!important}
@media (min-width:761px){html body.hs-ab-gos #mapPage #fullMapControlStack{right:calc(clamp(380px,29vw,470px) + 16px)!important;left:auto!important}
 html body.hs-ab-gos.hs-ab-gos-closed #mapPage #fullMapControlStack{right:16px!important}}
#hsAbGosPanel{--ag-accent:#a9d9ae;position:absolute;top:70px;right:0;bottom:14px;width:clamp(380px,29vw,470px);z-index:30;box-sizing:border-box;display:block;overflow-y:auto;overflow-x:hidden;background:#171d19;border:1px solid rgba(255,255,255,.12);border-right:0;border-radius:12px 0 0 12px;box-shadow:-18px 0 54px rgba(0,0,0,.5);color:#e4ece5;font-family:"DM Sans",sans-serif;font-size:14px;line-height:1.4;scrollbar-color:#425148 #171d19;scrollbar-width:thin;transition:transform .22s,visibility 0s}
#hsAbGosPanel[hidden],#hsAbGosPanel [hidden]{display:none!important}
#hsAbGosPanel.is-closed{transform:translateX(105%);visibility:hidden;transition:transform .22s,visibility 0s linear .22s}
#hsAbGosPanel *{box-sizing:border-box}
#hsAbGosPanel button,#hsAbGosPanel select{font-family:inherit}
#hsAbGosPanel a{color:var(--ag-accent)}
#hsAbGosReopen{position:absolute;top:70px;right:0;z-index:30;border:1px solid rgba(255,255,255,.12);border-right:0;border-radius:10px 0 0 10px;background:#171d19;color:#cbead0;font:600 13px "DM Sans",sans-serif;padding:11px 14px;cursor:pointer;box-shadow:-8px 0 24px rgba(0,0,0,.4)}
#hsAbGosReopen[hidden]{display:none}
#hsAbGosPanel .ag-grip{display:none}
#hsAbGosPanel .ag-header{padding:12px 15px 3px}
#hsAbGosPanel .ag-heading{display:flex;align-items:center;gap:10px;margin-bottom:6px}
#hsAbGosPanel .ag-heading>div{margin-right:auto;min-width:0}
#hsAbGosPanel .ag-heading small{display:block;font-size:12px;margin:0 0 4px;color:var(--ag-accent)}
#hsAbGosPanel .ag-heading strong{display:block;font-size:22px;letter-spacing:-.025em;color:#eff4ef;line-height:1.2}
#hsAbGosPanel .ag-back{font-size:13px;color:var(--ag-accent);border:0;background:none;min-height:40px;margin:0;padding:2px 0;cursor:pointer;white-space:nowrap}
#hsAbGosPanel .ag-icon{background:transparent;border:1px solid #435047;border-radius:7px;color:#bcc9bf;width:40px;height:40px;cursor:pointer;font-size:19px;flex:none}
#hsAbGosPanel .ag-edit{display:block;width:100%;font-size:13px;color:#bde1c3;background:#202c23;border:1px solid #405747;border-radius:7px;padding:6px 9px;min-height:36px;cursor:pointer;margin:0 0 10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hsAbGosPanel .ag-edit[aria-expanded=true]{border-color:#8ac996}
#hsAbGosPanel .ag-filters{display:grid;gap:8px;margin:0 0 12px}
#hsAbGosPanel .ag-filters[hidden]{display:none}
#hsAbGosPanel .ag-pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}
#hsAbGosPanel .ag-field{display:grid;gap:3px;min-width:0;font-size:12px;font-weight:650;color:#b7c5bb}
#hsAbGosPanel .ag-field select{color:#e0e9e1;min-height:41px;width:100%;min-width:0;border:1px solid #3c5042;border-radius:7px;background:#222b24;padding:6px 8px;font-size:14px;font-weight:650;color-scheme:dark;text-overflow:ellipsis}
#hsAbGosPanel .ag-field select:disabled{opacity:.55}
#hsAbGosPanel .ag-tabs{position:sticky;top:0;z-index:8;display:grid;grid-template-columns:repeat(3,1fr);background:#171d19;border-bottom:1px solid #3a493e;padding:0 15px}
#hsAbGosPanel .ag-tabs button{min-height:43px;font-size:14px;font-weight:650;border:0;border-bottom:2px solid transparent;background:none;color:#a8b6ac;cursor:pointer;padding:5px 3px}
#hsAbGosPanel .ag-tabs button[aria-selected=true]{color:#bee7c3;border-bottom-color:#8ac996}
#hsAbGosPanel .ag-body{padding:15px;display:grid;gap:10px;grid-template-columns:minmax(0,1fr)}
#hsAbGosPanel .ag-section-title{display:flex;justify-content:space-between;align-items:center;gap:5px;font-size:14px;margin-top:4px}
#hsAbGosPanel .ag-section-title strong{font-size:16px;color:#e4eee5}
#hsAbGosPanel .ag-section-title small{font-size:12px;color:#a9b9ad;white-space:nowrap}
#hsAbGosPanel .ag-section-title small.is-warn{color:#ffd27a}
#hsAbGosPanel .ag-note,#hsAbGosPanel .ag-empty{margin:0;font-size:12px;line-height:1.45;color:#b7c5bb}
#hsAbGosPanel .ag-note{border-left:2px solid #556e58;padding-left:9px}
#hsAbGosPanel .ag-empty{padding:14px;border:1px dashed #46564a;border-radius:8px}
#hsAbGosPanel .ag-empty b{color:#e4eee5}
#hsAbGosPanel .ag-season{display:block;border:1px solid #394c3e;background:#202923;border-radius:9px;min-width:0}
#hsAbGosPanel .ag-season summary{display:grid;gap:6px;cursor:pointer;padding:12px;list-style:none;min-height:44px}
#hsAbGosPanel .ag-season summary::-webkit-details-marker{display:none}
#hsAbGosPanel .ag-season-title,#hsAbGosPanel .ag-season-meta,#hsAbGosPanel .ag-total{display:flex;align-items:center;justify-content:space-between;gap:7px;min-width:0}
#hsAbGosPanel .ag-season-title strong{font-size:14px;line-height:1.3;color:#e4eee5}
#hsAbGosPanel .ag-season-date{font-size:22px;font-weight:750;letter-spacing:-.025em;color:#e4eee5;line-height:1.25}
#hsAbGosPanel .ag-season-meta{font-size:12px;color:#b7c5bb}
#hsAbGosPanel .ag-season-meta span:last-child{color:var(--ag-accent);white-space:nowrap}
#hsAbGosPanel .ag-season-meta span:last-child:after{content:" ＋"}
#hsAbGosPanel .ag-season[open] .ag-season-meta span:last-child:after{content:" −"}
#hsAbGosPanel .ag-season-area{font-size:12px;color:#ffd27a}
#hsAbGosPanel .ag-method{font-size:11px;font-weight:650;line-height:1.3;border:1px solid #46574c;border-radius:4px;padding:3px 5px;color:#aab7ad;text-align:right;max-width:52%;flex:none}
#hsAbGosPanel .ag-method.bow{color:#dfc68e;background:#a88d4d12;border-color:#766542}
#hsAbGosPanel .ag-method.any{color:#a6d3af;background:#598c6612;border-color:#557b60}
#hsAbGosPanel .ag-method.draw{color:#c9d4ff;background:#4f6ee01a;border-color:#4c5b93}
#hsAbGosPanel .ag-method.warn{color:#2a1c02;background:#f0a52a;border-color:#f0a52a}
#hsAbGosPanel .ag-ref{border-top:1px solid #405347;padding:12px;overflow-wrap:anywhere;font-size:12px;line-height:1.45;color:#b7c5bb}
#hsAbGosPanel .ag-ref b{color:#dfe9e0}
#hsAbGosPanel .ag-ref p{margin:6px 0 0}
#hsAbGosPanel .ag-total{font-size:12px;color:#b7c5bb;padding:3px 0}
#hsAbGosPanel .ag-total strong{font-size:18px;color:#acd2b4}
#hsAbGosPanel .ag-next{background:#253d2d;border:1px solid #486852;color:#cbead0;border-radius:7px;min-height:44px;font-size:14px;cursor:pointer;width:100%}
#hsAbGosPanel .ag-next:hover,#hsAbGosPanel .ag-choice:hover,#hsAbGosPanel .ag-season summary:hover{background:#304537}
#hsAbGosPanel .ag-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
#hsAbGosPanel .ag-choice{display:flex;justify-content:space-between;align-items:center;gap:3px;min-height:44px;text-align:left;background:#202a23;color:#dbe7de;border:1px solid #3a4b3e;border-radius:6px;padding:7px 9px;cursor:pointer;font-size:13px}
#hsAbGosPanel .ag-choice:after{content:"›";color:#a9b9ad;font-size:16px}
#hsAbGosPanel .ag-units{display:grid;grid-template-columns:repeat(auto-fill,minmax(58px,1fr));gap:6px}
#hsAbGosPanel .ag-units button{min-height:36px;background:#202a23;color:#dbe7de;border:1px solid #3a4b3e;border-radius:6px;padding:6px 4px;cursor:pointer;font-size:13px;font-weight:650}
#hsAbGosPanel .ag-units button:hover{background:#304537}
#hsAbGosPanel .ag-units button.is-draw{color:#c9d4ff;border-color:#4c5b93}
#hsAbGosPanel .ag-units button.is-check{color:#ffe2a6;border-color:#c98a1e;background:#3a2b0f}
#hsAbGosPanel .ag-legend{display:none;gap:7px 12px;flex-wrap:wrap;font-size:11px;color:#b7c5bb}
#hsAbGosPanel .ag-legend span,#hsAbGosLegend span{display:inline-flex;align-items:center;gap:5px}
#hsAbGosPanel .ag-legend i,#hsAbGosLegend i{width:16px;height:9px;display:inline-block;border-radius:2px}
#hsAbGosLegend{position:absolute;z-index:20;left:104px;bottom:10px;display:flex;gap:9px;flex-wrap:wrap;padding:8px 10px;border-radius:9px;background:rgba(13,15,16,.88);border:1px solid rgba(255,255,255,.12);font:11px "DM Sans",sans-serif;color:rgba(200,205,210,.8);max-width:calc(100% - clamp(380px,29vw,470px) - 200px)}
#hsAbGosLegend[hidden]{display:none}
#hsAbGosPanel .ag-dist{display:grid;gap:6px;border:1px solid #405347;border-radius:8px;padding:8px 10px;background:rgba(255,255,255,.025);color:#e5eee6}
#hsAbGosPanel .ag-dist label{display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;min-height:38px}
#hsAbGosPanel .ag-dist label>span{display:grid;gap:4px;min-width:0}
#hsAbGosPanel .ag-dist strong{font-size:13px}
#hsAbGosPanel .ag-dist small{font-size:11px;color:#b4c4bd;line-height:1.4}
#hsAbGosPanel .ag-dist input,#hsAbGosPanel .ag-rtoggle input{height:19px;width:19px;flex:none;accent-color:#74b888;cursor:pointer}
#hsAbGosPanel .ag-chk{display:grid;gap:8px;padding:11px 12px;border:1px solid #c98a1e;border-left:5px solid #f0a52a;border-radius:9px;background:#3a2b0f;color:#f6e6c4}
#hsAbGosPanel .ag-chk-top{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}
#hsAbGosPanel .ag-chk-top b{font-size:15px;color:#fff3d6}
#hsAbGosPanel .ag-chk-top small{display:block;margin-top:2px;color:#f2cf8a;font-size:12px}
#hsAbGosPanel .ag-badge{flex:none;padding:3px 8px;border-radius:999px;background:#f0a52a;color:#2a1c02;font-weight:700;font-size:11px;white-space:nowrap}
#hsAbGosPanel .ag-chk-row{display:grid;grid-template-columns:minmax(130px,auto) 1fr;gap:8px;font-size:13px}
#hsAbGosPanel .ag-chk-row b{color:#f2cf8a;font-weight:600}
#hsAbGosPanel .ag-chk-row span{color:#fff3d6;font-weight:600}
#hsAbGosPanel .ag-chk-warn{margin:0;padding:8px 9px;border-radius:7px;background:#4d3711;color:#ffe2a6;font-size:12.5px;line-height:1.4}
#hsAbGosPanel .ag-chk-why{margin:0;color:#fff3d6;font-size:12.5px;line-height:1.45}
#hsAbGosPanel .ag-chk-why b{color:#ffd27a}
#hsAbGosPanel .ag-chk-links{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:12.5px}
#hsAbGosPanel .ag-chk-links a{color:#ffd27a;text-decoration:underline}
#hsAbGosPanel .ag-rgroup{display:grid;gap:7px}
#hsAbGosPanel .ag-rwarn{margin:0;color:#b9c9bd;font-size:12px;line-height:1.4}
#hsAbGosPanel .ag-rcard{display:grid;gap:8px;border:1px solid #394c3e;background:#202923;border-radius:9px;padding:10px 12px}
#hsAbGosPanel .ag-rhead{display:flex;gap:9px;align-items:center}
#hsAbGosPanel .ag-rhead>div{flex:1;min-width:0;display:grid;gap:3px}
#hsAbGosPanel .ag-rhead strong{color:#e5eee6;font-size:13px}
#hsAbGosPanel .ag-rhead>div>span{font-size:11.5px;color:#a9b9ad;line-height:1.4}
#hsAbGosPanel .ag-rhead a{font-size:12px}
#hsAbGosPanel .ag-swatch{width:11px;height:11px;border-radius:3px;flex:none}
#hsAbGosPanel .ag-swatch.closed{background:#e45762}
#hsAbGosPanel .ag-swatch.restricted{background:#e9aa4f}
#hsAbGosPanel .ag-swatch.note{background:#8fa9c9}
#hsAbGosPanel .ag-rtoggle{display:grid;place-items:center;min-width:32px;min-height:32px;cursor:pointer}
#hsAbGosPanel details.ag-more>summary,#hsAbGosPanel details.ag-pairs>summary{display:flex;align-items:center;justify-content:space-between;list-style:none;cursor:pointer;min-height:42px;font-weight:650;color:#bce1c5;gap:8px;font-size:13px}
#hsAbGosPanel details.ag-more>summary::-webkit-details-marker,#hsAbGosPanel details.ag-pairs>summary::-webkit-details-marker{display:none}
#hsAbGosPanel details.ag-more>summary:after,#hsAbGosPanel details.ag-pairs>summary:after{content:'+';font-size:18px;font-weight:400}
#hsAbGosPanel details.ag-more[open]>summary:after,#hsAbGosPanel details.ag-pairs[open]>summary:after{content:'−'}
#hsAbGosPanel details.ag-more>div{display:grid;gap:7px;padding-bottom:4px}
#hsAbGosPanel details.ag-pairs{border-block:1px solid #35443b;padding:0 2px}
#hsAbGosPanel .ag-compare{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;color:#dce7de;margin:2px 0 8px}
#hsAbGosPanel .ag-compare select{flex:1;background:#242f28;color:#edf4ee;font-size:15px;padding:6px 10px;min-height:40px;border:1px solid #506455;border-radius:7px;color-scheme:dark}
#hsAbGosPanel .ag-compare button,#hsAbGosPanel .ag-chip{border:1px solid #486852;background:#253d2d;color:#cbead0;border-radius:7px;min-height:40px;padding:6px 12px;font-size:13px;cursor:pointer}
#hsAbGosPanel .ag-chip{min-height:24px;padding:0 6px;margin-left:4px;font-size:12px}
#hsAbGosPanel table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;font-size:13px;margin:0 0 8px}
#hsAbGosPanel td,#hsAbGosPanel th{padding:8px 4px;border-bottom:1px solid #334137;text-align:right;color:#dce7de}
#hsAbGosPanel th{color:#b3c2b7;font-weight:600}
#hsAbGosPanel tr>:first-child{text-align:left}
#hsAbGosPanel th small{font-weight:400;color:#8fa196}
#hsAbGosPanel .ag-box{border:1px solid #394c3e;background:#202923;border-radius:9px;padding:12px;display:grid;gap:8px}
#hsAbGosPanel .ag-box .ag-legend{display:flex}
#hsAbGosPanel .ag-tl-head{display:flex;justify-content:space-between;align-items:flex-end;gap:10px}
#hsAbGosPanel .ag-tl-head span{display:block;font-size:14px;color:#dfe9e0}
#hsAbGosPanel .ag-tl-head b{display:block;font-size:24px;font-weight:750;letter-spacing:-.02em;color:#dcb877;line-height:1.2}
#hsAbGosPanel .ag-tl-head small{display:block;font-size:12px;color:#a9b9ad;margin-top:2px}
#hsAbGosPanel .ag-tl-head .r{text-align:right;flex:none}
#hsAbGosPanel .ag-tl-head .r b{color:#acd2b4}
#hsAbGosPanel .ag-tl{padding:12px 12px 8px;gap:0}
#hsAbGosPanel .ag-tl-body{position:relative;display:grid;gap:3px;padding-top:16px}
#hsAbGosPanel .ag-tl-grid{position:absolute;top:16px;bottom:0;width:1px;background:#2f3b33}
#hsAbGosPanel .ag-tl-today{position:absolute;top:0;bottom:0;width:0;border-left:2px dashed #e9edf0;z-index:2}
#hsAbGosPanel .ag-tl-today span{position:absolute;top:0;left:4px;font-size:10px;font-weight:700;color:#e9edf0;white-space:nowrap}
#hsAbGosPanel .ag-tl-label{position:relative;z-index:1;font-size:12.5px;font-weight:650;color:#e4eee5;margin-top:6px;line-height:1.3}
#hsAbGosPanel .ag-tl-label small{display:block;font-size:11px;font-weight:400;color:#a9b9ad}
#hsAbGosPanel .ag-tl-lane{position:relative;height:24px;background:#151c17;border-radius:5px}
#hsAbGosPanel .ag-tl-bar{position:absolute;top:2px;bottom:2px;border-radius:4px;overflow:hidden;min-width:3px;z-index:1}
#hsAbGosPanel .ag-tl-bar em{display:block;font-style:normal;font-size:10.5px;font-weight:700;color:#0c120e;line-height:20px;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hsAbGosPanel .ag-tl-axis{position:relative;height:18px;margin-top:6px;font-size:10.5px;color:#9fb0a6}
#hsAbGosPanel .ag-tl-axis span{position:absolute;top:0;transform:translateX(-50%);white-space:nowrap}
#hsAbGosPanel .ag-tl-axis span:first-child{transform:none}
#hsAbGosPanel .ag-tl-legend{display:flex!important}
#hsAbGosPanel .ag-today-key{background:none!important;border-left:2px dashed #e9edf0;width:2px!important;height:12px!important;border-radius:0!important}
#hsAbGosPanel .ag-tl-key{display:grid;gap:8px}
#hsAbGosPanel .ag-tl-key div{display:flex;gap:9px;align-items:flex-start;font-size:13px;color:#dfe9e0}
#hsAbGosPanel .ag-tl-key i{width:11px;height:11px;border-radius:3px;flex:none;margin-top:4px}
#hsAbGosPanel .ag-tl-key small{font-size:11.5px;color:#a9b9ad}
#hsAbGosPanel .ag-bars{display:flex;align-items:flex-end;gap:3px;height:96px;border-bottom:1px solid #3a4b3e}
#hsAbGosPanel .ag-bars i{flex:1;background:#4f9e66;border-radius:3px 3px 0 0;min-height:1px}
#hsAbGosPanel .ag-bars i:last-child{background:#8ac996}
#hsAbGosPanel .ag-bars i.is-null{background:repeating-linear-gradient(45deg,#2b3632 0 3px,transparent 3px 6px)}
#hsAbGosPanel .ag-bars-x{display:flex;justify-content:space-between;font-size:10.5px;color:#8a9a92}
#hsAbGosPanel .ag-stat{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
#hsAbGosPanel .ag-stat div{display:grid;gap:2px}
#hsAbGosPanel .ag-stat b{font-size:18px;color:#acd2b4}
#hsAbGosPanel .ag-stat span{font-size:11px;color:#a9b9ad}
#hsAbGosPanel footer{font-size:11px;color:#92a398;border-top:1px solid #334239;padding-top:8px;line-height:1.45}
@media (max-width:760px){
html body.hs-ab-gos #fullMapControlStack,html body.hs-ab-gos #hsBrCluster.hs-br-cluster,html body.hs-ab-gos #hsBrCluster .hs-zoom-grp .hs-bb,html body.hs-ab-gos #fullMapMap3DToggleBtn{display:none!important;visibility:hidden!important}
html body.hs-ab-gos .hs-map-current,html body.hs-ab-gos .hs-map-crosslink,html body.hs-ab-gos .hs-map-switch{display:none!important}
#hsAbGosLegend{display:none!important}
#hsAbGosPanel{--ag-h:45dvh;top:auto;left:8px;right:8px;bottom:68px;width:auto;height:min(var(--ag-h),calc(100dvh - 190px));border:1px solid rgba(255,255,255,.12);border-radius:14px;box-shadow:0 -10px 34px rgba(0,0,0,.5);transition:height .22s}
#hsAbGosPanel[data-snap=full]{--ag-h:90dvh}
#hsAbGosPanel[data-snap=peek]{--ag-h:104px;overflow:hidden}
#hsAbGosPanel.is-closed{transform:none;visibility:visible}
#hsAbGosPanel .ag-grip{position:sticky;top:0;z-index:25;display:flex;align-items:center;justify-content:center;gap:10px;width:100%;height:44px;border:0;border-bottom:1px solid #2d3a31;background:#1a231e;color:#bad1bf;font-weight:600;font-size:12px;cursor:ns-resize;touch-action:none;user-select:none}
#hsAbGosPanel .ag-grip:before{content:'';height:4px;width:38px;background:#7c9081;border-radius:6px}
#hsAbGosPanel .ag-tabs{top:44px}
#hsAbGosPanel .ag-header{padding:9px 12px 0}
#hsAbGosPanel .ag-heading strong{font-size:19px}
#hsAbGosPanel .ag-icon{width:44px;height:44px}
#hsAbGosPanel .ag-field select{font-size:16px;min-height:44px}
#hsAbGosPanel .ag-tabs button{min-height:44px}
#hsAbGosPanel .ag-body{padding:12px}
#hsAbGosPanel .ag-legend{display:flex}
#hsAbGosPanel .ag-chk-row{grid-template-columns:1fr;gap:2px}
#hsAbGosReopen{display:none!important}
}
`;
    document.head.appendChild(css);
  }

  // ---- panel ----
  function panel() {
    let p = document.getElementById('hsAbGosPanel');
    if (p) return p;
    const host = document.getElementById('mapPage') || document.body;
    p = document.createElement('aside');
    p.id = 'hsAbGosPanel';
    p.dataset.snap = 'half';
    p.setAttribute('aria-label', 'Alberta general seasons');
    p.innerHTML = '<button type="button" class="ag-grip" aria-label="Resize panel">Expand</button>' +
      '<header class="ag-header"><div class="ag-heading"><div><small id="hsAbGosKicker">Alberta · GOS</small><strong id="hsAbGosTitle">Alberta</strong></div>' +
      '<button type="button" class="ag-back" data-ag-back hidden></button><button type="button" class="ag-icon" data-ag-close aria-label="Close panel">×</button></div>' +
      '<button type="button" class="ag-edit" data-ag-edit aria-expanded="false" hidden></button>' +
      '<div class="ag-filters" id="hsAbGosFilters"><div class="ag-pair"><label class="ag-field"><span>Species</span><select id="hsAbGosSp"></select></label>' +
      '<label class="ag-field"><span>Class</span><select id="hsAbGosCls"></select></label></div>' +
      '<label class="ag-field"><span>WMU</span><select id="hsAbGosWmu"></select></label></div></header>' +
      '<div class="ag-tabs" role="tablist">' + ['seasons', 'harvest', 'timing'].map(t => '<button type="button" role="tab" data-ag-tab="' + t + '">' + t[0].toUpperCase() + t.slice(1) + '</button>').join('') + '</div>' +
      '<div class="ag-body" id="hsAbGosBody"></div>';
    host.appendChild(p);
    const reopen = document.createElement('button');
    reopen.id = 'hsAbGosReopen'; reopen.type = 'button'; reopen.hidden = true; reopen.textContent = '‹ Seasons';
    reopen.addEventListener('click', () => openPanel(true));
    host.appendChild(reopen);
    const legend = document.createElement('div');
    legend.id = 'hsAbGosLegend';
    host.appendChild(legend);
    p.querySelector('#hsAbGosSp').addEventListener('change', e => { st.sp = e.target.value; st.cls = ''; st.edit = false; if (st.sp !== SHEEP) st.range = false; render(); paint(); });
    p.querySelector('#hsAbGosCls').addEventListener('change', e => { st.cls = e.target.value; render(); paint(); });
    p.querySelector('#hsAbGosWmu').addEventListener('change', e => select(e.target.value, true));
    p.addEventListener('change', e => {
      const lay = e.target.closest('[data-ag-layer]');
      if (lay) { st.layers[lay.dataset.agLayer] = lay.checked; paint(); render(); return; }
      if (e.target.closest('[data-ag-range]')) { st.range = e.target.checked; loadRange(); paint(); render(); }
    });
    p.addEventListener('click', e => {
      if (e.target.closest('.ag-grip')) { snap(p.dataset.snap === 'half' ? 'full' : p.dataset.snap === 'full' ? 'peek' : 'half'); return; }
      const t = e.target.closest('[data-ag-tab]');
      if (t) { st.tab = t.dataset.agTab; render(); p.scrollTop = Math.min(p.scrollTop, p.querySelector('.ag-tabs').offsetTop); return; }
      if (e.target.closest('[data-ag-edit]')) { st.edit = !st.edit; render(); return; }
      if (e.target.closest('[data-ag-close]')) { openPanel(false); return; }
      const sp = e.target.closest('[data-ag-sp]');
      if (sp) { e.preventDefault(); st.sp = sp.dataset.agSp; st.cls = ''; if (st.sp !== SHEEP) st.range = false; render(); paint(); return; }
      const rm = e.target.closest('[data-ag-uncompare]');
      if (rm) { st.compare = st.compare.filter(u => u !== rm.dataset.agUncompare); render(); return; }
      if (e.target.closest('[data-ag-compare-add]')) { addCompare(); return; }
      const b = e.target.closest('[data-ag-wmu]');
      if (b) { e.preventDefault(); select(b.dataset.agWmu, true); return; }
      if (e.target.closest('[data-ag-back]')) { if (st.wmu) select('', false); else { st.sp = ''; st.cls = ''; st.range = false; render(); paint(); } }
    });
    p.addEventListener('toggle', e => { if (e.target.matches('details.ag-pairs')) st.pairOpen = e.target.open; }, true);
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
    if (mobile) { snap(on ? 'half' : 'peek'); p.classList.remove('is-closed'); document.getElementById('hsAbGosReopen').hidden = true; return; }
    p.classList.toggle('is-closed', !on);
    document.body.classList.toggle('hs-ab-gos-closed', !on && st.active);
    document.getElementById('hsAbGosReopen').hidden = on || !st.active;
  }
  function addCompare() {
    const i = document.getElementById('hsAbGosCompareIn');
    const v = String(i?.value || '').replace(/\D/g, '');
    if (v && data.wmus.includes(v) && v !== st.wmu && !st.compare.includes(v)) st.compare = [...st.compare, v].slice(-3);
    st.pairOpen = true;
    render();
  }

  // ---- seasons tab ----
  const METHOD = s => s.draw ? ['draw', s.kind === 'archery' ? 'Archery · draw' : 'Draw licence'] : s.kind === 'archery' ? ['bow', 'Archery only'] : ['any', 'General'];
  function partial(r) {
    return /\(/.test(r.unitsText) ? (r.unitsText.match(/\(([^)]*)\)/g) || []).filter(x => !/^\(\d/.test(x)).map(x => x.slice(1, -1)) : [];
  }
  function seasonCard(r, s, d, wmu) {
    const [m, label] = METHOD(s);
    const notes = [...new Set([...(r.notes || []), ...((r.unitNotes || {})[wmu] || []), ...partial(r)])];
    const title = r.bird ? r.species : r.cls;
    const ref = '<div class="ag-ref"><b>' + (r.bird ? 'Limit · ' + esc(r.cls) : 'Season · ' + esc(s.draw ? 'Special licence (draw) only' : s.kind === 'archery' ? 'Archery only (bow and arrow)' : 'General licence')) + '</b>' +
      (s.note ? '<p>' + esc(s.note) + '</p>' : '') + notes.map(n => '<p>' + esc(n) + '</p>').join('') +
      '<p>Listed for WMUs · ' + esc(r.unitsText) + '</p>' +
      '<p>' + link(PDF + '#page=' + r.page, '2026 Alberta Guide · PDF p. ' + r.page + ' ↗') + ' · ' + link(lawUrl(), 'Wildlife Regulation, Schedule 15 ↗') + '</p></div>';
    return '<details class="ag-season"><summary><span class="ag-season-title"><strong>' + esc(title) + '</strong><span class="ag-method ' + m + '">' + esc(label) + '</span></span>' +
      '<span class="ag-season-date">' + esc(fmt(d)) + '</span>' +
      (s.note && /only|Wed/.test(s.note) ? '<span class="ag-season-area">' + esc(s.note) + '</span>' : '') +
      '<span class="ag-season-meta"><span>' + daysOf(d) + ' days</span><span>Limits &amp; source</span></span></summary>' + ref + '</details>';
  }
  function distinctDays(list) {
    const on = new Set();
    for (const r of list) for (const s of r.seasons) if (!s.draw) for (const d of s.dates) { const [a, b] = range(d); for (let i = a; i < b; i++) on.add(i); }
    return on.size;
  }
  function checkCard(c) {
    const lc = data.lawcheck;
    return '<div class="ag-chk"><div class="ag-chk-top"><div><b>⚠ ' + esc(c.species) + '</b>' + (c.cls ? '<small>' + esc(c.cls[0].toUpperCase() + c.cls.slice(1)) + ' · WMU ' + esc(c.unit) + '</small>' : '<small>WMU ' + esc(c.unit) + '</small>') + '</div><span class="ag-badge">⚠ Rules don\'t match</span></div>' +
      '<div class="ag-chk-row"><b>Hunting booklet says</b><span>' + esc(c.guide) + '</span></div>' +
      '<div class="ag-chk-row"><b>The law says</b><span>' + esc(c.law) + '</span></div>' +
      '<p class="ag-chk-warn">⚠ The 2026 Alberta guide and the Wildlife Regulation (the copy we could get is current to ' + esc(lc.lawCurrentTo) + ') do not agree on this season. The law may have been changed for 2026 after that date, or the guide may be wrong. Confirm with Alberta Fish and Wildlife before hunting.</p>' +
      '<p class="ag-chk-why"><b>Why:</b> ' + esc(c.why) + '</p>' +
      '<div class="ag-chk-links">' + (c.guidePage ? link(PDF + '#page=' + c.guidePage, 'Guide PDF · page ' + c.guidePage + ' ↗') : '') +
      link(lawUrl(c.lawPage), 'Wildlife Regulation · Schedule 15' + (c.lawPage ? ' (PDF page ' + c.lawPage + ')' : '') + ' ↗') + '</div></div>';
  }
  function areaNotes(wmu) {
    const bird = st.sp && isBird(st.sp);
    return (data.areaNotes || []).filter(n => n.units.includes(wmu) && (n.scope === 'all' || !st.sp || (n.scope === 'birds') === bird));
  }
  const isClosed = p => p.label === 'No hunting';
  function layerToggles(list) {
    const n = list ? [list.filter(f => isClosed(f.properties)).length, list.filter(f => !isClosed(f.properties)).length] : null;
    const row = (key, cls, title, sub, count) => '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch ' + cls + '"></span><div><strong>' + title + '</strong><span>' + sub + (count == null ? '' : ' · ' + count + ' in this WMU') + '</span></div>' +
      '<label class="ag-rtoggle"><input type="checkbox" data-ag-layer="' + key + '"' + (st.layers[key] ? ' checked' : '') + ' aria-label="Show ' + title + ' on the map"></label></div></div>';
    return row('closed', 'closed', 'No hunting', 'National and provincial parks, ecological reserves, wilderness areas, closed WMUs', n && n[0]) +
      row('restricted', 'restricted', 'Restricted', 'Only some seasons allowed (e.g. Cypress Hills, CFB Wainwright)', n && n[1]);
  }
  function closedMarkup(wmu) {
    const notes = areaNotes(wmu);
    if (!closures) loadClosures();
    const list = closures ? closuresIn(wmu) : [];
    const shown = st.layers.closed + st.layers.restricted;
    const cards = notes.map(n => '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch note"></span><div><strong>Restricted area</strong><span>' + esc(n.text) + '</span>' + link(n.url, '2026 Alberta Guide ↗') + '</div></div></div>').join('') +
      list.map(f => { const p = f.properties;
        return '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch ' + (isClosed(p) ? 'closed' : 'restricted') + '"></span><div><strong>' + esc(p.title) + '</strong><span>' + esc(p.label) + ' · ' + esc(p.detail) + '</span>' + link(p.guide, '2026 Alberta Guide ↗') + '</div></div></div>'; }).join('');
    return '<section class="ag-rgroup"><div class="ag-section-title"><strong>Closed &amp; restricted areas</strong><small>' + (closures ? (list.length + notes.length) + ' in WMU ' + esc(wmu) : 'Loading…') + '</small></div>' +
      '<p class="ag-rwarn">Map layers. The rules apply even when a layer is hidden. Road corridor sanctuaries and goat areas are not drawn; check the guide.</p>' +
      layerToggles(closures ? list : null) +
      (cards ? '<details class="ag-more"' + (list.length + notes.length <= 4 ? ' open' : '') + '><summary>Areas in WMU ' + esc(wmu) + ' (' + (list.length + notes.length) + ')</summary><div>' + cards + '</div></details>'
        : closures ? '<p class="ag-empty">No park, protected area or closed-area boundary in WMU ' + esc(wmu) + ' on this map.</p>' : '') +
      (shown ? '' : '') + '</section>';
  }
  function distCard() {
    if (st.sp !== SHEEP) return '';
    const share = range_?.wmuShare?.[st.wmu];
    const sub = 'Bighorn sheep &amp; mountain goat range · Government of Alberta · 800 m buffer' +
      (st.wmu && range_ ? '<br>' + (share ? share + '% of WMU ' + esc(st.wmu) + ' is inside the mapped range' : 'WMU ' + esc(st.wmu) + ' is outside the mapped range') : '');
    return '<section class="ag-dist"><label><span><strong>Species distribution</strong><small>' + sub + '</small></span><input type="checkbox" data-ag-range' + (st.range ? ' checked' : '') + ' aria-label="Show sheep and goat range"></label>' +
      (st.range ? '<small>Where sheep and goats live (all seasons), from collar tracking, aerial surveys and habitat models. It is not a hunting boundary. ' + link('https://open.alberta.ca/opendata/34e64d28-41be-46b0-a3b7-0de5c1bddfa8', 'Source ↗') + '</small>' : '') + '</section>';
  }
  function compareMarkup() {
    const units = [st.wmu, ...st.compare];
    const sps = st.sp ? [st.sp] : data.species;
    let table = '';
    if (st.compare.length) {
      const status = unitStatus(st.sp, st.cls);
      const rowsHtml = [
        ['Open seasons', u => st.sp ? (status[u] === 'open' ? 'Open' : status[u] === 'draw' ? 'Draw only' : '—') : data.species.filter(x => unitStatus(x)[u] === 'open').length + ' species'],
        ['Harvest / yr<br><small>avg ' + allYears() + '</small>', u => { const v = sps.map(x => recent(harvestFor(x, u))).filter(v => v != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0)) : '—'; }],
        ['Success<br><small>avg ' + allYears() + '</small>', u => { if (!st.sp) return '—'; const v = recentSuccess(harvestFor(st.sp, u)); return v == null ? '—' : Math.round(v) + '%'; }],
        ['Closed areas', u => closures ? closuresIn(u).length : '…'],
        ['Rules to check', u => checks(st.sp, u).length || '—'],
      ].map(([h, f]) => '<tr><th>' + h + '</th>' + units.map(u => '<td>' + f(u) + '</td>').join('') + '</tr>').join('');
      table = '<table><tr><th></th>' + units.map(u => '<th>' + esc(u) + (u === st.wmu ? '' : '<button type="button" class="ag-chip" data-ag-uncompare="' + u + '" aria-label="Remove ' + u + '">×</button>') + '</th>').join('') + '</tr>' + rowsHtml + '</table>';
    }
    const opts = data.wmus.filter(u => u !== st.wmu && !st.compare.includes(u)).map(u => '<option value="' + u + '">' + u + '</option>').join('');
    return '<details class="ag-pairs"' + (st.pairOpen || st.compare.length ? ' open' : '') + '><summary>Compare WMUs</summary>' + table +
      '<div class="ag-compare"><span>Compare ' + esc(st.wmu) + ' with</span><select id="hsAbGosCompareIn" aria-label="WMU to compare"><option value="">Choose…</option>' + opts + '</select><button type="button" data-ag-compare-add>Add</button></div></details>';
  }
  const LEGEND = () => (st.sp ? '<span><i style="background:#32b66b"></i>Open</span><span><i style="background:#4f6ee0"></i>Draw licence only</span>' : regionLegend()) +
    (st.layers.closed ? '<span><i style="background:#e45762"></i>No hunting</span>' : '') + (st.layers.restricted ? '<span><i style="background:#e9aa4f"></i>Restricted</span>' : '') +
    (st.range && st.sp === SHEEP ? '<span><i style="background:#c9a2ff"></i>Sheep &amp; goat range</span>' : '');
  const footer = () => '<footer>Seasons from the ' + link(PDF, '2026 Alberta Guide to Hunting Regulations') + ', checked against the ' + link(data.lawcheck.law, 'Wildlife Regulation, Schedule 15') +
    ' (copy current to ' + esc(data.lawcheck.lawCurrentTo) + '). The guide is a summary; check closures and restricted areas before hunting.</footer>';
  function noSeason() {
    const here = [...data.species, ...(data.birds || [])].filter(x => rowsFor(x).some(r => r.units.includes(st.wmu)));
    return '<div class="ag-empty"><b>No ' + esc(st.sp || 'big game') + (st.cls ? ' (' + esc(st.cls) + ')' : '') + ' season in WMU ' + esc(st.wmu) + '</b> in the 2026 Alberta guide.' +
      (here.length ? ' Seasons here:' : '') + '</div>' +
      (here.length ? '<div class="ag-choices">' + here.map(x => '<button type="button" class="ag-choice" data-ag-sp="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>' : '') +
      (st.sp ? '<button type="button" class="ag-next" data-ag-sp="">Show every species in WMU ' + esc(st.wmu) + '</button>' : '');
  }
  function seasonsTab() {
    const legend = '<div class="ag-legend">' + LEGEND() + '</div>';
    if (st.wmu) {
      const list = rowsFor(st.sp, st.cls).filter(r => r.units.includes(st.wmu));
      const chk = checks(st.sp, st.wmu);
      const flagged = new Set(chk.map(c => c.species));
      const groups = new Map();
      for (const r of list) { if (!groups.has(r.species)) groups.set(r.species, []); groups.get(r.species).push(r); }
      const sections = [...groups].map(([sp, rs]) => {
        const cards = rs.flatMap(r => r.seasons.flatMap(s => s.dates.map(d => seasonCard(r, s, d, st.wmu))));
        return '<div class="ag-section-title"><strong>' + esc(sp) + '</strong>' + (flagged.has(sp) ? '<small class="is-warn">⚠ Check below · ' : '<small>') + cards.length + ' date range' + (cards.length > 1 ? 's' : '') + '</small></div>' + cards.join('');
      }).join('');
      return distCard() + (list.length ? sections : noSeason()) +
        (st.sp && list.length ? '<div class="ag-total"><span>Distinct calendar days open (excluding draw)</span><strong>' + distinctDays(list) + '</strong></div>' : '') +
        (list.length ? '<button type="button" class="ag-next" data-ag-tab="timing">See the season calendar →</button>' : '') +
        compareMarkup() +
        (chk.length ? '<div class="ag-section-title"><strong>Booklet vs law</strong><small class="is-warn">' + chk.length + ' to check</small></div>' + chk.map(checkCard).join('') : '') +
        closedMarkup(st.wmu) + footer();
    }
    if (!st.sp) {
      const lc = data.lawcheck, bySp = {};
      for (const c of lc.cards) bySp[c.species] = (bySp[c.species] || 0) + 1;
      return legend +
        '<div class="ag-section-title"><strong>Big Game</strong><small>' + data.species.length + ' species</small></div><div class="ag-choices">' + data.species.map(s => '<button type="button" class="ag-choice" data-ag-sp="' + esc(s) + '">' + esc(s) + '</button>').join('') + '</div>' +
        '<div class="ag-section-title"><strong>Game Birds</strong><small>' + (data.birds || []).length + ' groups</small></div><div class="ag-choices">' + (data.birds || []).map(s => '<button type="button" class="ag-choice" data-ag-sp="' + esc(s) + '">' + esc(s) + '</button>').join('') + '</div>' +
        '<section class="ag-rgroup"><div class="ag-section-title"><strong>Closed &amp; restricted areas</strong><small>Map layers</small></div>' + layerToggles(null) + '</section>' +
        '<div class="ag-section-title"><strong>Booklet vs law</strong><small class="is-warn">' + lc.cards.length + ' to check</small></div>' +
        '<p class="ag-note">Every season in the 2026 guide was compared with the Wildlife Regulation, Schedule 15 (copy current to ' + esc(lc.lawCurrentTo) + '). A one-day shift from next year\'s calendar counts as a match.</p>' +
        '<table><tr><th>Species</th><th>WMUs to check</th></tr>' + Object.entries(bySp).sort((a, b) => b[1] - a[1]).map(([s, n]) => '<tr><td><a href="#" data-ag-sp="' + esc(s) + '">' + esc(s) + '</a></td><td>' + n + '</td></tr>').join('') + '</table>' + footer();
    }
    const status = unitStatus(st.sp, st.cls);
    const open = Object.keys(status).filter(u => status[u] === 'open').sort(byNum);
    const draw = Object.keys(status).filter(u => status[u] === 'draw').sort(byNum);
    const chkUnits = [...new Set(checks(st.sp).map(c => c.unit))].sort(byNum);
    const grid = (us, cls) => '<div class="ag-units">' + us.map(u => '<button type="button"' + (cls ? ' class="' + cls + '"' : '') + ' data-ag-wmu="' + u + '">' + u + '</button>').join('') + '</div>';
    return distCard() + legend +
      (open.length ? '<div class="ag-section-title"><strong>Open</strong><small>' + open.length + ' WMUs</small></div>' + grid(open)
        : '<p class="ag-empty"><b>' + esc(st.sp) + (st.cls ? ' (' + esc(st.cls) + ')' : '') + ' is draw only in Alberta.</b> ' + (draw.length ? 'You need a special licence from the draw to hunt it in these WMUs.' : 'No WMU lists this class.') + '</p>') +
      (draw.length ? '<div class="ag-section-title"><strong>Draw licence only</strong><small>' + draw.length + ' WMUs</small></div>' + grid(draw, 'is-draw') : '') +
      (chkUnits.length ? '<div class="ag-section-title"><strong>⚠ Booklet and law don\'t match</strong><small class="is-warn">' + chkUnits.length + ' WMUs</small></div><p class="ag-note">Tap a WMU to see both versions and why.</p>' + grid(chkUnits, 'is-check') : '') +
      '<section class="ag-rgroup"><div class="ag-section-title"><strong>Closed &amp; restricted areas</strong><small>Map layers</small></div>' + layerToggles(null) + '</section>' + footer();
  }

  // ---- harvest tab ----
  function bars(pts) {
    const max = Math.max(1, ...pts.map(p => p[1] || 0));
    return '<div class="ag-bars" role="img" aria-label="Resident harvest by year">' + pts.map(([y, h, s]) => '<i class="' + (h == null ? 'is-null' : '') + '" style="height:' + (h == null ? 100 : Math.max(1, h / max * 100)) + '%" title="' + y + ': ' + (h == null ? 'no report' : h + ' harvested' + (s == null ? '' : ', ' + Math.round(s) + '% success')) + '"></i>').join('') + '</div>' +
      '<div class="ag-bars-x"><span>' + pts[0][0] + '</span><span>' + pts[pts.length - 1][0] + '</span></div>';
  }
  function harvestBlock(sp, wmu) {
    const pts = harvestFor(sp, wmu);
    if (!pts.length) return '';
    const last = pts.slice().reverse(), h = recent(pts), s = recentSuccess(pts), lastYr = pts.filter(p => p[1] != null).slice(-1)[0];
    return '<div class="ag-section-title"><strong>' + esc(sp) + '</strong><small>WMU ' + esc(wmu) + ' · ' + pts[0][0] + '–' + pts[pts.length - 1][0] + '</small></div><div class="ag-box">' +
      '<div class="ag-stat"><div><b>' + (h == null ? '–' : Math.round(h)) + '</b><span>Harvest / yr (avg ' + yrSpan(pts) + ')</span></div><div><b>' + (s == null ? '–' : Math.round(s) + '%') + '</b><span>Hunter success (avg ' + yrSpan(pts) + ')</span></div><div><b>' + (lastYr ? lastYr[1] : '–') + '</b><span>Harvest ' + (lastYr ? lastYr[0] : '') + '</span></div></div>' +
      bars(pts) + '<table><tr><th>Year</th><th>Resident harvest</th><th>Success</th></tr>' +
      last.map(([y, hv, sc]) => '<tr><td>' + y + '</td><td>' + (hv == null ? '–' : hv) + '</td><td>' + (sc == null ? '–' : Math.round(sc) + '%') + '</td></tr>').join('') + '</table></div>';
  }
  function harvestTab() {
    const src = '<footer>Resident hunters, general and special licences combined. Source: ' + link(data.harvestSource, 'Alberta hunter harvest reports') + '.</footer>';
    if (st.sp && isBird(st.sp)) return '<p class="ag-empty">Alberta does not publish game bird harvest by WMU.</p>';
    if (st.wmu) {
      const sps = (st.sp ? [st.sp] : data.species).filter(s => harvestFor(s, st.wmu).length);
      return (sps.length ? sps.map(s => harvestBlock(s, st.wmu)).join('') : '<p class="ag-empty">No resident harvest reported for WMU ' + esc(st.wmu) + (st.sp ? ' for ' + esc(st.sp) : '') + '.</p>') + src;
    }
    if (!st.sp) return '<p class="ag-empty">Choose a species to rank WMUs by harvest, or tap a WMU for its history.</p>';
    const top = data.wmus.map(u => ({ u, h: recent(harvestFor(st.sp, u)), s: recentSuccess(harvestFor(st.sp, u)) })).filter(x => x.h != null && x.h > 0).sort((a, b) => b.h - a.h).slice(0, 15);
    if (!top.length) return '<p class="ag-empty">No resident harvest series for ' + esc(st.sp) + '.</p>' + src;
    return '<div class="ag-section-title"><strong>Top WMUs</strong><small>' + esc(st.sp) + ' · avg ' + allYears() + '</small></div><div class="ag-box"><table><tr><th>WMU</th><th>Harvest / yr</th><th>Success</th></tr>' +
      top.map(x => '<tr><td><a href="#" data-ag-wmu="' + x.u + '">' + x.u + '</a></td><td>' + Math.round(x.h) + '</td><td>' + (x.s == null ? '–' : Math.round(x.s) + '%') + '</td></tr>').join('') + '</table></div>' + src;
  }

  // ---- timing tab: season timeline (Alberta publishes no harvest-by-date data, so this charts the legal season dates) ----
  const MON = ['Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'];
  const dayLabel = t => { const d = new Date(T0 + t * 864e5); return MON[(d.getUTCMonth() + 5) % 12] + ' ' + d.getUTCDate(); };
  const todayIdx = () => Math.floor((Date.now() - T0) / 864e5);
  const COLOR = s => s.draw ? '#4f6ee0' : s.kind === 'archery' ? '#c9a548' : '#32b66b';
  const methodShort = s => (s.kind === 'archery' ? 'Archery' : 'General') + (s.draw ? ' · draw' : '');
  // lanes: [{label, sub, segs:[{a,b,s,d}]}]
  function timeline(lanes) {
    const segs = lanes.flatMap(l => l.segs);
    if (!segs.length) return '';
    let lo = Math.min(...segs.map(x => x.a)), hi = Math.max(...segs.map(x => x.b));
    const span0 = hi - lo, pad = Math.max(4, Math.round(span0 * .04));
    lo = Math.max(0, lo - pad); hi = Math.min(SPAN, hi + pad);
    const span = hi - lo, pct = t => ((t - lo) / span * 100).toFixed(2) + '%';
    const ticks = [];
    for (let t = 0; t <= SPAN; t++) {
      const d = new Date(T0 + t * 864e5), day = d.getUTCDate();
      if (t < lo || t > hi) continue;
      if (day === 1 || (span <= 130 && day === 15)) ticks.push(t);
    }
    const now = todayIdx();
    const grid = ticks.map(t => '<i class="ag-tl-grid" style="left:' + pct(t) + '"></i>').join('') +
      (now >= lo && now <= hi ? '<i class="ag-tl-today" style="left:' + pct(now) + '"><span>Today</span></i>' : '');
    const lanesHtml = lanes.map(l => '<div class="ag-tl-label">' + esc(l.label) + (l.sub ? '<small>' + esc(l.sub) + '</small>' : '') + '</div>' +
      '<div class="ag-tl-lane">' + l.segs.map(x => {
        const w = (x.b - x.a) / span * 100;
        return '<span class="ag-tl-bar" style="left:' + pct(x.a) + ';width:' + w.toFixed(2) + '%;background:' + COLOR(x.s) + '" title="' + esc(methodShort(x.s) + ' · ' + fmt(x.d) + ' · ' + (x.b - x.a) + ' days') + '">' +
          (w > 24 ? '<em>' + esc(w > 48 ? methodShort(x.s) + ' · ' + fmt(x.d) : fmt(x.d)) + '</em>' : '') + '</span>'; }).join('') + '</div>').join('');
    let last = -1e9; const shown = ticks.filter(t => { const x = (t - lo) / span * 100; if (x - last < 17) return false; last = x; return true; });
    const axis = '<div class="ag-tl-axis">' + shown.map(t => '<span style="left:' + pct(t) + '">' + dayLabel(t) + '</span>').join('') + '</div>';
    return '<div class="ag-box ag-tl"><div class="ag-tl-body">' + grid + lanesHtml + '</div>' + axis + '</div>';
  }
  function lanesFor(list, labelOf) {
    return list.flatMap(r => r.seasons.map(s => ({ label: labelOf(r), sub: (s.kind === 'archery' ? 'Archery only' : 'General licence') + (s.draw ? ' · draw' : ''),
      segs: s.dates.map(d => { const [a, b] = range(d); return { a, b, s, d }; }) })));
  }
  function headline(list) {
    const now = todayIdx(), segs = [];
    for (const r of list) for (const s of r.seasons) for (const d of s.dates) { const [a, b] = range(d); segs.push({ a, b, s, d, r }); }
    const pref = (x, y) => (x.s.draw - y.s.draw);  // a general season beats a draw season
    const open = segs.filter(x => x.a <= now && now < x.b).sort((x, y) => pref(x, y) || x.b - y.b)[0];
    const next = segs.filter(x => x.a > now).sort((x, y) => x.a - y.a || pref(x, y))[0];
    const first = segs.slice().sort((x, y) => x.a - y.a)[0];
    const pick = open || next;
    const big = open ? (open.s.draw ? 'Draw only now' : 'Open now') : next ? dayLabel(next.a) : 'Closed';
    const lbl = open ? (open.s.draw ? 'Open to draw licence holders until ' : 'Open until ') + dayLabel(open.b - 1) : next ? 'Next opening' + (next.s.draw ? ' (draw licence)' : '') : 'This year\'s seasons are over';
    const sub = pick ? (st.sp ? '' : pick.r.species + ' · ') + pick.r.cls + ' · ' + methodShort(pick.s)
      : first ? 'In 2026 the first season opened ' + dayLabel(first.a) + '. Check the 2027 guide for next year\'s dates.' : '';
    const general = distinctDays(list);
    let drawDays = 0;
    if (!general) { const on = new Set(); for (const x of segs) for (let i = x.a; i < x.b; i++) on.add(i); drawDays = on.size; }
    return '<div class="ag-tl-head"><div><span>' + esc(lbl) + '</span><b>' + esc(big) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>' +
      '<div class="r"><b>' + (general || drawDays) + '</b><small>' + (general ? 'days open<br>(general licence)' : 'days open<br>(draw licence only)') + '</small></div></div>';
  }
  const tlLegend = '<div class="ag-legend ag-tl-legend"><span><i style="background:#c9a548"></i>Archery only</span><span><i style="background:#32b66b"></i>General licence</span><span><i style="background:#4f6ee0"></i>Draw licence</span><span><i class="ag-today-key"></i>Today</span></div>';
  const tlNote = '<p class="ag-note">Alberta does not publish harvest by date, so this shows the 2026–27 legal season dates rather than when animals were taken (BC\'s Timing tab uses BC harvest records).</p>';
  function timingTab() {
    if (st.wmu) {
      const list = rowsFor(st.sp, st.cls).filter(r => r.units.includes(st.wmu));
      if (!list.length) return '<p class="ag-empty">No seasons to show for WMU ' + esc(st.wmu) + '.</p>';
      const label = r => st.sp ? r.cls : r.species + ' · ' + r.cls;
      return '<div class="ag-section-title"><strong>Season calendar</strong><small>WMU ' + esc(st.wmu) + ' · 2026–27</small></div>' +
        headline(list) + timeline(lanesFor(list, label)) + tlLegend +
        '<div class="ag-tl-key">' + list.flatMap(r => r.seasons.flatMap(s => s.dates.map(d => '<div><i style="background:' + COLOR(s) + '"></i><span><b>' + esc(fmt(d)) + '</b> · ' + daysOf(d) + ' days<br><small>' + esc(label(r)) + ' · ' + esc(methodShort(s)) + '</small></span></div>'))).join('') + '</div>' +
        tlNote;
    }
    if (!st.sp) return '<p class="ag-empty">Choose a species or a WMU to see when seasons are open.</p>';
    const groups = new Map();
    for (const r of rowsFor(st.sp, st.cls)) {
      const key = r.cls + '|' + JSON.stringify(r.seasons.map(s => [s.kind, s.draw, s.dates]));
      const g = groups.get(key) || { r, units: new Set() };
      r.units.forEach(u => g.units.add(u)); groups.set(key, g);
    }
    const list = [...groups.values()].sort((a, b) => b.units.size - a.units.size);
    const unitsTxt = g => { const u = [...g.units].sort(byNum); return u.length + ' WMU' + (u.length > 1 ? 's' : '') + ' · ' + u.slice(0, 6).join(', ') + (u.length > 6 ? '…' : ''); };
    const lanes = list.map(g => ({ label: g.r.cls, sub: unitsTxt(g), segs: g.r.seasons.flatMap(s => s.dates.map(d => { const [a, b] = range(d); return { a, b, s, d }; })) }));
    return '<div class="ag-section-title"><strong>When ' + esc(st.sp) + ' seasons run</strong><small>' + list.length + ' season pattern' + (list.length > 1 ? 's' : '') + '</small></div>' +
      timeline(lanes) + tlLegend +
      '<p class="ag-note">Each row is one season pattern and the WMUs that use it. Tap a WMU on the map for its own calendar.</p>' + tlNote;
  }

  // ---- toolbar species picker ----
  // The Hunt Map toolbar select (#fullMapSpeciesSelect; the mobile "All species" button lists its options) shows the
  // draw species. While Alberta seasons are on it lists the season species instead and drives this panel; restored on exit.
  function onToolbarSpecies(e) { e.stopImmediatePropagation(); st.sp = e.target.value; st.cls = ''; st.edit = false; if (st.sp !== SHEEP) st.range = false; render(); paint(); }
  function toolbarSpecies(on) {
    const sel = document.getElementById('fullMapSpeciesSelect');
    if (!sel) return;
    if (on) {
      if (!st.saved) { st.saved = { html: sel.innerHTML, value: sel.value, onchange: sel.onchange, title: sel.title }; sel.onchange = null; sel.addEventListener('change', onToolbarSpecies, true); }
      // The map's own province code can refill this list after us (cold cache); check the content, not just the flag, and watch for it.
      if (!st.selObs && window.MutationObserver) { st.selObs = new MutationObserver(() => { if (st.active && data && !sel.querySelector('option[data-ab-gos-own]')) toolbarSpecies(true); }); st.selObs.observe(sel, { childList: true }); }
      if (data && (sel.dataset.agGos !== '1' || !sel.querySelector('option[data-ab-gos-own]'))) {
        sel.innerHTML = '<option value="" data-ab-gos-own>All big game</option><optgroup label="Big game">' + data.species.map(x => '<option>' + esc(x) + '</option>').join('') + '</optgroup><optgroup label="Game birds">' + (data.birds || []).map(x => '<option>' + esc(x) + '</option>').join('') + '</optgroup>';
        sel.dataset.agGos = '1'; sel.title = 'Show where this species has a general season';
      }
      if (data) sel.value = st.sp;
      const t = document.getElementById('hsSpeciesBtnText');
      if (t) t.textContent = st.sp || 'All big game';
    } else if (st.saved) {
      sel.removeEventListener('change', onToolbarSpecies, true);
      sel.innerHTML = st.saved.html; sel.value = st.saved.value; sel.onchange = st.saved.onchange; sel.title = st.saved.title;
      delete sel.dataset.agGos; st.saved = null;
      // The saved copy can predate the map loading Alberta's draw list (cold cache); rebuild it from the map's own data when available.
      try { if (typeof fullMapBuildSelectors === 'function' && typeof fullMapProvince !== 'undefined' && fullMapProvince === 'AB') fullMapBuildSelectors(); } catch (_) {}
      const t = document.getElementById('hsSpeciesBtnText');
      if (t) t.textContent = (sel.options[sel.selectedIndex] || {}).text || 'All species';
    }
  }

  function render() {
    const p = panel();
    p.querySelectorAll('.ag-tabs [data-ag-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.agTab === st.tab)));
    const body = p.querySelector('#hsAbGosBody');
    if (!data) { body.innerHTML = '<p class="ag-empty">Loading Alberta seasons…</p>'; load().catch(() => { body.innerHTML = '<p class="ag-empty">Alberta season data could not be loaded.</p>'; }); return; }
    const spSel = p.querySelector('#hsAbGosSp'), clsSel = p.querySelector('#hsAbGosCls'), wSel = p.querySelector('#hsAbGosWmu');
    const opt = s => '<option' + (s === st.sp ? ' selected' : '') + '>' + esc(s) + '</option>';
    spSel.innerHTML = '<option value="">All big game</option><optgroup label="Big game">' + data.species.map(opt).join('') + '</optgroup><optgroup label="Game birds">' + (data.birds || []).map(opt).join('') + '</optgroup>';
    const cl = st.sp && !isBird(st.sp) ? classes(st.sp) : [];
    clsSel.innerHTML = '<option value="">All classes</option>' + cl.map(c => '<option' + (c === st.cls ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
    clsSel.disabled = !cl.length;
    if (!wSel.options.length) wSel.innerHTML = '<option value="">All units</option>' + data.wmus.map(u => '<option value="' + u + '">' + u + '</option>').join('');
    wSel.value = st.wmu;
    p.querySelector('#hsAbGosKicker').textContent = (st.wmu && zoneOf(st.wmu) ? zoneOf(st.wmu) : 'Alberta') + ' · GOS';
    p.querySelector('#hsAbGosTitle').textContent = st.wmu ? 'WMU ' + st.wmu : st.sp ? st.sp : 'Alberta';
    const back = p.querySelector('[data-ag-back]');
    back.hidden = !st.wmu && !st.sp;
    back.textContent = st.wmu ? '← All units' : '← All species';
    const edit = p.querySelector('[data-ag-edit]');
    edit.hidden = !st.wmu;
    edit.textContent = (st.sp || 'All big game') + (st.cls ? ' · ' + st.cls : '') + ' · Change selection';
    edit.setAttribute('aria-expanded', String(!!st.edit));
    p.querySelector('#hsAbGosFilters').hidden = !!st.wmu && !st.edit;
    body.innerHTML = st.tab === 'harvest' ? harvestTab() : st.tab === 'timing' ? timingTab() : seasonsTab();
    const lg = document.getElementById('hsAbGosLegend');
    if (lg) { lg.innerHTML = LEGEND(); lg.hidden = !st.active; }
    if (st.active) toolbarSpecies(true);
  }

  // ---- map ----
  const RSRC = 'hs-ab-range-src', RFILL = 'hs-ab-range-fill', RLINE = 'hs-ab-range-line';
  function features() {
    const g = geo();
    if (!g || !data) return { type: 'FeatureCollection', features: [] };
    const status = st.sp ? unitStatus(st.sp, st.cls) : {};
    return { type: 'FeatureCollection', features: g.features.map(f => ({ type: 'Feature', geometry: f.geometry, properties: { wmu: String(f.properties.WMUNIT_NUM), status: st.sp ? (status[String(f.properties.WMUNIT_NUM)] || 'none') : 'any', sel: String(f.properties.WMUNIT_NUM) === st.wmu } })) };
  }
  const closedFilter = () => ['any', st.layers.closed ? ['==', ['get', 'label'], 'No hunting'] : false, st.layers.restricted ? ['!=', ['get', 'label'], 'No hunting'] : false];
  function paint() {
    const m = map();
    if (!m || !st.active || !isAB()) return;
    if (!m.isStyleLoaded()) {  // busy loading tiles: repaint once it settles so the shading never goes stale
      if (!st.waiting) { st.waiting = true; m.once('idle', () => { st.waiting = false; paint(); }); }
      return;
    }
    const fc = features();
    if (!m.getSource(SRC)) m.addSource(SRC, { type: 'geojson', data: fc }); else m.getSource(SRC).setData(fc);
    if (!m.getLayer(FILL)) {
      m.addLayer({ id: FILL, type: 'fill', source: SRC, paint: { 'fill-color': ['match', ['get', 'status'], 'open', '#32b66b', 'draw', '#4f6ee0', 'any', ['case', ['get', 'sel'], '#4ade80', regionColor('wmu')], ['case', ['get', 'sel'], '#ffffff', '#0d110f']], 'fill-opacity': ['match', ['get', 'status'], 'open', ['case', ['get', 'sel'], .62, .5], 'draw', ['case', ['get', 'sel'], .72, .6], 'any', ['case', ['get', 'sel'], .5, .44], ['case', ['get', 'sel'], .12, .18]] } });
      m.addLayer({ id: LINE, type: 'line', source: SRC, paint: { 'line-color': '#d6dfd8', 'line-width': .8, 'line-opacity': .55 } });
      m.addLayer({ id: SEL, type: 'line', source: SRC, filter: ['==', ['get', 'sel'], true], paint: { 'line-color': '#ffffff', 'line-width': 3 } });
    }
    const showRange = st.range && st.sp === SHEEP && range_;
    if (showRange && !m.getSource(RSRC)) {
      m.addSource(RSRC, { type: 'geojson', data: range_ });
      m.addLayer({ id: RFILL, type: 'fill', source: RSRC, paint: { 'fill-color': '#c9a2ff', 'fill-opacity': .42 } });
      m.addLayer({ id: RLINE, type: 'line', source: RSRC, paint: { 'line-color': '#e1cbff', 'line-width': 1 } });
    }
    for (const id of [RFILL, RLINE]) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', showRange ? 'visible' : 'none');
    if (st.range && st.sp === SHEEP && !range_) loadRange();
    if (closures) {
      if (!m.getSource(CSRC)) m.addSource(CSRC, { type: 'geojson', data: closures });
      if (!m.getLayer(CFILL)) {
        m.addLayer({ id: CFILL, type: 'fill', source: CSRC, paint: { 'fill-color': ['match', ['get', 'label'], 'No hunting', '#e45762', '#e9aa4f'], 'fill-opacity': .5 } });
        m.addLayer({ id: CLINE, type: 'line', source: CSRC, paint: { 'line-color': ['match', ['get', 'label'], 'No hunting', '#ff8a93', '#ffd27a'], 'line-width': 1.2 } });
      }
      m.setFilter(CFILL, closedFilter()); m.setFilter(CLINE, closedFilter());
      m.moveLayer(CFILL); m.moveLayer(CLINE);
    } else loadClosures();
    if (m.getLayer(SEL)) m.moveLayer(SEL);
    if ((st.k ?? 1) !== 1) applyOpacity(m);
    if (st.handlers !== m) {
      st.handlers = m;
      m.on('click', e => {  // a WMU selects it (again: clears it); anywhere off the units clears the selection
        if (!st.active || !m.getLayer(FILL)) return;
        const f = m.queryRenderedFeatures(e.point, { layers: [FILL] })[0];
        const u = f ? String(f.properties.wmu) : '';
        if (!u || u === st.wmu) { if (st.wmu) select('', false); return; }
        select(u, true);
      });
      m.on('mouseenter', FILL, () => { if (st.active) m.getCanvas().style.cursor = 'pointer'; });
      m.on('mouseleave', FILL, () => { m.getCanvas().style.cursor = ''; });
    }
    hideDraw(m);
  }
  const DRAW_LAYERS = ['wmu-fill', 'wmu-line', 'leh-fill', 'leh-line', 'leh-zone-label'];
  function hideDraw(m) { for (const id of DRAW_LAYERS) if (m.getLayer(id) && m.getLayoutProperty(id, 'visibility') !== 'none') m.setLayoutProperty(id, 'visibility', 'none'); }
  function unpaint() {
    const m = map();
    if (!m) return;
    for (const id of [SEL, CLINE, CFILL, RLINE, RFILL, LINE, FILL]) if (m.getLayer(id)) m.removeLayer(id);
    for (const id of [SRC, CSRC, RSRC]) if (m.getSource(id)) m.removeSource(id);
    for (const id of DRAW_LAYERS) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', 'visible');
  }
  function select(wmu, zoom) {
    if (wmu !== st.wmu) st.compare = st.compare.filter(u => u !== wmu);
    if (wmu !== st.wmu) st.pairOpen = false;
    st.wmu = wmu || '';
    st.edit = false;
    if (st.wmu && !st.open) openPanel(true);
    if (st.wmu && window.innerWidth <= 760 && panel().dataset.snap === 'peek') snap('half');
    render(); paint();
    const p = panel(); p.scrollTop = 0;
    const m = map(), g = geo();
    if (zoom && st.wmu && m && g) {
      const f = g.features.find(x => String(x.properties.WMUNIT_NUM) === st.wmu);
      if (f) {
        const b = new mapboxgl.LngLatBounds();
        const walk = c => typeof c[0] === 'number' ? b.extend(c) : c.forEach(walk);
        walk(f.geometry.coordinates);
        const mobile = window.innerWidth <= 760;
        m.fitBounds(b, { padding: mobile ? { top: 130, bottom: Math.round(window.innerHeight * .45) + 80, left: 40, right: 40 } : { top: 140, bottom: 60, left: 60, right: Math.min(470, Math.max(380, window.innerWidth * .29)) + 60 }, maxZoom: 9, duration: 600 });
      }
    }
  }

  const OPACITY_LAYERS = [FILL, RFILL, CFILL];
  // Settings > Overlay opacity: the shared slider calls maps.js fullMapSetLEHOpacity(n) with n = transparency (0 = solid). While this
  // province is on, apply it to this module's own fill layers; otherwise pass it through to BC.
  const baseOpacity = {};
  function applyOpacity(m) {
    if (!m) return;
    for (const id of OPACITY_LAYERS) {
      if (!m.getLayer(id)) continue;
      if (!(id in baseOpacity)) baseOpacity[id] = m.getPaintProperty(id, 'fill-opacity');
      m.setPaintProperty(id, 'fill-opacity', st.k === 1 ? baseOpacity[id] : ['*', st.k, baseOpacity[id]]);
    }
  }
  function hookOpacity() {
    const orig = window.fullMapSetLEHOpacity;
    if (typeof orig !== 'function' || orig.__hsAb) return;
    const wrapped = function (val) {
      if (st.active) { const n = Number(val); if (Number.isFinite(n)) { st.k = Math.max(0, Math.min(1, 1 - n)); applyOpacity(map()); } return; }
      return orig.apply(this, arguments);
    };
    wrapped.__hsAb = true;
    window.fullMapSetLEHOpacity = wrapped;
  }
  function setActive(on) {
    if (st.k == null) st.k = 1;
    hookOpacity();
    st.active = !!on && isAB();
    document.body.classList.toggle('hs-ab-gos', st.active);
    style();
    const p = panel();
    p.hidden = !st.active;
    const lg = document.getElementById('hsAbGosLegend');
    if (lg) lg.hidden = !st.active;
    if (st.active) {
      openPanel(true);
      render();
      loadClosures();
      const m = map();
      if (m) {
        if (m.isStyleLoaded()) paint(); else m.once('idle', paint);
        if (st.bound !== m) {
          st.bound = m;
          m.on('style.load', () => { if (st.active) requestAnimationFrame(paint); });
          m.on('styledata', () => { if (st.active && isAB()) hideDraw(m); });  // the draw map may re-add its layers while loading
        }
      }
    } else {
      toolbarSpecies(false);
      document.body.classList.remove('hs-ab-gos-closed');
      const r = document.getElementById('hsAbGosReopen'); if (r) r.hidden = true;
      unpaint();
    }
  }

  window.HSABGOS = { get data() { return data; }, load, setActive, isActive: () => st.active, select, state: st, openPanel };
})();
