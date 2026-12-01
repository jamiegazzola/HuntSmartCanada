// ── STAR / SAVE — AB ─────────────────────────────────────────
function abIsStarred(c) {
  if (!c) return false;
  const key = c._key || (c.species + '_' + c.wmu).replace(/\s+/g, '_');
  return abSavedDraws.some(s => s._key === key);
}

function abToggleStar(i) {
  const c = abLastFilteredCards[i];
  if (!c) return;
  const key = c._key || (c.species + '_' + c.wmu).replace(/\s+/g, '_');
  const idx = abSavedDraws.findIndex(s => s._key === key);
  if (idx >= 0) {
    abSavedDraws.splice(idx, 1);
    import('./sync.js').then(m => m.syncRemoveABDraw(key));
  } else {
    const entry = { ...c, _key: key };
    abSavedDraws.push(entry);
    import('./sync.js').then(m => m.syncSaveABDraw(entry));
  }
  localStorage.setItem('huntodds_ab_saved', JSON.stringify(abSavedDraws));
  updateSavedBadge();
  // Refresh star button state in current card
  const btn = document.querySelector(`.star-btn[data-abidx="${i}"]`);
  if (btn) {
    btn.classList.toggle('starred', idx < 0);
    btn.style.opacity = idx < 0 ? '' : '0.55';
  }
}

function abRemoveSaved(key) {
  const idx = abSavedDraws.findIndex(s => s._key === key);
  if (idx >= 0) {
    abSavedDraws.splice(idx, 1);
    import('./sync.js').then(m => m.syncRemoveABDraw(key));
    localStorage.setItem('huntodds_ab_saved', JSON.stringify(abSavedDraws));
    updateSavedBadge();
    renderSavedPage();
  }
}

function abDrawOddsBasis(card) {
  const pooled = card.latestChoices?.length > 1 ? ' · pooled choices' : '';
  if (!card.personalRow) return `${card.latestYear} draw odds${pooled}`;
  const points = card.personalRow.pointBalance;
  return `${card.latestYear} · ${points} pt${points === 1 ? '' : 's'}${points === card.userPts ? '' : ' (nearest lower)'}${pooled}`;
}

// ── BUILD AGGREGATED CARDS ──
// Preserve the existing saved-card identity while retaining individual draw choices.
// The original statistics remain a historical WMU/category aggregate, not a specific choice.
function abHistoricalChoices(rows) {
  const choices = new Map();
  for (const r of rows) {
    const match = String(r.huntCode || '').match(/^\s*(\d{3})(?:\s|$)/);
    if (!match) continue;
    const choice = match[1];
    let g = choices.get(choice);
    if (!g) { g = { choice, label: r.huntCode, labelYear:r.year, years: new Map() }; choices.set(choice, g); }
    if(r.year >= g.labelYear){g.label=r.huntCode;g.labelYear=r.year;}
    let y = g.years.get(r.year);
    if (!y) { y = {year:r.year, quota:0, seasons:new Set(), points:new Map()}; g.years.set(r.year,y); }
    y.quota = Math.max(y.quota, Number(r.quota)||0);
    if (r.season && r.season !== '1') y.seasons.add(r.season);
    const p = Number(r.pointBalance);
    if (!Number.isInteger(p) || p < 0) continue;
    const v = y.points.get(p) || {pointBalance:p,totalApplicants:0,drawApplicants:0};
    v.totalApplicants += Number(r.totalApplicants)||0;
    v.drawApplicants += Number(r.drawApplicants)||0;
    y.points.set(p,v);
  }
  return [...choices.values()].map(g=>({choice:g.choice,label:g.label,years:[...g.years.values()].sort((a,b)=>a.year-b.year).map(y=>{
    const points=[...y.points.values()].sort((a,b)=>a.pointBalance-b.pointBalance);
    const total=points.reduce((s,p)=>s+p.totalApplicants,0), drawn=points.reduce((s,p)=>s+p.drawApplicants,0);
    return {year:y.year,quota:y.quota,seasons:[...y.seasons],points,total,drawn,minPriority:points.find(p=>p.drawApplicants>0)?.pointBalance??null};
  })})).sort((a,b)=>a.choice.localeCompare(b.choice));
}

function buildABCards() {
  if (_abAllCardsCache) return _abAllCardsCache;
  const groups = {};
  for (const r of AB_DATA) {
    const key = r.species + '||' + r.wmu + '||' + r.draw;
    if (!groups[key]) groups[key] = { species:r.species, wmu:r.wmu, draw:r.draw, rows:[] };
    groups[key].rows.push(r);
  }

  // Only show draws active in the most recent year present in the dataset
  let globalMaxYear = 0;
  for (const r of AB_DATA) { if (r.year > globalMaxYear) globalMaxYear = r.year; }

  const result = Object.values(groups).map(g => {
    // Only show draws active in the most recent year of the dataset with a real quota
    const hasRecentQuota = g.rows.some(r => r.year === globalMaxYear && r.quota > 0);
    if (!hasRecentQuota) return null;
    const priorityKey = getAbPriorityKey(g.draw, g.species);
    const userPts = (abProfile && priorityKey) ? parseInt(abProfile.priorities[priorityKey]) : NaN;

    // Aggregate per year
    const byYear = {};
    for (const r of g.rows) {
      if (!byYear[r.year]) byYear[r.year] = { drawn:0, total:0, quota:r.quota, season:r.season, rows:[] };
      byYear[r.year].drawn += r.drawApplicants;
      byYear[r.year].total += r.totalApplicants;
      if (r.quota > byYear[r.year].quota) byYear[r.year].quota = r.quota;
      if (r.season && r.season !== '1') byYear[r.year].season = r.season;
      byYear[r.year].rows.push(r);
    }

    const years = Object.keys(byYear).map(Number).sort((a,b) => b-a);
    const latestYear = globalMaxYear; // always show current year only
    const latestAgg = byYear[latestYear] || byYear[years[0]]; // fallback shouldn't happen after filter
    const latestOdds = latestAgg.total > 0 ? (latestAgg.drawn / latestAgg.total * 100) : 0;

    // Historical odds by year (aggregate)
    const histYears = years.map(y => ({
      year: y,
      odds: byYear[y].total > 0 ? (byYear[y].drawn / byYear[y].total * 100) : 0,
      drawn: byYear[y].drawn,
      total: byYear[y].total,
      quota: byYear[y].quota,
    })).sort((a,b) => a.year - b.year);

    // Weighted avg success (all years)
    const wavg = histYears.length > 0 ? histYears.reduce((s,h) => s + h.odds, 0) / histYears.length : 0;

    // Min points to draw in latest year
    const drawnRows = latestAgg.rows.filter(r => r.drawApplicants > 0).sort((a,b) => a.pointBalance - b.pointBalance);
    const minPtsToDraw = drawnRows.length > 0 ? drawnRows[0].pointBalance : null;

    // Share observed priority-level totals between the estimate and its breakdown.
    const ptMap = {};
    for (const r of latestAgg.rows) {
      if (r.totalApplicants <= 0 && r.drawApplicants <= 0) continue;
      if (!ptMap[r.pointBalance]) ptMap[r.pointBalance] = { pointBalance: r.pointBalance, totalApplicants: 0, drawApplicants: 0 };
      ptMap[r.pointBalance].totalApplicants += r.totalApplicants;
      ptMap[r.pointBalance].drawApplicants += r.drawApplicants;
    }
    const ptBreakdown = Object.values(ptMap)
      .map(r => ({ ...r, pctDrawn: r.totalApplicants > 0 ? (r.drawApplicants / r.totalApplicants * 100) : 0 }))
      .sort((a,b) => b.pointBalance - a.pointBalance);

    let personalRow = null;
    if (Number.isInteger(userPts) && userPts >= 0) {
      personalRow = ptBreakdown.find(row => row.pointBalance === userPts && row.totalApplicants > 0) ||
        ptBreakdown.find(row => row.pointBalance < userPts && row.drawApplicants > 0 && row.totalApplicants > 0) ||
        null;
    }
    const personalOdds = personalRow?.pctDrawn ?? null;

    // Threshold comparison
    let thresholdStatus = 'no_data';
    if (minPtsToDraw !== null && !isNaN(userPts) && userPts >= 0) {
      if (userPts > minPtsToDraw) thresholdStatus = 'above';
      else if (userPts === minPtsToDraw) thresholdStatus = 'at';
      else thresholdStatus = 'below';
    } else if (minPtsToDraw !== null && isNaN(userPts)) {
      thresholdStatus = 'no_profile';
    }

    // Yearly odds object for line chart { '2022': 10.5, '2023': 8.2, ... }
    const yearlyOddsObj = {};
    histYears.forEach(h => { yearlyOddsObj[h.year] = h.odds; });

    const historicalChoices = abHistoricalChoices(g.rows);
    const latestChoices = historicalChoices.filter(ch=>ch.years.some(y=>y.year===latestYear&&y.quota>0));
    const yearlyPersonalOddsObj = {};
    if (Number.isInteger(userPts) && userPts >= 0) for (const y of years) {
      const rows = byYear[y].rows.filter(row=>Number(row.pointBalance)===userPts);
      const total = rows.reduce((s,row)=>s+(Number(row.totalApplicants)||0),0);
      const drawn = rows.reduce((s,row)=>s+(Number(row.drawApplicants)||0),0);
      if(total>0) yearlyPersonalOddsObj[y] = 100*drawn/total;
    }
    const harvestKey = `${g.species}||${g.draw}||${g.wmu}`;
    const harvestRec = (AB_HARVEST && harvestKey in AB_HARVEST) ? AB_HARVEST[harvestKey] : null;
    const harvestSuccess = harvestRec !== null ? harvestRec.pct : null;
    const harvestParticipants = harvestRec !== null ? harvestRec.participants : null;

    return {
      species: g.species, wmu: g.wmu, draw: g.draw,
      season: latestAgg.season, quota: latestAgg.quota,
      latestYear, latestOdds, personalOdds, personalRow,
      avgOdds: wavg, histYears, yearlyOddsObj, yearlyPersonalOddsObj, historicalChoices, latestChoices,
      minPtsToDraw, ptBreakdown,
      thresholdStatus, priorityKey, userPts,
      numYears: years.length,
      harvestSuccess, harvestParticipants,
    };
  }).filter(Boolean);
  _abAllCardsCache = result;
  return result;
}

