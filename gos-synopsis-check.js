// Synopsis vs Hunting Regulation warning cards for the GOS panel (local preview only).
// Data: window.HS_SYNOPSIS_CHECK, built by scripts/build-synopsis-check.py from scripts/audit-synopsis-vs-law.py.
// Legal seasons are never hidden: these cards are added beside them.
(function () {
  'use strict';
  const data = window.HS_SYNOPSIS_CHECK;
  if (!data || !data.units) return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const link = (url, text) => url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(text) + '</a>' : '';
  const label = sp => sp === 'Elk' ? 'Rocky Mountain Elk' : sp;

  function style() {
    if (document.getElementById('hsSynopsisCheckStyle')) return;
    const css = document.createElement('style');
    css.id = 'hsSynopsisCheckStyle';
    css.textContent = [
      '#gosPrototype .hs-syncheck{display:grid;gap:8px;margin:8px 0;padding:11px 12px;border:1px solid #c98a1e;border-left:5px solid #f0a52a;border-radius:9px;background:#3a2b0f;color:#f6e6c4}',
      '#gosPrototype .hs-syncheck-head{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}',
      '#gosPrototype .hs-syncheck-head strong{font-size:15px;color:#fff3d6}',
      '#gosPrototype .hs-syncheck-head small{display:block;margin-top:2px;color:#f2cf8a;font-size:12px}',
      '#gosPrototype .hs-syncheck-badge{flex:none;padding:3px 8px;border-radius:999px;background:#f0a52a;color:#2a1c02;font-weight:700;font-size:11px;white-space:nowrap}',
      '#gosPrototype .hs-syncheck-row{display:grid;grid-template-columns:minmax(140px,auto) 1fr;gap:8px;font-size:13px}',
      '#gosPrototype .hs-syncheck-row b{color:#f2cf8a;font-weight:600}',
      '#gosPrototype .hs-syncheck-row span{color:#fff3d6;font-weight:600}',
      '#gosPrototype .hs-syncheck-row.is-none span{color:#d7b98a;font-weight:400;font-style:italic}',
      '#gosPrototype .hs-syncheck-warn{margin:0;padding:8px 9px;border-radius:7px;background:#4d3711;color:#ffe2a6;font-size:12.5px;line-height:1.4}',
      '#gosPrototype .hs-syncheck-why{margin:0;color:#fff3d6;font-size:12.5px;line-height:1.45}',
      '#gosPrototype .hs-syncheck-why b{color:#ffd27a}',
      '#gosPrototype .hs-syncheck-note{margin:0;color:#e9d3a8;font-size:12px;line-height:1.4}',
      '#gosPrototype .hs-syncheck-links{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:12.5px}',
      '#gosPrototype .hs-syncheck-links a{color:#ffd27a;text-decoration:underline}',
      '#gosPrototype .hs-syncheck-title{display:flex;justify-content:space-between;align-items:baseline;margin:14px 0 2px;color:#ffd27a}',
      '#gosPrototype .hs-syncheck-title small{color:#d7b98a}',
      '#gosPrototype .hs-syncheck-units{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}',
      '#gosPrototype .hs-syncheck-units button{border:1px solid #c98a1e;background:#3a2b0f;color:#ffe2a6;border-radius:7px;padding:5px 9px;font-weight:600;cursor:pointer}'
    ].join('\n');
    document.head.appendChild(css);
  }

  function card(c) {
    const cls = c.cls && c.cls !== 'Any' ? c.cls : 'Any';
    const sub = [cls, c.method].filter(Boolean).join(' · ');
    const page = c.synopsisPage ? 'Synopsis PDF · page ' + c.synopsisPage : 'Synopsis PDF';
    return '<div class="hs-syncheck hs-syncheck-' + esc(c.kind) + '" data-syncheck="' + esc(c.kind) + '">' +
      '<div class="hs-syncheck-head"><div><strong>⚠ ' + esc(label(c.species)) + '</strong><small>' + esc(sub) + '</small></div><span class="hs-syncheck-badge">' + '⚠ Rules don\'t match' + '</span></div>' +
      '<div class="hs-syncheck-row' + (c.synopsis === 'No season' ? ' is-none' : '') + '"><b>Hunting booklet says</b><span>' + esc(c.synopsis) + '</span></div>' +
      '<div class="hs-syncheck-row' + (c.law === 'No season' ? ' is-none' : '') + '"><b>The law says</b><span>' + esc(c.law) + '</span></div>' +
      '<p class="hs-syncheck-warn">⚠ ' + esc(c.warning) + '</p>' +
      (c.why ? '<p class="hs-syncheck-why"><b>Why:</b> ' + esc(c.why) + '</p>' : '') +
      (c.note ? '<p class="hs-syncheck-note">' + esc(c.note) + '</p>' : '') +
      '<div class="hs-syncheck-links">' + link(c.synopsisUrl, page) + link(c.lawUrl, 'bclaws · ' + c.lawRef) + link(data.corrections, 'Synopsis corrections & updates') + link(data.frontCounter, 'FrontCounter BC') + '</div>' +
      '</div>';
  }

  function forUnit(wmu, sp) {
    return (data.units[wmu] || []).filter(c => !sp || c.species === sp);
  }

  // Panel markup for the current selection: cards for a selected unit, or the flagged units for a species.
  function cards(s) {
    if (!s) return '';
    style();
    if (s.wmu) {
      const list = forUnit(s.wmu, s.sp);
      if (!list.length) return '';
      return '<div class="hs-syncheck-title"><strong>Booklet vs law</strong><small>' + list.length + ' to check</small></div>' + list.map(card).join('');
    }
    if (!s.sp) return '';
    const regs = s.regs || [];
    const units = Object.keys(data.units).filter(u => forUnit(u, s.sp).length && (!regs.length || regs.includes(window.HSMapResearch?.regionForMU?.(u) || u.split('-')[0])));
    if (!units.length) return '';
    return '<div class="hs-syncheck"><div class="hs-syncheck-head"><div><strong>⚠ Booklet and law don\'t match</strong><small>' + esc(label(s.sp)) + ' · ' + units.length + ' unit' + (units.length === 1 ? '' : 's') + '</small></div></div>' +
      '<p class="hs-syncheck-note">Open a unit to see both versions and the source links.</p>' +
      '<div class="hs-syncheck-units">' + units.map(u => '<button type="button" data-pv-wmu="' + esc(u) + '">' + esc(u) + '</button>').join('') + '</div></div>';
  }

  const regionOf = u => window.HSMapResearch?.regionForMU?.(u) || u.split('-')[0];
  const classMatch = (c, cls) => !cls || c.cls === cls || c.cls === 'Any';
  function flagged(s, kinds) {
    if (!s || !s.sp) return [];
    const regs = s.regs || [];
    return Object.keys(data.units).filter(u => (!regs.length || regs.includes(regionOf(u))) &&
      forUnit(u, s.sp).some(c => classMatch(c, s.cls) && (!kinds || kinds.includes(c.kind))));
  }
  // Units the synopsis lists but the regulation does not: shaded as open on the map, with warning cards.
  const openUnits = s => flagged(s, ['synopsis-only']);

  window.HSSynopsisCheck = { data, cards, forUnit, openUnits };
})();