// ── CARD RENDERING ──
function abOddsClass(pct) {
  if (pct >= 20) return 'green';
  if (pct >= 5)  return 'yellow';
  return 'red';
}
function abFmt(v) {
  if (v === null || v === undefined || isNaN(v)) return '—';
  return (v >= 10 ? Math.round(v) : v.toFixed(1)) + '%';
}

let abExpandedCards = new Set();

function abToggleCard(idx) {
  const el = document.getElementById('ab-expand-' + idx);
  const btn = document.getElementById('ab-expbtn-' + idx);
  if (!el) return;
  const open = el.classList.contains('open');
  if (open) { el.classList.remove('open'); if (btn) btn.textContent = '▾ Show details'; }
  else {
    const c = abLastFilteredCards[idx];
    if (c) abFillExpandContent(idx, c);
    el.classList.add('open'); if (btn) btn.textContent = '▴ Hide details';
  }
}

function abToggleSavedCard(key) {
  const el  = document.getElementById('saved-ab-exp-' + key);
  const btn = document.getElementById('saved-ab-expbtn-' + key);
  if (!el) return;
  const open = el.classList.contains('open');
  if (open) { el.classList.remove('open'); if (btn) btn.textContent = '▾ Show details'; }
  else {
    // Fill lazily on first open
    if (!el.dataset.filled) {
      const c = abSavedDraws.find(s => s._key === key);
      if (c) abFillSavedExpandContent(key, c);
    }
    el.classList.add('open'); if (btn) btn.textContent = '▴ Hide details';
  }
}

// Like abFillExpandContent but targets saved-card-specific IDs
function abFillSavedExpandContent(key, c) {
  const el = document.getElementById('saved-ab-exp-' + key);
  if (!el || el.dataset.filled) return;
  el.dataset.filled = '1';

  const harvestFmt = c.harvestSuccess !== null
    ? (c.harvestSuccess >= 10 ? Math.round(c.harvestSuccess) : c.harvestSuccess.toFixed(1)) + '%' : null;

  const ptTable = c.ptBreakdown && c.ptBreakdown.length > 0 ? `
    <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">
      <div class="chart-label" style="margin-bottom:8px">Point level breakdown — ${c.latestYear}</div>
      <table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr style="border-bottom:1px solid var(--border)">
          <th style="text-align:left;color:var(--text-muted);padding:4px 6px;font-weight:600">Pts</th>
          <th style="text-align:right;color:var(--text-muted);padding:4px 6px;font-weight:600">Applied</th>
          <th style="text-align:right;color:var(--text-muted);padding:4px 6px;font-weight:600">Drew</th>
          <th style="text-align:right;color:var(--text-muted);padding:4px 6px;font-weight:600">Odds</th>
        </tr></thead>
        <tbody>${(c.ptBreakdown||[]).map(r => {
          const isUser = !isNaN(c.userPts) && r.pointBalance === c.userPts;
          return `<tr style="${isUser?'background:rgba(74,222,128,.1)':''}">
            <td style="padding:5px 6px;color:${isUser?'#4ade80':'var(--text-primary)'};font-weight:${isUser?'700':'400'}">${r.pointBalance}${isUser?' ★':''}</td>
            <td style="text-align:right;padding:5px 6px;color:var(--text-secondary)">${r.totalApplicants.toLocaleString()}</td>
            <td style="text-align:right;padding:5px 6px;color:var(--text-secondary)">${r.drawApplicants.toLocaleString()}</td>
            <td style="text-align:right;padding:5px 6px;font-weight:600;color:${r.pctDrawn>=20?'#4ade80':r.pctDrawn>=5?'#facc15':'#f87171'}">${abFmt(r.pctDrawn)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>` : '';

  const nYrs = (c.histYears||[]).length;
  const chartYearsABSaved = (c.histYears||[]).filter(h => h.year < c.latestYear);
  const yearlyOddsChartABSaved = Object.fromEntries(chartYearsABSaved.map(h => [h.year, h.odds]));
  const wavgChartSaved = chartYearsABSaved.length > 0 ? chartYearsABSaved.reduce((s,h)=>s+h.odds,0)/chartYearsABSaved.length : c.avgOdds;
  const oddsChart = chartYearsABSaved.length >= 2 ? `
    <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">
      ${buildOddsLineChart(yearlyOddsChartABSaved, 'absaved_'+key, wavgChartSaved, 'Draw odds % by year')}
    </div>` : '';

  const s = (c.species||'').toLowerCase();
  function histChart(histData, labelId) {
    if (!histData) return '';
    const entries = Object.entries(histData)
      .filter(([y]) => String(y).slice(0,4) < '2025')  // exclude incomplete current year
      .sort((a,b) => +a[0] - +b[0]);
    if (entries.length < 2) return '';
    const avg = Math.round(entries.reduce((s,[,v])=>s+v,0)/entries.length);
    return `<div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">
      ${buildGreenBarChart(Object.fromEntries(entries), labelId, 'Harvest success % by year · AVG ' + avg + '%', undefined, c.species, c.wmu)}
    </div>`;
  }

  const elkH      = s === 'elk'       ? histChart(AB_ELK_HISTORY?.[c.wmu],       'svelkh_'+key)      : '';
  const mooseH    = s === 'moose'     ? histChart(AB_MOOSE_HISTORY?.[c.wmu],     'svmoose_'+key)     : '';
  const muleDeerH = ['mule deer','muledeer','mule_deer'].includes(s) ? histChart(AB_MULEDEER_HISTORY?.[c.wmu], 'svmule_'+key) : '';
  const antelopeH = ['antelope','pronghorn','pronghorn antelope'].includes(s) ? histChart(AB_ANTELOPE_HISTORY?.[c.wmu], 'svant_'+key) : '';
  const wtDeerH   = ['white-tailed deer','white tailed deer','whitetail','whitetailed deer','white-tail'].includes(s) ? histChart(AB_WTDEER_HISTORY?.[c.wmu], 'svwt_'+key) : '';

  const seasonLine   = c.season && c.season !== '1' ? `<div class="ei"><div class="ei-label">Season</div><div class="ei-val">${c.season}</div></div>` : '';
  const minPtsLabel  = c.minPtsToDraw !== null ? `<div class="ei"><div class="ei-label">Min pts (${c.latestYear})</div><div class="ei-val">${c.minPtsToDraw} pts</div></div>` : '';

  el.innerHTML = `
    <div class="expand-grid">
      <div class="ei"><div class="ei-label">Draw</div><div class="ei-val">${c.draw}</div></div>
      <div class="ei"><div class="ei-label">WMU</div><div class="ei-val">${c.wmu}</div></div>
      <div class="ei"><div class="ei-label">Latest Odds (${c.latestYear})</div><div class="ei-val">${abFmt(c.latestOdds)}</div></div>
      <div class="ei"><div class="ei-label">${c.latestChoices?.length>1?"Largest choice quota":"Quota"} (${c.latestYear})</div><div class="ei-val">${c.quota}</div></div>
      ${seasonLine}${minPtsLabel}
      ${c.harvestSuccess !== null ? `<div class="ei"><div class="ei-label">Harvest Success Rate</div><div class="ei-val" style="color:${c.harvestSuccess>=50?'#4ade80':c.harvestSuccess>=25?'#facc15':'#f87171'}">${harvestFmt}</div></div>` : ''}
    </div>
    ${oddsChart}${elkH}${mooseH}${muleDeerH}${antelopeH}${wtDeerH}${ptTable}`;
}

function abRenderCards(cards) {
  const grid = document.getElementById('abCardsGrid');
  if (!grid) return;
  const countEl = document.getElementById('abCountDisplay');
  if (countEl) countEl.textContent = cards.length.toLocaleString();

  // Inject view toggle button into topbar if not present
  if (!document.getElementById('abViewToggleBtn')) {
    const topbar = document.querySelector('.draws-topbar');
    if (topbar) {
      const btn = document.createElement('button');
      btn.id = 'abViewToggleBtn';
      btn.title = 'Switch to list view';
      btn.onclick = abToggleView;
      btn.style.cssText = 'display:flex;align-items:center;gap:5px;padding:7px 12px;background:var(--bg-secondary);border:1.5px solid var(--border);border-radius:8px;color:var(--text-secondary);font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;flex-shrink:0;transition:color .15s,border-color .15s';
      btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg> List`;
      btn.onmouseenter = () => { btn.style.color = 'var(--text-primary)'; btn.style.borderColor = 'var(--text-muted)'; };
      btn.onmouseleave = () => { btn.style.color = 'var(--text-secondary)'; btn.style.borderColor = 'var(--border)'; };
      topbar.appendChild(btn);
    }
  }

  if (cards.length === 0) {
    grid.innerHTML = '<div class="empty"><div class="empty-title">No draws match your filters</div><p>Try adjusting species, WMU, or odds.</p></div>';
    return;
  }

  // ── Build card shell HTML (no expand content — rendered lazily on open) ──
  function buildAbCardShell(c, i) {
    const displayOdds = c.personalOdds !== null ? c.personalOdds : c.latestOdds;
    const cls = abOddsClass(displayOdds);
    const isPersonal = c.personalOdds !== null;

    const histAvg = computeABHarvestAvgCached(c.species, c.wmu);
    const histAvgFmt = histAvg !== null ? histAvg + '%' : null;
    const histAvgCls = histAvg !== null ? (histAvg >= 50 ? 'fill-high' : histAvg >= 25 ? 'fill-mid' : 'fill-low') : null;
    const harvestBadgeVisible = histAvgFmt !== null
      ? `<span class="fill-badge ${histAvgCls}" data-tooltip="Harvest Success Rate: % of drawn hunters who reported harvesting an animal, WMU-level historical average across up to ten available reporting years; not necessarily specific to this draw choice."><span class="fill-pct">${histAvgFmt}</span><span class="fill-sub">&nbsp;WMU Harvest</span></span>`
      : `<span class="fill-badge fill-none"><span class="fill-sub">No Harvest Data</span></span>`;

    const threshBadge = (() => {
      if (!abProfile) return '';
      const colors = { above:'#4ade80', at:'#facc15', below:'#f87171', no_data:'#6b7a8d', no_profile:'#6b7a8d' };
      const labels = { above:'Above Point Threshold', at:'At Point Threshold', below:'Below Point Threshold', no_data:'No threshold data', no_profile:'Set your pts' };
      const col = colors[c.thresholdStatus] || '#6b7a8d';
      const lbl = labels[c.thresholdStatus] || '';
      return `<span style="font-size:10px;font-weight:600;color:${col};margin-top:3px;display:block">${lbl}</span>`;
    })();

    const abClassLabel = (() => {
      const d = (c.draw || '').toLowerCase();
      if (d.includes('antlerless') || d.includes('cow')) return 'Antlerless';
      if (d.includes('antlered') || d.includes('bull')) return 'Antlered';
      return 'Any';
    })();

    return `<div class="card ${cls}" style="position:relative;cursor:pointer" data-abidx="${i}" onclick="abToggleCard(${i})">
  <button class="star-btn ${abIsStarred(c) ? 'starred' : ''}" data-abidx="${i}" onclick="event.stopPropagation();abToggleStar(${i})" title="Save draw" style="${abIsStarred(c) ? '' : 'opacity:.55'}">★</button>
  <div class="card-header">
    <div style="flex:1;min-width:0">
      <div class="card-species">${c.species}</div>
      <div class="card-class">${c.draw.replace(/ Draw$/i, "")}&nbsp;·&nbsp;WMU ${c.wmu}</div>
      ${harvestBadgeVisible}
      ${threshBadge}
    </div>
    <div class="odds-badge" style="flex-shrink:0" data-tooltip="${isPersonal ? 'Observed share drawn at the priority level shown.' : 'Observed share of applicants drawn in the most recent year in the dataset.'}">
      <div class="odds-pct">${abFmt(displayOdds)}</div>
      <div class="odds-ratio">${abDrawOddsBasis(c)}</div>
    </div>
  </div>
  <div class="card-info">
    <div class="ci"><div class="ci-label">Draw choices (${c.latestYear})</div><div class="ci-val hl">${c.latestChoices.map(ch=>ch.choice).join(", ") || "Not recorded"}</div></div>
    ${c.minPtsToDraw !== null ? `<div class="ci"><div class="ci-label">Min Pts (${c.latestYear})</div><div class="ci-val">${c.minPtsToDraw} pts</div></div>` : ''}

  </div>
  <div class="card-footer">
    <div class="cf-item" style="min-width:0;flex:1;overflow:hidden">
      <svg width="11" height="11" viewBox="0 0 12 12" fill="none"><rect x="1" y="2" width="10" height="9" rx="1.2" stroke="currentColor" stroke-width="1.2"/><path d="M4 1v2M8 1v2M1 5h10" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${c.latestChoices.length>1?'Multiple historical seasons':c.season && c.season !== '1' ? c.season : 'Historical season unavailable'}</span>
    </div>
    <div style="flex-shrink:0">${typeof renderDriveTimePill === 'function' ? renderDriveTimePill('AB', c.wmu) : ''}</div>
  </div>
  <button class="expand-toggle" id="ab-expbtn-${i}" onclick="event.stopPropagation();abToggleCard(${i})">▾ Hunt details &amp; boundaries</button>
  <div class="card-expand" id="ab-expand-${i}"><div class="ab-expand-placeholder" style="padding:12px;color:var(--text-muted);font-size:12px">Loading details…</div></div>
</div>`;
  }

  // ── Chunked render — paint first 30 cards immediately, rest in batches ──
  const CHUNK = 30;
  const first = cards.slice(0, CHUNK);
  grid.innerHTML = first.map((c, i) => buildAbCardShell(c, i)).join('');

  if (cards.length > CHUNK) {
    let offset = CHUNK;
    function renderNextChunk() {
      if (offset >= cards.length) return;
      const batch = cards.slice(offset, offset + CHUNK);
      const frag = document.createDocumentFragment();
      const tmp = document.createElement('div');
      tmp.innerHTML = batch.map((c, j) => buildAbCardShell(c, offset + j)).join('');
      while (tmp.firstChild) frag.appendChild(tmp.firstChild);
      grid.appendChild(frag);
      offset += CHUNK;
      if (offset < cards.length) requestAnimationFrame(renderNextChunk);
    }
    requestAnimationFrame(renderNextChunk);
  }

  // Re-apply current view mode after re-render
  if (abViewMode === 'list') {
    grid.style.gridTemplateColumns = '1fr';
    // In list mode expand all cards lazily
    requestAnimationFrame(() => {
      cards.forEach((c, i) => {
        const el = document.getElementById('ab-expand-' + i);
        if (el) {
          el.classList.add('open');
          abFillExpandContent(i, c);
        }
        const b = document.getElementById('ab-expbtn-' + i);
        if (b) b.textContent = '▴ Hide details';
      });
    });
  }
}

// ── Lazy expand content — only built when a card is actually opened ──
function abFillExpandContent(idx, c) {
  const el = document.getElementById('ab-expand-' + idx);
  if (!el || el.dataset.filled) return; // already filled
  el.dataset.filled = '1';

  const harvestFmt = c.harvestSuccess !== null
    ? (c.harvestSuccess >= 10 ? Math.round(c.harvestSuccess) : c.harvestSuccess.toFixed(1)) + '%' : null;

  const ptTable = c.ptBreakdown.length > 0 ? `
    <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">
      <div class="chart-label" style="margin-bottom:8px">Point level breakdown — ${c.latestYear}</div>
      <table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr style="border-bottom:1px solid var(--border)">
          <th style="text-align:left;color:var(--text-muted);padding:4px 6px;font-weight:600">Pts</th>
          <th style="text-align:right;color:var(--text-muted);padding:4px 6px;font-weight:600">Applied</th>
          <th style="text-align:right;color:var(--text-muted);padding:4px 6px;font-weight:600">Drew</th>
          <th style="text-align:right;color:var(--text-muted);padding:4px 6px;font-weight:600">Odds</th>
        </tr></thead>
        <tbody>${c.ptBreakdown.map(r => {
          const isUser = !isNaN(c.userPts) && r.pointBalance === c.userPts;
          return `<tr style="${isUser?'background:rgba(74,222,128,.1)':''}">
            <td style="padding:5px 6px;color:${isUser?'#4ade80':'var(--text-primary)'};font-weight:${isUser?'700':'400'}">${r.pointBalance}${isUser?' ★':''}</td>
            <td style="text-align:right;padding:5px 6px;color:var(--text-secondary)">${r.totalApplicants.toLocaleString()}</td>
            <td style="text-align:right;padding:5px 6px;color:var(--text-secondary)">${r.drawApplicants.toLocaleString()}</td>
            <td style="text-align:right;padding:5px 6px;font-weight:600;color:${r.pctDrawn>=20?'#4ade80':r.pctDrawn>=5?'#facc15':'#f87171'}">${abFmt(r.pctDrawn)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>` : '';

  const nYrs = c.histYears.length;
  // Exclude the latest year from the chart — it's already shown as the badge number
  const chartYearsAB = c.histYears.filter(h => h.year < c.latestYear);
  const yearlyOddsChartAB = Object.fromEntries(chartYearsAB.map(h => [h.year, h.odds]));
  const wavgChart = chartYearsAB.length > 0 ? chartYearsAB.reduce((s,h)=>s+h.odds,0)/chartYearsAB.length : c.avgOdds;
  const oddsChart = chartYearsAB.length >= 2 ? `
    <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">
      ${buildOddsLineChart(yearlyOddsChartAB, 'ab'+idx, wavgChart, 'Draw odds % by year')}
    </div>` : '';

  const s = (c.species||'').toLowerCase();
  function histChart(histData, labelId) {
    if (!histData) return '';
    const entries = Object.entries(histData)
      .filter(([y]) => String(y).slice(0,4) < '2025')  // exclude incomplete current year
      .sort((a,b) => +a[0] - +b[0]);
    if (entries.length < 2) return '';
    const avg = Math.round(entries.reduce((s,[,v])=>s+v,0)/entries.length);
    const oddsObj = Object.fromEntries(entries);
    return `<div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">
      ${buildGreenBarChart(oddsObj, labelId, 'WMU ' + c.wmu + ' Harvest Success %  ·  AVG ' + avg + '%', undefined, c.species, c.wmu)}
    </div>`;
  }
  const elkH = s === 'elk' ? histChart(AB_ELK_HISTORY?.[c.wmu], 'elkh'+idx) : '';
  const mooseH = s === 'moose' ? histChart(AB_MOOSE_HISTORY?.[c.wmu], 'moosehist'+idx) : '';
  const muleDeerH = ['mule deer','muledeer','mule_deer'].includes(s) ? histChart(AB_MULEDEER_HISTORY?.[c.wmu], 'muledeerhist'+idx) : '';
  const antelopeH = ['antelope','pronghorn','pronghorn antelope'].includes(s) ? histChart(AB_ANTELOPE_HISTORY?.[c.wmu], 'antelopehist'+idx) : '';
  const wtDeerH = ['white-tailed deer','white tailed deer','whitetail','whitetailed deer','white-tail'].includes(s) ? histChart(AB_WTDEER_HISTORY?.[c.wmu], 'wtdeerhist'+idx) : '';
  const bisonH = (() => {
    if (!s.includes('bison') || !AB_BISON_HISTORY || AB_BISON_HISTORY.length < 2) return '';
    const bisonFiltered = AB_BISON_HISTORY.filter(r => String(r.season).slice(0,4) < '2025');
    if (bisonFiltered.length < 2) return '';
    const avg = Math.round(bisonFiltered.reduce((a,r)=>a+r.pct,0)/bisonFiltered.length);
    const oddsObj = Object.fromEntries(bisonFiltered.map(r=>[r.season, r.pct]));
    return `<div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">
      ${buildGreenBarChart(oddsObj, 'bisonhist'+idx, 'Harvest success % (open seasons) · AVG ' + avg + '%', undefined, c.species, c.wmu)}
    </div>`;
  })();

  const catDef = AB_PRIORITY_CATS.find(x => x.key === c.priorityKey);
  const catLabel = catDef ? catDef.label : 'Category not mapped';
  const userPtsLabel = abProfile && c.priorityKey
    ? (!isNaN(c.userPts) && c.userPts >= 0
      ? `<div class="ei"><div class="ei-label">Your Priority (${catLabel})</div><div class="ei-val" style="color:#4ade80">${c.userPts} pts</div></div>`
      : `<div class="ei"><div class="ei-label">Your Priority</div><div class="ei-val" style="color:var(--text-muted)">Not set — <a href="#" onclick="event.stopPropagation();event.preventDefault();showPage('abProfile')" style="color:#4a7fd4">edit profile</a></div></div>`)
    : '';
  const minPtsLabel = c.minPtsToDraw !== null
    ? `<div class="ei"><div class="ei-label">Lowest drawn priority (${c.latestYear})</div><div class="ei-val">${c.minPtsToDraw} pts</div></div>` : '';
  const seasonLine = c.season && c.season !== '1'
    ? `<div class="ei"><div class="ei-label">Season</div><div class="ei-val">${c.season}</div></div>` : '';

  el.innerHTML = `
    <div class="expand-grid">
      <div class="ei"><div class="ei-label">Draw Code</div><div class="ei-val">${c.draw}</div></div>
      <div class="ei"><div class="ei-label">WMU</div><div class="ei-val">${c.wmu}</div></div>
      <div class="ei"><div class="ei-label">${c.latestChoices?.length>1?"Largest choice quota":"Quota"} (${c.latestYear})</div><div class="ei-val">${c.quota}</div></div>
      ${seasonLine}${minPtsLabel}
      ${c.harvestSuccess !== null ? `<div class="ei"><div class="ei-label">2024 Special Licence Harvest Success Rate</div><div class="ei-val" style="color:${c.harvestSuccess>=50?'#4ade80':c.harvestSuccess>=25?'#facc15':'#f87171'}">${harvestFmt}${c.harvestParticipants ? ` <span style="font-size:10px;font-weight:400;color:var(--text-muted)">(${c.harvestParticipants.toLocaleString()} tags)</span>` : ''}</div></div>` : ''}
      ${userPtsLabel}
    </div>
    ${elkH}${mooseH}${muleDeerH}${antelopeH}${wtDeerH}${bisonH}${ptTable}${oddsChart}
    ${(() => {
      const wu = getABTerrain(c.species, c.wmu);
      if (!wu) return '';
      const cleanText = t => (t||'').replace(/\u2014/g,'-').replace(/\u2013/g,'-').replace(/\u2018|\u2019/g,"'").replace(/\u201C|\u201D/g,'"');
      const parts = wu.split('|||');
      const terrainTxt = cleanText(parts[0]);
      const accessTxt = cleanText(parts[1]);
      const terrainId = 'ab-terrain-' + idx;
      return `<div class="dd-card dd-writeup" style="margin-top:14px">
        <div class="dd-card-title" onclick="event.stopPropagation();(function(){var b=document.getElementById('${terrainId}');var a=document.getElementById('${terrainId}-arrow');if(b){b.style.display=b.style.display==='none'?'':'none';a.textContent=b.style.display==='none'?'▾':'▴';}})();" style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;user-select:none">
          <span>✦ Terrain &amp; Access</span><span id="${terrainId}-arrow" style="font-size:11px;color:var(--text-muted)">▾</span>
        </div>
        <div id="${terrainId}" style="display:none">
          ${terrainTxt ? `<div class="dd-wu-section"><div class="dd-wu-label">Terrain &amp; conditions</div><div class="dd-wu-body">${terrainTxt}</div></div>` : ''}
          ${accessTxt ? `<div class="dd-wu-section"><div class="dd-wu-label">Access &amp; what to expect</div><div class="dd-wu-body">${accessTxt}</div></div>` : ''}
        </div>
      </div>`;
    })()}`;
}


// ── AB APPLY FILTERS ──
function abApplyFilters() {
  if (AB_DATA.length === 0) return;
  const cards = buildABCards();
  const thresh = AB_ODDS_STEPS[abMinOdds] || 0;

  let results = cards.filter(c => {
    if (abSelSpecies.size > 0 && !abSelSpecies.has(c.species)) return false;
    if (abSelWMU.size > 0 && !abSelWMU.has(c.wmu)) return false;
    if (abSelClass.size > 0) {
      const d = (c.draw || '').toLowerCase();
      const match = [...abSelClass].some(cl => {
        if (cl === 'Antlered') return (d.includes('antlered') || d.includes('bull')) && !d.includes('antlerless');
        if (cl === 'Antlerless') return d.includes('antlerless') || d.includes('cow');
        if (cl === 'Any') return !d.includes('antlered') && !d.includes('antlerless') && !d.includes('bull') && !d.includes('cow');
        return false;
      });
      if (!match) return false;
    }
    const odds = c.personalOdds !== null ? c.personalOdds : c.latestOdds;
    if (odds < thresh) return false;
    if (abMinHarvest > 0) {
      const hv = computeABHarvestAvgCached(c.species, c.wmu);
      if (hv === null || hv < abMinHarvest) return false;
    }
    if (abProfileFilter === 'has_profile' && isNaN(c.userPts)) return false;
    if (abProfileFilter === 'above_threshold' && c.thresholdStatus !== 'above') return false;
    if (abProfileFilter === 'below_threshold' && c.thresholdStatus !== 'below') return false;
    return true;
  });

  if (abSortMode === 'odds') results.sort((a,b) => {
    const ao = a.personalOdds !== null ? a.personalOdds : a.latestOdds;
    const bo = b.personalOdds !== null ? b.personalOdds : b.latestOdds;
    return bo - ao;
  });
  else if (abSortMode === 'harvest') results.sort((a,b) => (b.harvestSuccess??-1)-(a.harvestSuccess??-1));
  else if (abSortMode === 'points') results.sort((a,b)=>(a.minPtsToDraw??9999)-(b.minPtsToDraw??9999));

  abLastFilteredCards = results;
  abRenderCards(results);
  abBuildClassChips();
  abBuildSidebarChips();
  abBuildWMUList();
  abUpdateOddsDisplay();
  const _abSpecies = abSelSpecies.size === 1 ? [...abSelSpecies][0] : (abSelSpecies.size === 0 ? 'All' : 'Multiple');
  if (window.HS && window.HS.trackSearch) window.HS.trackSearch('AB', _abSpecies, 'filter_ab');
}

function abBuildClassChips() {
  const wrap = document.getElementById('abClassChips');
  if (!wrap) return;
  wrap.innerHTML = ['Antlered','Antlerless','Any'].map(c =>
    `<button class="chip ${abSelClass.has(c)?'active':''}" onclick="event.stopPropagation();abToggleClass('${c}')">${c}</button>`
  ).join('');
  const cl = document.getElementById('abClearClass');
  if (cl) cl.classList.toggle('visible', abSelClass.size > 0);
}
function abToggleClass(c) {
  abSelClass.has(c) ? abSelClass.delete(c) : abSelClass.add(c);
  abApplyFilters();
}

function abBuildSidebarChips() {
  const wrap = document.getElementById('abSpeciesChips');
  if (!wrap) return;
  const all = [...new Set(AB_DATA.map(r => r.species))].sort();
  wrap.innerHTML = all.map(s =>
    `<button class="chip ${abSelSpecies.has(s)?'active':''}" onclick="event.stopPropagation();abToggleSpecies('${s}')">${s}</button>`
  ).join('');
}
function abToggleSpecies(s) {
  abSelSpecies.has(s) ? abSelSpecies.delete(s) : abSelSpecies.add(s);
  if (typeof abUpdateMapStyles === 'function') abUpdateMapStyles();
  abApplyFilters();
}
function abBuildWMUList() {
  const list = document.getElementById('abWMUList');
  if (!list) return;
  const wmus = [...new Set(AB_DATA.map(r => r.wmu))].sort((a,b)=>parseInt(a)-parseInt(b));
  const sel = abSelWMU.size === 1 ? [...abSelWMU][0] : '';

  // Map toggle button + panel injected above the dropdown
  // Preserve open state if map was already open before this re-render
  const panelWasOpen = abMapOpen;
  const mapPanelHtml = `
    <button id="abMapToggleBtn" onclick="abToggleMap()"
      style="width:100%;padding:8px 10px;margin-bottom:8px;background:${panelWasOpen ? 'rgba(74,222,128,.18)' : 'rgba(74,222,128,.08)'};border:1.5px solid rgba(74,222,128,.25);border-radius:8px;color:#4ade80;font-size:12px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;transition:background .15s">
      ${panelWasOpen
        ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg> Close Map`
        : `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg> Filter by Map`
      }
    </button>
    <div id="abMapPanel" style="display:${panelWasOpen ? 'block' : 'none'};margin-bottom:10px">
      <div id="abLeafletMap" style="height:320px;border-radius:10px;overflow:hidden;border:1.5px solid var(--border);position:relative;transition:outline .15s"><div id="abMapScrollHint" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:1000;opacity:0;transition:opacity .3s"><div style="background:rgba(0,0,0,.72);color:#fff;font-size:12px;font-weight:600;padding:7px 14px;border-radius:20px">Pinch or scroll to zoom</div></div></div>
      <div id="abMapChips" style="display:flex;flex-wrap:wrap;gap:5px;margin-top:7px;min-height:18px">
        <span style="font-size:11px;color:var(--text-muted)">Click zones to filter</span>
      </div>
    </div>`;

  list.innerHTML = mapPanelHtml + `<select aria-label="Alberta wildlife management unit" onchange="abSelectWMU(this.value)"
    style="width:100%;padding:8px 10px;background:var(--bg-primary);border:1.5px solid var(--border);border-radius:8px;color:var(--text-primary);font-size:13px;cursor:pointer;margin-top:4px">
    <option value="">All WMUs</option>
    ${wmus.map(w=>`<option value="${w}" ${w===sel?'selected':''}>${w}</option>`).join('')}
  </select>`;

  // If map was open before re-render, re-init Leaflet into the fresh container
  if (panelWasOpen) {
    const container = document.getElementById('abLeafletMap');
    if (container && !container._leaflet_id) {
      // Container was replaced — must re-init Leaflet
      abMapInitialized = false;
      abLeafletMapInstance = null;
      abWmuGeoLayer = null;
      abInitLeafletMap();
    } else {
      setTimeout(() => abLeafletMapInstance && abLeafletMapInstance.invalidateSize(), 150);
    }
    abUpdateMapChips();
  }
}
function abSelectWMU(w) {
  abSelWMU.clear();
  if (w) abSelWMU.add(w);
  abUpdateMapStyles();
  abApplyFilters();
}
function abToggleWMU(w) {
  abSelWMU.has(w) ? abSelWMU.delete(w) : abSelWMU.add(w);
  abUpdateMapStyles();
  abApplyFilters();
}
function abOnSlider(v) {
  abMinOdds = parseInt(v);
  abUpdateOddsDisplay();
  abApplyFilters();
}
function abUpdateOddsDisplay() {
  const val = AB_ODDS_STEPS[abMinOdds]||0;
  const d=document.getElementById('abOddsDisplay'),u=document.getElementById('abOddsUnit'),s=document.getElementById('abOddsSubLabel');
  if(d) d.textContent = val===0?'Any':val+'%';
  if(u) u.textContent = val>0?'+':'';
  if(s) s.textContent = val===0?'All draws':'Min '+val+'% odds';
}

function abToggleView() {
  abViewMode = abViewMode === 'grid' ? 'list' : 'grid';
  const grid = document.getElementById('abCardsGrid');
  const btn = document.getElementById('abViewToggleBtn');
  if (!grid) return;

  if (abViewMode === 'list') {
    grid.style.gridTemplateColumns = '1fr';
    if (btn) {
      btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg> Grid`;
      btn.title = 'Switch to grid view';
    }
    // Auto-expand all cards
    document.querySelectorAll('#abCardsGrid .card-expand').forEach((el, i) => {
      el.classList.add('open');
      const c = abLastFilteredCards[i];
      if (c) abFillExpandContent(i, c);
      const btn2 = document.getElementById('ab-expbtn-' + i);
      if (btn2) btn2.textContent = '▴ Hide details';
    });
  } else {
    grid.style.gridTemplateColumns = '';
    if (btn) {
      btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg> List`;
      btn.title = 'Switch to list view';
    }
    // Collapse all cards
    document.querySelectorAll('#abCardsGrid .card-expand').forEach((el, i) => {
      el.classList.remove('open');
      const btn2 = document.getElementById('ab-expbtn-' + i);
      if (btn2) btn2.textContent = '▾ Show details';
    });
  }
}

function abSetSort(mode) {
  abSortMode = mode;
  ['odds','harvest','season','points'].forEach(m => {
    const btn = document.getElementById('abSort'+m.charAt(0).toUpperCase()+m.slice(1)+'Btn');
    if(btn) btn.classList.toggle('active', m===mode);
  });
  abApplyFilters();
}
function abSidebarClearFilter(type) {
  if(type==='species') abSelSpecies.clear();
  if(type==='class') { abSelClass.clear(); abBuildClassChips(); }
  if(type==='wmu') { abSelWMU.clear(); abBuildWMUList(); }
  abApplyFilters();
}
function abResetAll() {
  abSelSpecies.clear(); abSelWMU.clear(); abMinOdds=0; abMinHarvest=0; abProfileFilter='all';
  const sl=document.getElementById('abOddsSlider'); if(sl) sl.value=0;
  abApplyFilters();
}

// ── PROFILE BANNER ──
function renderAbProfileBanner() {
  const el = document.getElementById('abProfileBanner');
  if (!el) return;
  if (!abProfile) {
    el.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 16px;background:rgba(74,111,212,.12);border-bottom:1px solid rgba(74,111,212,.2)">
      <span style="font-size:12px;color:#7aa3f5">⚠ No Alberta profile set — results show aggregate odds</span>
      <button onclick="showPage('abProfile')" style="font-size:11px;font-weight:600;color:#4a7fd4;background:none;border:none;cursor:pointer;padding:4px 8px">Set Up Profile →</button>
    </div>`;
  } else {
    const catCount = AB_PRIORITY_CATS.filter(c => {
      const v = parseInt(abProfile.priorities[c.key]);
      return !isNaN(v) && v > 0;
    }).length;
    const resLabels = { ab_resident:'AB Resident', non_resident_canadian:'Non-resident Canadian', non_resident_alien:'Non-resident Alien' };
    const res = resLabels[abProfile.residencyStatus] || abProfile.residencyStatus;
    const host = abProfile.hasHost ? 'Host: Yes' : 'Host: No';
    el.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 16px;background:rgba(74,222,128,.07);border-bottom:1px solid rgba(74,222,128,.15)">
      <span style="font-size:12px;color:#4ade80;font-weight:500">✓ ${res} · ${host} · ${catCount} categories set</span>
      <button onclick="showPage('abProfile')" style="font-size:11px;font-weight:600;color:#4ade80;background:none;border:none;cursor:pointer;padding:4px 8px">Edit Profile</button>
    </div>`;
  }
}



/* 2026 official Alberta draw boundaries and observed priority research.
 * Historical card identity remains unchanged. Select a draw choice to see its
 * specific observed statistics and its separately dated official boundary.
 */
(function(){
  'use strict';
  const codes={'antelope archery':10,'non trophy antelope':11,'trophy antelope':12,'antlered mule deer':13,'antlerless mule deer':14,'antlered white tailed deer':15,'antlerless white tailed deer':16,'camp wainwright deer':17,'antlered elk':18,'antlerless elk':19,'wmu 300 elk':21,'antlerless moose':27,'calf moose':28,'non trophy sheep':29,'wmu 410 trophy sheep':30,'nr trophy sheep':31,'wild turkey':32,'antlered moose':33,'wmu 437 trophy sheep':34,'mountain goat':35,'wmu 408 trophy sheep':36,'wmu 444/446 trophy sheep':37,'wmu 438 trophy sheep':38,'wmu 212 antlerless elk':40,'either sex elk':41};
  const category=s=>codes[String(s||'').toLowerCase().replace(/-/g,' ').replace(/\s+draw$/,'').replace(/\s+/g,' ').trim()];
  const root='/ab-hunt-zones/';
  let indexPromise=null, activeMap=null, serial=0, mapRequest=0;
  function index(){
    if(!indexPromise) indexPromise=fetch(root+'index.json').then(r=>{if(!r.ok)throw Error('Boundary index unavailable');return r.json()}).then(x=>{if(x.metadata?.edition!==2026||!x.choices)throw Error('Unreviewed dataset');return x}).catch(e=>{indexPromise=null;throw e});
    return indexPromise;
  }
  function node(tag,text,cls){const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el}
  function clearMap(){if(!activeMap)return;const {map,container,observer,status,load,sat,topo}=activeMap;activeMap=null;observer?.disconnect();container._hsCollapseMap?.();map.remove();container.replaceChildren();container.hidden=true;container.style.display='none';sat.hidden=topo.hidden=true;load.disabled=false;status.textContent='View boundary map';}
  function historyFor(c){
    if(c.latestChoices?.length)return c.latestChoices;
    // Old saved cards must resolve against the live historical catalogue.
    const fresh=buildABCards().find(x=>x.species===c.species&&x.draw===c.draw&&x.wmu===c.wmu);
    return fresh?.latestChoices||[];
  }
  function observed(y,p){const row=y?.points.find(v=>v.pointBalance===p&&v.totalApplicants>0);return row?{pct:100*row.drawApplicants/row.totalApplicants,...row}:null}
  const css=node('style');
  css.textContent='.hs-ab-research{margin:12px 0;padding:14px;border:1px solid var(--border);border-radius:10px;background:var(--bg-secondary);min-width:0}.hs-ab-research h3{font-size:17px;margin:0 0 8px;color:var(--text-primary)}.hs-ab-research p{font-size:13px;line-height:1.5;color:var(--text-secondary);margin:8px 0}.hs-ab-research label{display:block;font-size:13px;margin:8px 0;color:var(--text-secondary)}.hs-ab-research select,.hs-ab-research button{min-height:44px;border:1px solid var(--border);border-radius:7px;padding:8px 11px;background:var(--bg-primary,#161a17);color:var(--text-primary);font:inherit;max-width:100%}.hs-ab-research button{cursor:pointer}.hs-ab-research .hs-ab-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:9px 0}.hs-ab-research .hs-ab-tile{border:1px solid var(--border);border-radius:7px;padding:9px;overflow-wrap:anywhere;font-size:12px;color:var(--text-secondary)}.hs-ab-research .hs-ab-tile strong{display:block;font-size:19px;color:var(--text-primary);margin:5px 0}.hs-ab-research .hs-ab-zone-map{height:280px;width:100%;border-radius:8px;background:#171e19;overflow:hidden}.hs-ab-research .hs-ab-map-tools{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.hs-ab-research a{color:#83b6e7}.hs-ab-research table{width:100%;font-size:12px;border-collapse:collapse}.hs-ab-research td,.hs-ab-research th{text-align:left;padding:6px;border-bottom:1px solid var(--border)}@media(max-width:480px){.hs-ab-research{padding:10px}.hs-ab-research .hs-ab-tile{padding:7px}.hs-ab-research .hs-ab-tile strong{font-size:17px}}';
  document.head.append(css);
  function mount(parent,c,detail){
    if(!parent||parent.querySelector('.hs-ab-research'))return;
    const panel=node('section',null,'hs-ab-research');
    panel.addEventListener('click',e=>e.stopPropagation());
    panel.append(node('h3','Hunt boundary · 2026'));
    const intro=node('p','Official Alberta Special Licence boundary. Draw statistics and season dates below are historical, not current legal authorization.');
    panel.append(intro);
    if(window.HSResearchPreview?.locked('AB',c)){
      panel.append(node('p','Unlock hunt research on the hunt detail page to view the detailed boundary and priority analysis.'));
      if(!detail){
        const open=node('button','Open hunt details');open.type='button';
        open.onclick=()=>openABDrawDetailByKey(c.draw,c.wmu);
        panel.append(open);
      }
      parent.prepend(panel);return;
    }
    const choices=historyFor(c), code=category(c.draw);
    if(!choices.length||!code){panel.append(node('p','No verified draw-choice identifier is available for this historical hunt.'));parent.prepend(panel);return}
    const choiceLabel=node('label','Draw choice');
    const select=node('select');select.setAttribute('aria-label','Draw choice');
    for(const ch of choices){const opt=node('option',ch.label||ch.choice);opt.value=ch.choice;select.append(opt)}
    choiceLabel.append(select);panel.append(choiceLabel);
    const status=node('p','Select a draw choice to view its official map.');status.setAttribute('role','status');panel.append(status);
    const mapTools=node('div',null,'hs-ab-map-tools'),load=node('button','View boundary map'),sat=node('button','Satellite'),topo=node('button','Topo');for(const btn of [load,sat,topo])btn.type='button';sat.hidden=topo.hidden=true;mapTools.append(load,sat,topo);panel.append(mapTools);
    const mapEl=node('div',null,'hs-ab-zone-map');mapEl.id='hs-ab-choice-map-'+(++serial);mapEl.hidden=true;panel.append(mapEl);
    const desc=node('p');panel.append(desc);
    const source=node('a','Official 2026 draw boundaries');source.href='https://open.alberta.ca/opendata/gda-7383f3fd-bc20-4448-8f15-d9969c291a73';source.target='_blank';source.rel='noopener noreferrer';panel.append(source);
    const reg=node('a','2026 regulations and draw booklet');reg.href='https://www.albertaregulations.ca/hunting-draws-pdf.html';reg.target='_blank';reg.rel='noopener noreferrer';const line=node('p');line.append(reg);panel.append(line);
    const analytics=node('div');panel.append(analytics);
    function renderAnalytics(){
      analytics.replaceChildren();
      const ch=choices.find(x=>x.choice===select.value), years=ch?.years||[], y=years.find(v=>v.year===c.latestYear);
      if(!y)return;
      if(window.HSResearchPreview?.locked('AB',c))return;
      analytics.append(node('h3','Priority point analysis · '+y.year));
      const tiles=node('div',null,'hs-ab-tiles');
      for(const [label,value] of [['Observed draw odds',y.total?abFmt(100*y.drawn/y.total):'—'],['Lowest drawn priority',y.minPriority==null?'—':y.minPriority+' pts'],['Historical quota',String(y.quota)]]){
        const tile=node('div',label,'hs-ab-tile');tile.append(node('strong',value));tiles.append(tile)
      }
      analytics.append(tiles);
      if(y.seasons.length)analytics.append(node('p','Historical season: '+y.seasons.join(' · ')));
      const label=node('label','Explore a priority level'),points=node('select');points.setAttribute('aria-label','Priority points');
      const levels=[...new Set(years.flatMap(v=>v.points.map(p=>p.pointBalance)))].sort((a,b)=>a-b);
      for(const p of levels){const opt=node('option',p+' points');opt.value=String(p);points.append(opt)}
      if(levels.includes(c.userPts))points.value=String(c.userPts);
      label.append(points);analytics.append(label);
      const result=node('p');result.setAttribute('role','status');analytics.append(result);
      const history=node('details');history.append(node('summary','Historical priority thresholds'));const table=node('table'),head=node('tr');for(const t of ['Year','Min. priority','Observed odds'])head.append(node('th',t));const thead=node('thead');thead.append(head);table.append(thead);const tbody=node('tbody');table.append(tbody);history.append(table);analytics.append(history);
      function update(){const p=Number(points.value),v=observed(y,p);result.textContent=v?abFmt(v.pct)+' observed at '+p+' points ('+v.drawApplicants+' / '+v.totalApplicants+' applicants). Not a forecast.':'No observed applicants at this priority in '+y.year+'.';tbody.replaceChildren();for(const yr of [...years].reverse()){const row=node('tr'),val=observed(yr,p);for(const t of [yr.year,yr.minPriority??'—',val?abFmt(val.pct):'—'])row.append(node('td',String(t)));tbody.append(row)}}
      points.addEventListener('change',update);update();
    }
    let request=0;
    async function drawMap(){
      const version=++request, globalVersion=++mapRequest, selected=select.value, key=code+'-'+selected;
      clearMap();load.disabled=true;status.textContent='Loading official boundary…';desc.textContent='';mapEl.hidden=true;sat.hidden=topo.hidden=true;
      try{
        const data=await index(),entry=data.choices[key];
        if(version!==request||globalVersion!==mapRequest||!panel.isConnected){if(version===request)status.textContent='View boundary map';return;}
        if(!entry){status.textContent='No matching 2026 boundary for this historical draw choice. It may have changed or closed.';return}
        if(!/^\d+-\d{3}\.geojson$/.test(entry.file)||entry.file!==key+'.geojson')throw Error('Invalid boundary reference');
        const response=await fetch(root+entry.file);if(!response.ok)throw Error('Map asset unavailable');const geo=await response.json();
        if(version!==request||globalVersion!==mapRequest||!panel.isConnected)return;
        if(!geo.features?.length||geo.features.some(f=>f.properties?.drawCode!==code||f.properties?.drawChoice!==selected))throw Error('Boundary identity mismatch');
        if(typeof L==='undefined')throw Error('Map library unavailable');
        if(!panel.getClientRects().length)return;
        mapEl.hidden=false;mapEl.style.display='block';
        const map=L.map(mapEl,{scrollWheelZoom:false,attributionControl:true});
        let tiles=null;
        const token=typeof MAPBOX_TOKEN!=='undefined'?MAPBOX_TOKEN:'';
        function style(name){if(tiles)map.removeLayer(tiles);if(token){tiles=L.tileLayer('https://api.mapbox.com/styles/v1/mapbox/'+name+'/tiles/256/{z}/{x}/{y}@2x?access_token='+encodeURIComponent(token),{attribution:'© Mapbox © OpenStreetMap',maxZoom:19}).addTo(map)}else{tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:19}).addTo(map)}}
        style('satellite-streets-v12');
        const boundary=L.geoJSON(geo,{style:{color:'#e5bd52',weight:2.5,fillOpacity:.12}}).addTo(map);map.fitBounds(boundary.getBounds(),{padding:[18,18],maxZoom:12});
        if(typeof hsInstallLeafletExpandControl==='function'){delete mapEl.dataset.hsExpandInstalled;hsInstallLeafletExpandControl(mapEl.id,map,'Hunt boundary')}
        const observer=new MutationObserver(()=>{if(!panel.isConnected||!panel.getClientRects().length)clearMap()});observer.observe(document.body,{childList:true,subtree:true});for(let el=panel;el&&el!==document.body;el=el.parentElement)observer.observe(el,{attributes:true,attributeFilter:['class','style','hidden']});activeMap={map,container:mapEl,observer,status,load,sat,topo};
        sat.hidden=topo.hidden=!token;sat.onclick=()=>style('satellite-streets-v12');topo.onclick=()=>style('outdoors-v12');
        status.textContent='2026 official boundary · choice '+selected+' · '+entry.areas.join(', ');
        desc.textContent=(entry.descriptions||[]).join(' · ');
      }catch(e){if(version===request)status.textContent='Boundary unavailable. Retry or consult the official source.'}
      finally{if(version===request)load.disabled=false}
    }
    load.addEventListener('click',drawMap);
    select.addEventListener('change',()=>{++request;if(activeMap?.container===mapEl){++mapRequest;clearMap()}mapEl.hidden=true;mapEl.style.display='none';sat.hidden=topo.hidden=true;load.disabled=false;status.textContent='View the selected 2026 boundary.';desc.textContent='';renderAnalytics()});
    renderAnalytics();
    if(detail){const grid=parent.querySelector('.dd-grid');if(grid)grid.after(panel);else parent.append(panel)}else parent.prepend(panel);
  }
  const baseFill=abFillExpandContent;abFillExpandContent=function(idx,c){baseFill(idx,c);mount(document.getElementById('ab-expand-'+idx),c,false)};
  const baseSaved=abFillSavedExpandContent;abFillSavedExpandContent=function(key,c){baseSaved(key,c);mount(document.getElementById('saved-ab-exp-'+key),c,false)};
  const baseDetail=renderDrawDetailPage;renderDrawDetailPage=function(){baseDetail();if(typeof _drawDetailData!=='undefined'&&_drawDetailData?.type==='AB')mount(document.querySelector('#drawDetailPage .draw-detail-wrap'),_drawDetailData.data,true)};
})();
