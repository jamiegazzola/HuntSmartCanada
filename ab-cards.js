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
    if (!y) { y = {year:r.year, quota:0, seasons:new Set(), points:new Map(), issues:new Set()}; g.years.set(r.year,y); }
    y.quota = Math.max(y.quota, Number(r.quota)||0);
    if (r.season && r.season !== '1') y.seasons.add(r.season);
    if(r.sourceIssue)y.issues.add(r.sourceIssue);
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
    return {year:y.year,quota:y.quota,seasons:[...y.seasons],issues:[...y.issues],points,total,drawn,minPriority:points.find(p=>p.drawApplicants>0)?.pointBalance??null};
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
      species: g.species, wmu: g.wmu, draw: g.draw, displayDraw: latestAgg.rows.find(r=>r.sourceDraw)?.sourceDraw||g.draw,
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
  if (open) { el.classList.remove('open'); if (btn) btn.textContent = '▾ Hunt details & boundary'; }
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
  if (open) { el.classList.remove('open'); if (btn) btn.textContent = '▾ Hunt details & boundary'; }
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
  const previewLocked=window.HSResearchPreview?.locked('AB',c)||false;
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
      .filter(([y]) => String(y).slice(0,4) <= '2025')  // exclude incomplete current year
      .sort((a,b) => +a[0] - +b[0]);
    if (!entries.length) return '';
    const avg = Math.round(entries.reduce((s,[,v])=>s+v,0)/entries.length);
    return `<div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">
      ${abHarvestChart({data:Object.fromEntries(entries),scope:'Resident harvest · WMU '+c.wmu})}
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
    ${window.HSResearchPreview?.panel("AB",c)||""}
    <div class="expand-grid">
      <div class="ei"><div class="ei-label">Draw</div><div class="ei-val">${c.draw}</div></div>
      <div class="ei"><div class="ei-label">WMU</div><div class="ei-val">${c.wmu}</div></div>
      <div class="ei"><div class="ei-label">Latest Odds (${c.latestYear})</div><div class="ei-val">${abFmt(c.latestOdds)}</div></div>
      <div class="ei"><div class="ei-label">${c.latestChoices?.length>1?"Largest choice quota":"Quota"} (${c.latestYear})</div><div class="ei-val">${c.quota}</div></div>
      ${seasonLine}${minPtsLabel}
      ${!previewLocked&&c.harvestSuccess !== null ? `<div class="ei"><div class="ei-label">Harvest Success Rate</div><div class="ei-val" style="color:${c.harvestSuccess>=50?'#4ade80':c.harvestSuccess>=25?'#facc15':'#f87171'}">${harvestFmt}</div></div>` : ''}
    </div>
    ${oddsChart}${previewLocked?"":elkH+mooseH+muleDeerH+antelopeH+wtDeerH}${ptTable}`;
}


function abCardEscape(v){return String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));}
function abCardPct(n){return n==null||!Number.isFinite(Number(n))?'—':Number(n).toFixed(1).replace(/\.0$/,'')+'%';}
function abHarvestChart(series){
  const sum=abHarvestSummary(series.data),entries=sum.entries,e=abCardEscape;
  if(!entries.length)return '<p class="hs-ab-harvest-note">No matching historical harvest series for this area.</p>';
  const first=Number(entries[0][0].slice(0,4)),last=Number(entries.at(-1)[0].slice(0,4));
  const W=560,H=180,L=36,R=12,T=12,B=30,span=last-first+1,slot=(W-L-R)/span,plot=H-T-B;
  const peak=Math.max(0,...entries.map(([,v])=>v),sum.rate??0),step=peak<=20?10:25,max=Math.min(100,Math.max(30,Math.ceil((peak+5)/step)*step));
  const grid=Array.from({length:Math.floor(max/step)+1},(_,i)=>i*step).map(v=>{const y=T+plot*(1-v/max);return '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="currentColor" opacity=".12"/><text x="'+(L-5)+'" y="'+(y+3)+'" text-anchor="end" font-size="10" fill="currentColor" opacity=".7">'+v+'%</text>'}).join('');
  const bars=entries.map(([yr,v])=>{const x=L+(Number(yr.slice(0,4))-first+.5)*slot,y=T+plot*(1-v/max),w=Math.min(30,slot*.65);return '<g tabindex="0" role="img" aria-label="'+e(yr+': '+abCardPct(v))+'"><title>'+e(yr+': '+abCardPct(v))+'</title><rect x="'+(x-w/2)+'" y="'+Math.min(y,T+plot-2)+'" width="'+w+'" height="'+Math.max(2,T+plot-y)+'" rx="2" fill="#79ad86"/>'+(span<=12?'<text x="'+x+'" y="'+Math.max(9,y-5)+'" font-size="11" fill="currentColor" text-anchor="middle">'+e(abCardPct(v))+'</text>':'')+'</g>'}).join('');
  const labels=Array.from({length:span},(_,i)=>first+i).filter(y=>y===first||y===last||(span<=12?true:y%5===0&&y-first>=2&&last-y>=2)).map(y=>'<text x="'+(L+(y-first+.5)*slot)+'" y="'+(H-8)+'" text-anchor="middle" font-size="10" fill="currentColor" opacity=".75">'+(span<=12?String(y).slice(2):y)+'</text>').join('');
  const avgY=sum.rate===null?null:T+plot*(1-sum.rate/max);
  const meanLine=avgY===null?'':'<line x1="'+L+'" y1="'+avgY+'" x2="'+(W-R)+'" y2="'+avgY+'" stroke="#c4a367" stroke-width="1.5" stroke-dasharray="5 4"/>';
  const yearOptions=entries.map(([yr,v],i)=>'<option value="'+e(abCardPct(v))+'"'+(i===entries.length-1?' selected':'')+'>'+e(yr)+'</option>').join('');
  const explorer='<label>Explore annual results <select aria-label="Harvest year" onchange="this.nextElementSibling.textContent=this.value">'+yearOptions+'</select><output>'+e(abCardPct(entries.at(-1)[1]))+'</output></label>';
  const rows=entries.map(([y,v])=>'<tr><td>'+e(y)+'</td><td>'+e(abCardPct(v))+'</td></tr>').join('');
  return '<div class="hs-ab-harvest-chart"><div class="hs-ab-harvest-note">'+e(series.scope)+' · '+e(entries[0][0])+'–'+e(entries.at(-1)[0])+' · '+entries.length+' reported years</div><svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="All available annual harvest success percentages">'+grid+bars+meanLine+labels+'</svg>'+explorer+(sum.rate===null?'':'<p class="hs-ab-harvest-note">10-year average: '+e(abCardPct(sum.rate))+'</p>')+'<details><summary>Annual harvest values</summary><table><thead><tr><th>Year</th><th>Harvest success</th></tr></thead><tbody>'+rows+'</tbody></table></details><p class="hs-ab-harvest-note">Blank years have no matching reported rate. Zero is a reported zero, not missing data.</p></div>';
}
function abCompactSummary(c) {
  const e=abCardEscape, choices=c.latestChoices||[], multi=choices.length>1, year=c.latestYear||'Historical';
  const displayOdds=c.personalOdds??c.latestOdds;
  const series=abHarvestCardSeries(c),summary=abHarvestSummary(series.data);
  const harvest=abCardPct(summary.rate);
  const harvestLabel='10-year harvest avg';
  const harvestHTML='<span class="hs-ab-stat-value">'+e(harvest)+'</span><span class="hs-ab-harvest-note">'+e(summary.years?summary.years+'/10 years · '+(series.key?'WMU':c.species==='Bison'?'Provincial':'Resident'):'No matching data')+'</span>';
  const badgeHTML=window.HSResearchPreview?.badge('AB',c,harvestHTML)??harvestHTML;
  const quota=multi?'Multiple':c.quota??'—';
  const season=multi?'Multiple draw-choice seasons':(c.season&&c.season!=='1'?c.season:'Season unavailable');
  const title=(c.displayDraw||c.draw||c.species||'Hunt').replace(/ Draw$/i,'');
  const points=Number.isInteger(c.userPts)&&c.userPts>=0?c.userPts+' pts':'Not set';
  const choiceText=choices.length===1?'Choice '+choices[0].choice:choices.length>1?choices.length+' choices':'Special Licence';
  const pill=typeof renderDriveTimePill==='function'?renderDriveTimePill('AB',c.wmu):'';
  return '<div class="hs-ab-summary"><div class="hs-ab-heading"><div class="hs-ab-identity"><div class="hs-ab-kicker">Alberta · '+e(choiceText)+'</div><div class="card-species">'+e(title)+'</div><div class="card-class">WMU '+e(c.wmu)+'</div></div><div class="hs-ab-odds"><strong class="'+abOddsClass(displayOdds)+'">'+e(abCardPct(displayOdds))+'</strong><span>'+e(abDrawOddsBasis(c))+'</span></div></div><div class="hs-ab-stats"><div><span>'+e(harvestLabel)+'</span>'+badgeHTML+'</div><div><span>Lowest drawn priority</span><strong>'+e(c.minPtsToDraw==null?'—':c.minPtsToDraw+' pts')+'</strong></div><div><span>'+e(year)+' quota</span><strong>'+e(quota)+'</strong></div></div><div class="hs-ab-card-context"><span>Your priority: <b>'+e(points)+'</b></span><span>'+e(year)+' data</span></div><div class="hs-ab-season"><span>'+e(season)+'</span>'+pill+'</div></div>';
}

let abRenderGeneration=0;
function abRenderCards(cards) {
  const generation=++abRenderGeneration;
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

  // Collapsed cards stay lightweight; no geometry or maps are loaded here.
  function buildAbCardShell(c,i){
    const cls=abOddsClass(c.personalOdds??c.latestOdds);
    return '<div class="card '+cls+' hs-ab-compact" style="position:relative;cursor:pointer" data-abidx="'+i+'" onclick="abToggleCard('+i+')"><button type="button" class="star-btn '+(abIsStarred(c)?'starred':'')+'" data-abidx="'+i+'" onclick="event.stopPropagation();abToggleStar('+i+')" aria-label="Save draw" title="Save draw">★</button>'+abCompactSummary(c)+'<button type="button" class="expand-toggle" id="ab-expbtn-'+i+'" aria-expanded="false" aria-controls="ab-expand-'+i+'" onclick="event.stopPropagation();abToggleCard('+i+')">▾ Hunt details &amp; boundary</button><div class="card-expand" id="ab-expand-'+i+'"><div class="ab-expand-placeholder">Loading details…</div></div></div>';
  }

  // ── Chunked render — paint first 30 cards immediately, rest in batches ──
  const CHUNK = 30;
  const first = cards.slice(0, CHUNK);
  grid.innerHTML = first.map((c, i) => buildAbCardShell(c, i)).join('');

  if (cards.length > CHUNK) {
    let offset = CHUNK;
    function renderNextChunk() {
      if (generation!==abRenderGeneration||offset >= cards.length) return;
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
      if(generation!==abRenderGeneration)return;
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
  const previewLocked=window.HSResearchPreview?.locked('AB',c)||false;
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
      .filter(([y]) => String(y).slice(0,4) <= '2025')  // exclude incomplete current year
      .sort((a,b) => +a[0] - +b[0]);
    if (!entries.length) return '';
    const avg = Math.round(entries.reduce((s,[,v])=>s+v,0)/entries.length);
    const oddsObj = Object.fromEntries(entries);
    return `<div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">
      ${abHarvestChart({data:oddsObj,scope:'Resident harvest · WMU '+c.wmu})}
    </div>`;
  }
  const elkH = s === 'elk' ? histChart(AB_ELK_HISTORY?.[c.wmu], 'elkh'+idx) : '';
  const mooseH = s === 'moose' ? histChart(AB_MOOSE_HISTORY?.[c.wmu], 'moosehist'+idx) : '';
  const muleDeerH = ['mule deer','muledeer','mule_deer'].includes(s) ? histChart(AB_MULEDEER_HISTORY?.[c.wmu], 'muledeerhist'+idx) : '';
  const antelopeH = ['antelope','pronghorn','pronghorn antelope'].includes(s) ? histChart(AB_ANTELOPE_HISTORY?.[c.wmu], 'antelopehist'+idx) : '';
  const wtDeerH = ['white-tailed deer','white tailed deer','whitetail','whitetailed deer','white-tail'].includes(s) ? histChart(AB_WTDEER_HISTORY?.[c.wmu], 'wtdeerhist'+idx) : '';
  const bisonH = (() => {
    if (!s.includes('bison') || !AB_BISON_HISTORY || AB_BISON_HISTORY.length < 2) return '';
    const bisonFiltered = AB_BISON_HISTORY.filter(r => String(r.season).slice(0,4) <= '2025');
    if (bisonFiltered.length < 2) return '';
    const avg = Math.round(bisonFiltered.reduce((a,r)=>a+r.pct,0)/bisonFiltered.length);
    const oddsObj = Object.fromEntries(bisonFiltered.map(r=>[r.season, r.pct]));
    return `<div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">
      ${abHarvestChart(abHarvestCardSeries(c))}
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
    ${window.HSResearchPreview?.panel("AB",c)||""}
    <div class="expand-grid">
      <div class="ei"><div class="ei-label">Draw Code</div><div class="ei-val">${c.draw}</div></div>
      <div class="ei"><div class="ei-label">WMU</div><div class="ei-val">${c.wmu}</div></div>
      <div class="ei"><div class="ei-label">${c.latestChoices?.length>1?"Largest choice quota":"Quota"} (${c.latestYear})</div><div class="ei-val">${c.quota}</div></div>
      ${seasonLine}${minPtsLabel}
      ${!previewLocked&&c.harvestSuccess !== null ? `<div class="ei"><div class="ei-label">2024 Special Licence Harvest Success Rate</div><div class="ei-val" style="color:${c.harvestSuccess>=50?'#4ade80':c.harvestSuccess>=25?'#facc15':'#f87171'}">${harvestFmt}${c.harvestParticipants ? ` <span style="font-size:10px;font-weight:400;color:var(--text-muted)">(${c.harvestParticipants.toLocaleString()} tags)</span>` : ''}</div></div>` : ''}
      ${userPtsLabel}
    </div>
    ${previewLocked?"":elkH+mooseH+muleDeerH+antelopeH+wtDeerH+bisonH}${ptTable}${oddsChart}
    ${(() => {
      const wu = getABTerrain(c.species, c.wmu);
      if (previewLocked || !wu) return '';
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
      const hv = abHarvestSummary(abHarvestCardSeries(c).data).rate;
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
  else if (abSortMode === 'harvest') results.sort((a,b) => (abHarvestSummary(abHarvestCardSeries(b).data).rate??-1)-(abHarvestSummary(abHarvestCardSeries(a).data).rate??-1));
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
      if (btn2) btn2.textContent = '▾ Hunt details & boundary';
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




/* Alberta compact cards + map-first, choice-specific research. */
(function(){
 'use strict';
 if(typeof document==='undefined'||typeof window==='undefined')return;
 const codes={'antelope archery':10,'non trophy antelope':11,'trophy antelope':12,'antlered mule deer':13,'antlerless mule deer':14,'antlered white tailed deer':15,'antlerless white tailed deer':16,'camp wainwright deer':17,'antlered elk':18,'antlerless elk':19,'wmu 300 elk':21,'antlerless moose':27,'calf moose':28,'non trophy sheep':29,'wmu 410 trophy sheep':30,'nr trophy sheep':31,'wild turkey':32,'antlered moose':33,'wmu 437 trophy sheep':34,'mountain goat':35,'goat':35,'wmu 408 trophy sheep':36,'wmu 444/446 trophy sheep':37,'wmu 438 trophy sheep':38,'wmu 212 antlerless elk':40,'either sex elk':41};
 const category=s=>codes[String(s||'').toLowerCase().replace(/-/g,' ').replace(/\s+draw$/,'').replace(/\s+/g,' ').trim()];
 const root='/ab-hunt-zones/';
 let indexPromise=null, active=null, sequence=0, serial=0, officialByArea=new Map();
 const byPanel=new WeakMap();
 const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el};
 function index(){return indexPromise||(indexPromise=fetch(root+'index.json').then(r=>{if(!r.ok)throw Error('Boundary index unavailable');return r.json()}).then(x=>{if(x.metadata?.edition!==2026||!x.choices)throw Error('Unreviewed boundary dataset');
   const byArea=new Map();
   for(const entry of Object.values(x.choices)){const sp=officialSpecies(entry.licence);if(!sp)continue;for(const area of entry.areas||[]){const k=String(area);if(!byArea.has(k))byArea.set(k,new Set());byArea.get(k).add(sp)}}
   officialByArea=byArea;return x;
 }).catch(e=>{indexPromise=null;throw e}))}
 function officialSpecies(name){return /elk/i.test(name)?'Elk':/moose/i.test(name)?'Moose':/mule deer/i.test(name)?'Mule Deer':/white.tail|wainwright/i.test(name)?'White-tailed Deer':/sheep/i.test(name)?'Sheep':/goat/i.test(name)?'Goat':/antelope/i.test(name)?'Antelope':/bison/i.test(name)?'Bison':/turkey/i.test(name)?'Wild Turkey':/deer/i.test(name)?'Mule Deer':''}
 window.HSABOfficialCatalogue={ensure:index,matches:(id,species='')=>{const set=officialByArea.get(String(id));return !!set?.size&&(!species||set.has(species))},species:officialSpecies};

 function historyFor(c){if(c.latestChoices?.length)return c.latestChoices;return buildABCards().find(x=>x.species===c.species&&x.draw===c.draw&&x.wmu===c.wmu)?.latestChoices||[]}
 function observed(y,p){const row=y?.points.find(v=>v.pointBalance===p&&v.totalApplicants>0);return row?{pct:100*row.drawApplicants/row.totalApplicants,...row}:null}
 function visible(el){return el.isConnected&&el.getClientRects().length>0&&el.offsetWidth>0}
 function button(text,handler){const b=node('button',text);b.type='button';if(handler)b.addEventListener('click',handler);return b}
 function closeActive(){
   if(!active)return;
   const a=active;active=null;a.observer?.disconnect();a.resize?.disconnect();
   if(a.fullscreen)a.fullscreen(false);
   try{a.map.remove()}catch(e){}
   a.live.replaceChildren();a.live.hidden=true;a.static.hidden=false;a.controls(false);
 }
 function clearFor(panel){if(active?.panel===panel){++sequence;closeActive()}}
 // Context boundaries are management units, not additional special-licence zones.
 function contextForBounds(bbox,features){
   const [west,south,east,north]=bbox,dx=Math.max(.08,(east-west)*.85),dy=Math.max(.08,(north-south)*.85);
   const extent=[west-dx,south-dy,east+dx,north+dy];
   return {type:'FeatureCollection',features:features.filter(f=>{
     const b=_lehGeometryBounds(f.geometry);
     return b&&b[0][0]<=extent[2]&&b[1][0]>=extent[0]&&b[0][1]<=extent[3]&&b[1][1]>=extent[1];
   })};
 }
 function drawStatic(target,geo,bbox){
   const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),W=480,H=260;
   svg.setAttribute('viewBox','0 0 '+W+' '+H);svg.setAttribute('role','img');svg.setAttribute('aria-label','Official 2026 hunt boundary outline');
   const [x0,y0,x1,y1]=bbox,cos=Math.cos((y0+y1)*Math.PI/360),spanX=(x1-x0)*cos,spanY=y1-y0;
   const scale=Math.min((W-48)/Math.max(spanX,.00001),(H-44)/Math.max(spanY,.00001)),cx=(x0+x1)/2,cy=(y0+y1)/2;
   const pos=([x,y])=>[(W/2+(x-cx)*cos*scale).toFixed(1),(H/2-(y-cy)*scale).toFixed(1)];
   for(const f of geo.features){const polys=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;const d=polys.flatMap(p=>p.map(r=>r.map((pt,i)=>(i?'L':'M')+pos(pt).join(' ')).join(' ')+' Z')).join(' ');const path=document.createElementNS(ns,'path');path.setAttribute('d',d);path.setAttribute('fill','#c0ab66');path.setAttribute('fill-opacity','.22');path.setAttribute('fill-rule','evenodd');path.setAttribute('stroke','#e5bd52');path.setAttribute('stroke-width','1.5');path.setAttribute('stroke-linejoin','round');svg.append(path)}
   target.replaceChildren(svg);
 }
 const css=node('style');css.textContent=`
 .card.hs-ab-compact{min-width:0;padding:0;container-type:inline-size;container-name:hs-ab-card}.hs-ab-compact>.card-expand{padding:12px 14px 14px;margin-top:0}.hs-ab-compact>.expand-toggle{border-top:1px solid var(--border);padding:10px 4px}.hs-ab-compact>.saved-card-select-bar{margin:0 12px 10px}.hs-ab-compact .star-btn{top:11px;right:10px;z-index:2}.hs-ab-summary{padding:14px 14px 8px;min-width:0}.hs-ab-heading{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;padding-right:30px}.hs-ab-identity{min-width:0}.hs-ab-kicker{font-size:11px;color:var(--text-muted);margin-bottom:4px}.hs-ab-identity .card-species{font-family:"DM Sans",sans-serif;font-size:20px;line-height:1.2;font-weight:700;overflow-wrap:anywhere}.hs-ab-identity .card-class{margin-top:4px;font-size:13px;color:var(--text-secondary)}.hs-ab-odds{text-align:right;min-width:70px;max-width:45%}.hs-ab-odds strong{display:block;font-size:27px;line-height:1.05;font-variant-numeric:tabular-nums}.hs-ab-odds strong.green{color:#4ade80}.hs-ab-odds strong.yellow{color:#facc65}.hs-ab-odds strong.red{color:#f87171}.hs-ab-odds span{display:block;font-size:11px;line-height:1.35;color:var(--text-muted);margin-top:4px}.hs-ab-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;border-block:1px solid var(--border);margin:12px 0 8px;padding:10px 0}.hs-ab-stats>div{min-width:0}.hs-ab-stats>div:not(:first-child){border-left:1px solid var(--border);padding-left:8px}.hs-ab-stats>div>span:first-child{font-size:11px;color:var(--text-muted);display:block;line-height:1.35;min-height:27px}.hs-ab-stats strong,.hs-ab-stat-value{font-size:17px;font-weight:700;display:block;line-height:1.2;color:var(--text-primary);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.hs-ab-card-context,.hs-ab-season{display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:12px;color:var(--text-secondary);line-height:1.4}.hs-ab-season{margin-top:7px}.hs-ab-season>span:first-child{min-width:0;overflow-wrap:anywhere}.hs-ab-card-context b{font-weight:650;color:var(--text-primary)}.hs-ab-compact .expand-toggle{min-height:42px;font-size:13px}.hs-ab-research{margin:8px 0 14px;min-width:0;cursor:default}.hs-ab-research h3{font-size:16px;line-height:1.35;margin:0 0 8px;color:var(--text-primary)}.hs-ab-research p{font-size:13px;line-height:1.5;color:var(--text-secondary);margin:7px 0;overflow-wrap:anywhere}.hs-ab-research select,.hs-ab-research button:not(.mapboxgl-ctrl button){min-height:44px;border:1px solid var(--border);border-radius:7px;padding:8px 10px;background:var(--bg-secondary,#161a17);color:var(--text-primary);font:inherit;font-size:12px;max-width:100%}.hs-ab-research button:not(.mapboxgl-ctrl button):disabled{opacity:.45;cursor:default}.hs-ab-research button[aria-pressed=true]{border-color:#7aa48b;color:#9fd3aa}.hs-ab-research label{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:13px;color:var(--text-secondary);margin:10px 0}.hs-ab-research select{flex:1;min-width:0}.hs-ab-field-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}.hs-ab-pane{border:1px solid var(--border);border-radius:10px;padding:12px;min-width:0;background:var(--bg-secondary)}.hs-ab-map-frame{position:relative;isolation:isolate;aspect-ratio:1.62 / 1;width:100%;border-radius:8px;background:#1a261e;overflow:hidden}.hs-ab-static,.hs-ab-live{position:absolute;inset:0;width:100%;height:100%}.hs-ab-static{display:flex;justify-content:center;align-items:center;background:repeating-linear-gradient(0deg,#1b281f 0,#1b281f 24px,#34463a 25px),repeating-linear-gradient(90deg,transparent 0,transparent 24px,#34463a 25px)}.hs-ab-static svg{width:100%;height:100%}.hs-ab-static[hidden],.hs-ab-live[hidden]{display:none!important}.hs-ab-map-tools{display:flex;gap:5px;flex-wrap:wrap;margin:8px 0 0}.hs-ab-map-tools button{flex:1;padding:7px;white-space:nowrap}.hs-ab-status{min-height:20px}.hs-ab-source{font-size:12px;color:var(--text-muted);margin-top:8px;line-height:1.5}.hs-ab-source a,.hs-ab-research a{color:#83b6e7}.hs-ab-analytics{margin-top:12px}.hs-ab-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:9px 0}.hs-ab-tile{border:1px solid var(--border);border-radius:7px;padding:9px;font-size:11px;line-height:1.3;color:var(--text-secondary);overflow-wrap:anywhere}.hs-ab-tile strong{display:block;font-size:18px;color:var(--text-primary);margin-top:5px;font-variant-numeric:tabular-nums}.hs-ab-observed{padding:11px;border:1px solid var(--border);background:var(--bg-primary,#171d18);border-radius:8px;margin:8px 0}.hs-ab-observed strong{font-size:23px;color:#e6c665;display:block;font-variant-numeric:tabular-nums}.hs-ab-bars{display:grid;gap:6px;margin:10px 0}.hs-ab-bar{display:grid;grid-template-columns:40px minmax(0,1fr) 48px;align-items:center;gap:7px;font-size:12px;color:var(--text-secondary)}.hs-ab-track{background:var(--border,#344239);height:8px;border-radius:3px;overflow:hidden}.hs-ab-track i{display:block;height:100%;background:#6e9c7a;border-radius:3px}.hs-ab-bar.selected{color:#e6c665}.hs-ab-bar.selected i{background:#e6c665}.hs-ab-research table{width:100%;font-size:12px;border-collapse:collapse}.hs-ab-research td,.hs-ab-research th{text-align:left;padding:7px 4px;border-bottom:1px solid var(--border);font-variant-numeric:tabular-nums}.hs-ab-research details,.hs-ab-legacy{margin:12px 0}.hs-ab-research summary,.hs-ab-legacy>summary{cursor:pointer;font-size:13px;font-weight:650;padding:10px 0;color:var(--text-primary)}.hs-ab-map-full{position:fixed!important;inset:0!important;z-index:99999!important;border-radius:0!important;background:#131914!important;padding:10px!important;display:flex!important;flex-direction:column!important}.hs-ab-map-full .hs-ab-map-frame{flex:1;min-height:0;height:auto;aspect-ratio:auto}.hs-ab-map-full .hs-ab-map-tools{margin:8px 0 0}.hs-ab-map-full .hs-ab-status,.hs-ab-map-full h3,.hs-ab-map-full .hs-ab-source{display:none}body.hs-ab-full-open{overflow:hidden!important}

 .hs-ab-zone-heading{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px}
 .hs-ab-zone-kicker{font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--text-muted)}
 .hs-ab-zone-badge{display:inline-flex;align-items:center;background:rgba(240,180,41,.12);border:1px solid rgba(240,180,41,.4);color:#f0b429;font-size:10px;font-weight:700;padding:2px 8px;border-radius:20px}
 .hs-ab-zone-pane .hs-ab-map-tools{margin:8px 0 0;gap:5px}
 .hs-ab-zone-pane .hs-ab-map-tools .leh-map-btn{flex:1;min-height:36px;font-size:11px;font-weight:600;color:var(--text-muted);border-radius:4px}
 .hs-ab-zone-pane .hs-ab-map-tools .leh-map-btn.active{background:var(--bg-tertiary,#2a2a2a);color:var(--text-primary,#e8e8e8);border-color:#555}
 .hs-ab-zone-footer{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:4px 8px;margin-top:4px}
 .hs-ab-zone-footer .hs-ab-status{font:10px/1.4 monospace;margin:0;min-height:0;flex:1}
 .hs-ab-zone-footer .hs-ab-source{font-size:10px;margin:0}
 .hs-ab-map-full .hs-ab-zone-heading,.hs-ab-map-full .hs-ab-zone-footer{display:none}
 @media(max-width:768px){.hs-ab-zone-pane .hs-ab-map-tools .leh-map-btn{min-height:44px}.hs-ab-map-frame{min-height:225px}.hs-ab-map-full .hs-ab-map-frame{min-height:0}}
 .hs-ab-harvest-note{display:block;font-size:11px;color:var(--text-muted);line-height:1.4;margin-top:3px}.hs-ab-harvest-chart svg{display:block;color:var(--text-secondary);margin-top:8px}.hs-ab-harvest-chart details{margin-top:6px}
 /* Keep Mapbox controls separate from HuntSmart's form and toolbar button styles. */
 .hs-ab-research .hs-ab-live .mapboxgl-ctrl-group{background:#fff;border-radius:6px;overflow:hidden;box-shadow:0 1px 5px rgba(0,0,0,.35)}
 .hs-ab-research .hs-ab-live .mapboxgl-ctrl-group button{display:block;width:36px;height:36px;min-height:36px;min-width:36px;max-width:none;margin:0;padding:0;border:0;border-radius:0;background:transparent;color:#202421;box-shadow:none;filter:none}
 .hs-ab-research .hs-ab-live .mapboxgl-ctrl-group button+button{border-top:1px solid #ddd}
 .hs-ab-research .hs-ab-live .mapboxgl-ctrl-group button:hover{background:#eef1ef}
 .hs-ab-research .hs-ab-live .mapboxgl-ctrl-group button:focus-visible{outline:2px solid #518461;outline-offset:-3px}
 .hs-ab-research .hs-ab-live .mapboxgl-ctrl-group .mapboxgl-ctrl-icon{display:block;width:100%;height:100%;filter:none;background-position:center;background-repeat:no-repeat}
 .hs-ab-research .hs-ab-live .mapboxgl-ctrl-attrib button.mapboxgl-ctrl-attrib-button{width:24px!important;height:24px!important;min-width:24px!important;min-height:24px!important;max-width:24px!important;max-height:24px!important;margin:0!important;padding:0!important;border:0;border-radius:50%;box-shadow:none;background-color:#fff}
 @media(max-width:768px){.hs-ab-research .hs-ab-live .mapboxgl-ctrl-group button{width:44px;height:44px;min-width:44px;min-height:44px}}
 @media(min-width:900px){#abCardsGrid .hs-ab-compact.hs-ab-expanded,#savedCardsGrid .hs-ab-compact.hs-ab-expanded{grid-column:1/-1}#drawDetailPage .hs-ab-field-grid{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr)}#drawDetailPage .hs-ab-map-frame{aspect-ratio:1.62 / 1}}
 @container hs-ab-card (min-width:650px){.hs-ab-field-grid{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr)}.hs-ab-map-frame{aspect-ratio:1.62 / 1}}
 @media(max-width:480px){.hs-ab-summary{padding:12px 11px 7px}.hs-ab-heading{padding-right:27px}.hs-ab-identity .card-species{font-size:18px}.hs-ab-odds strong{font-size:24px}.hs-ab-stats{gap:5px}.hs-ab-stats>div:not(:first-child){padding-left:6px}.hs-ab-stats strong,.hs-ab-stat-value{font-size:16px}.hs-ab-pane{padding:10px}.hs-ab-map-frame{aspect-ratio:1.62 / 1}.hs-ab-map-tools button{font-size:11px}.hs-ab-tile{padding:7px}.hs-ab-tile strong{font-size:16px}}
 `;
 document.head.append(css);
 function mount(parent,c,detail){
   if(!parent||parent.querySelector('.hs-ab-research'))return;
   if(typeof AB_DATA!=='undefined'&&AB_DATA.length&&typeof buildABCards==='function')c=buildABCards().find(v=>v.species===c.species&&v.draw===c.draw&&v.wmu===c.wmu)||c;
   const panel=node('section',null,'hs-ab-research');
   panel.addEventListener('click',e=>e.stopPropagation());
   const credit=parent.querySelector('.hs-preview-credit');
   function insert(){if(credit)credit.after(panel);else if(detail){const hero=parent.querySelector('.dd-hero');if(hero)hero.after(panel);else parent.prepend(panel)}else parent.prepend(panel)}
   const choices=historyFor(c),code=category(c.draw);
   window.HSABSpecialHarvest?.mount(panel,c,choices,code);
   window.HSPublicHarvest?.mountAB(panel,c);
   const trophy = window.HSTrophyData?.mountAB(panel,c);
   if(window.HSResearchPreview?.locked('AB',c)){panel.append(node('h3','Hunt boundary & field research'),node('p','Unlock hunt research to view the detailed map and resident harvest history.'));insert();return}
   if(!choices.length){
     panel.append(node('h3','Hunt boundary'),node('p','No verified draw-choice identifier is available for this historical hunt.'));insert();
     if(!choices.length&&typeof loadABData==='function'&&typeof AB_DATA!=='undefined'&&!AB_DATA.length)loadABData().then(()=>{if(panel.isConnected){panel.remove();mount(parent,c,detail)}}).catch(()=>{});return;
   }
   const choiceLabel=node('label','Draw choice'),select=node('select');select.setAttribute('aria-label','Draw choice');
   for(const ch of choices){const opt=node('option',ch.label||ch.choice);opt.value=ch.choice;select.append(opt)}
   choiceLabel.append(select);panel.append(choiceLabel);
   const fields=node('div',null,'hs-ab-field-grid'),mapPane=node('section',null,'hs-ab-pane'),field=node('section',null,'hs-ab-pane');fields.append(mapPane,field);panel.append(fields);
   mapPane.classList.add('hs-ab-zone-pane');
   const heading=node('div',null,'hs-ab-zone-heading'),badge=node('span',String(c.wmu||'Hunt area'),'hs-ab-zone-badge');
   heading.append(node('span','Zone map','hs-ab-zone-kicker'),badge);mapPane.append(heading);
   const frame=node('div',null,'hs-ab-map-frame'),staticEl=node('div',null,'hs-ab-static'),live=node('div',null,'hs-ab-live hs-hunt-card-map');live.hidden=true;staticEl.append(node('p','Select a hunt boundary to load its map.'));frame.append(staticEl,live);mapPane.append(frame);
   const status=node('p','Official Alberta Special Licence boundary.','hs-ab-status');status.setAttribute('role','status');
   const tools=node('div',null,'hs-ab-map-tools'),load=button('Open map',()=>requestBoundary(true)),sat=button('Satellite'),topo=button('Topo'),terrain=button('3D'),expand=button('Full screen');
   for(const b of [sat,topo,terrain])b.setAttribute('aria-pressed','false');
   sat.classList.add('leh-map-btn');topo.classList.add('leh-map-btn');tools.append(load,sat,topo);mapPane.append(tools);load.hidden=true;terrain.title='Toggle 3D terrain';terrain.setAttribute('aria-label',terrain.title);
   const source=node('div',null,'hs-ab-source'),link=node('a','Official Alberta boundary data');link.href='https://open.alberta.ca/opendata/gda-7383f3fd-bc20-4448-8f15-d9969c291a73';link.target='_blank';link.rel='noopener noreferrer';source.append(link);const footer=node('div',null,'hs-ab-zone-footer');footer.append(status,source);mapPane.append(footer);
   field.append(node('h3','Terrain & access'));
   const description=node('div',null,'hs-ab-terrain-description');field.append(description);
   function showTerrain(){
     description.replaceChildren();
     const wu=typeof getABTerrain==='function'?getABTerrain(c.species,c.wmu):'';
     if(wu){const [t,a]=String(wu).split('|||');for(const [name,v] of [['Terrain & conditions',t],['Access & what to expect',a]])if(v){const sub=node('p',null);sub.append(node('strong',name));description.append(sub,node('p',v.trim()))}}
     else description.append(node('p',typeof AB_TERRAIN!=='undefined'&&!AB_TERRAIN?'Terrain data could not be loaded. Reopen this hunt to retry.':'Terrain and access descriptions are not available for this hunt.'));
   }
   if(typeof loadABTerrain==='function'&&typeof AB_TERRAIN!=='undefined'&&!AB_TERRAIN){
     description.append(node('p','Loading terrain and access…'));
     loadABTerrain().then(()=>{if(description.isConnected)showTerrain()}).catch(()=>{if(description.isConnected)showTerrain()});
   }else showTerrain();
   field.append(node('p','Terrain and access descriptions are area-level context, not a guarantee of public access.'));
   for(const [label,url] of [['Official public land recreation maps','https://www.alberta.ca/public-land-recreation-maps'],['Agricultural lease access and contact conditions','https://www.alberta.ca/recreation-on-agricultural-public-land-user-responsibilities']]){
     const p=node('p'),a=node('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);field.append(p);
   }
   field.append(node('p','Confirm leaseholder contact requirements, restrictions and landowner permission before entering.'));
   const desc=node('p','Boundary description will appear here.');field.append(node('h3','Boundary & regulations'),desc);
   const reg=node('a','Current Alberta hunting regulations');reg.href='https://www.alberta.ca/fishing-hunting-and-trapping-regulations';reg.target='_blank';reg.rel='noopener noreferrer';field.append(reg);
   const guide=node('a','2026 Alberta draw booklet');guide.href='https://www.albertaregulations.ca/hunting-draws-pdf.html';guide.target='_blank';guide.rel='noopener noreferrer';const guideP=node('p');guideP.append(guide);field.append(guideP);
   field.append(node('p','Check current regulations, amendments and land access before hunting. Historical dates and quotas are not current legal authorization.'));
   const analytics=node('section',null,'hs-ab-pane hs-ab-analytics');panel.append(analytics);
   function syncStyle(style){for(const [b,id] of [[sat,'satellite'],[topo,'topo']]){b.classList.toggle('active',id===style);b.setAttribute('aria-pressed',String(id===style))}}
   function controls(enabled){sat.disabled=topo.disabled=terrain.disabled=!enabled;load.hidden=enabled;load.textContent='Retry map';if(!enabled){syncStyle(null);terrain.setAttribute('aria-pressed','false');terrain.textContent='3D'}}
   controls(false);load.hidden=true;
   let full=false,home=null,placeholder=null;
   function fullscreen(on){
     if(on===full)return;
     full=on;
     if(on){home=mapPane.parentNode;placeholder=node('div');placeholder.style.height=mapPane.offsetHeight+'px';home.insertBefore(placeholder,mapPane);document.body.append(mapPane);mapPane.classList.add('hs-ab-map-full','hs-ab-research');document.body.classList.add('hs-ab-full-open');hsHuntCardFullscreenLabel(expand,true);document.addEventListener('keydown',esc)}
     else{mapPane.classList.remove('hs-ab-map-full','hs-ab-research');document.body.classList.remove('hs-ab-full-open');if(placeholder?.parentNode)placeholder.replaceWith(mapPane);else mapPane.remove();hsHuntCardFullscreenLabel(expand,false);document.removeEventListener('keydown',esc)}
     requestAnimationFrame(()=>active?.panel===panel&&active.map.resize());
   }
   function esc(e){if(e.key==='Escape')fullscreen(false)}
   expand.addEventListener('click',()=>{if(!full&&active?.panel!==panel){requestBoundary(true)}fullscreen(!full)});
   function renderAnalytics(){
     analytics.replaceChildren();
     const ch=choices.find(x=>x.choice===select.value),years=ch?.years||[],y=years.find(v=>v.year===c.latestYear);
     analytics.append(node('h3','Priority point analysis'));
     if(!y){analytics.append(node('p','No historical draw data available for this choice.'));return}
     analytics.append(node('p','Choice '+ch.choice+' · '+y.year+' observed results'));
     const tiles=node('div',null,'hs-ab-tiles');
     for(const [label,value] of [['Overall draw odds',y.total?abCardPct(100*y.drawn/y.total):'—'],['Lowest drawn priority',y.minPriority==null?'—':y.minPriority+' pts'],[y.year+' quota',String(y.quota)]]){const tile=node('div',label,'hs-ab-tile');tile.append(node('strong',value));tiles.append(tile)}
     analytics.append(tiles);if(y.seasons.length)analytics.append(node('p',y.year+' season: '+y.seasons.join(' · ')));
     const label=node('label','Explore priority points'),points=node('select');points.setAttribute('aria-label','Priority points');
     const levels=[...new Set(years.flatMap(v=>v.points.map(p=>p.pointBalance)))].sort((a,b)=>a-b);
     const max=Math.max(0,...levels,Number.isInteger(c.userPts)?c.userPts:0);
     for(let p=0;p<=Math.min(max,100);p++){const opt=node('option',p+' points');opt.value=String(p);points.append(opt)}
     if(Number.isInteger(c.userPts)&&c.userPts>=0&&c.userPts<=max)points.value=String(c.userPts);
     label.append(points);analytics.append(label);
     const result=node('div',null,'hs-ab-observed');result.setAttribute('role','status');analytics.append(result);
     const bars=node('div',null,'hs-ab-bars');analytics.append(node('h3','Draw odds by priority · '+y.year),bars);
     const history=node('details');history.open=!matchMedia('(max-width:767px)').matches;history.append(node('summary','Historical draw odds & priority thresholds'));
     const chart=node('div');history.append(chart);
     const overall=Object.fromEntries(years.filter(v=>v.total>0).map(v=>[v.year,100*v.drawn/v.total]));
     if(Object.keys(overall).length>=2&&typeof buildOddsLineChart==='function'){chart.innerHTML=buildOddsLineChart(overall,'abchoice_'+(++serial),null,'Overall draw odds by year')}
     const table=node('table'),head=node('tr');for(const t of ['Year','Lowest priority','Overall odds','Selected points'])head.append(node('th',t));const thead=node('thead');thead.append(head);table.append(thead);const tbody=node('tbody');table.append(tbody);history.append(table);analytics.append(history);
     const sourceIssues=[...new Set(years.flatMap(v=>v.issues||[]))];for(const issue of sourceIssues)history.append(node('p',issue+' Values shown are the sums of published priority rows, not the conflicting subtotals.'));
     function update(){
       const p=Number(points.value),v=observed(y,p);result.replaceChildren(node('strong',v?abCardPct(v.pct):'—'),node('p',v?v.drawApplicants+' of '+v.totalApplicants+' applicants drawn at '+p+' points. Historical observation, not a forecast.':'No observed applicants at this priority in '+y.year+'.'));
       bars.replaceChildren();const plotted=y.points.filter(x=>x.totalApplicants>0);for(const row of plotted){const value=100*row.drawApplicants/row.totalApplicants,bar=node('div',null,'hs-ab-bar'+(row.pointBalance===p?' selected':'')),track=node('div',null,'hs-ab-track'),fill=node('i');fill.style.width=Math.max(0,Math.min(100,value))+'%';track.append(fill);bar.append(node('span','P'+row.pointBalance),track,node('span',abCardPct(value)));bars.append(bar)}
       tbody.replaceChildren();for(const yr of [...years].reverse()){const row=node('tr'),val=observed(yr,p);for(const t of [String(yr.year)+(yr.issues?.length?'*':''),yr.minPriority??'—',yr.total?abCardPct(100*yr.drawn/yr.total):'—',val?abCardPct(val.pct):'—'])row.append(node('td',String(t)));tbody.append(row)}
     }
     points.addEventListener('change',update);update();
     const harvest=node('section',null,'hs-ab-analytics');harvest.append(node('h3','Harvest success · all available years'));
     const series=abHarvestHistoryForChoice(c,ch),summary=abHarvestSummary(series.data);
     const harvestTiles=node('div',null,'hs-ab-tiles');
     for(const [title,value] of [['10-year average',abCardPct(summary.rate)],['Reported years (2016–2025)',summary.years+'/10'],['All available years',String(summary.entries.length)]]){const t=node('div',title,'hs-ab-tile');t.append(node('strong',value));harvestTiles.append(t)}harvest.append(harvestTiles);
     const harvestChartNode=node('div');harvestChartNode.innerHTML=abHarvestChart(series);harvest.append(harvestChartNode);
     if(choices.length===1&&c.harvestSuccess!=null)harvest.append(node('p','2024 special licence/WMU success: '+abCardPct(c.harvestSuccess)+' (separate from resident history).'));
     harvest.append(node('p','WMU harvest history can include other licence types. It is not draw-specific unless the source matches that licence and WMU.'));analytics.append(harvest);
   }
   let request=0,cached=null;
   async function requestBoundary(interactive=false){
     const version=++request,selected=select.value,key=code+'-'+selected;
     if(!code){staticEl.replaceChildren(node('p','Official digital boundary not available for this licence.'));status.textContent='Boundary not available; consult current official regulations.';return;}
     if(active?.panel===panel)closeActive();
     const globalVersion=interactive?++sequence:sequence;
     if(interactive)closeActive();
     load.disabled=true;status.textContent='Loading official boundary…';desc.textContent='';controls(false);load.hidden=true;
     try{
       let entry,geo;
       if(cached?.key===key){({entry,geo}=cached)}else{
         const data=await index();entry=data.choices[key];
         if(version!==request||!panel.isConnected)return;
         if(!entry){staticEl.replaceChildren(node('p','No matching 2026 boundary'));status.textContent='No matching 2026 boundary for this historical choice. It may have changed or closed.';return}
         if(!/^\d+-\d{3}\.geojson$/.test(entry.file)||entry.file!==key+'.geojson')throw Error('Invalid boundary reference');
         const response=await fetch(root+entry.file);if(!response.ok)throw Error('Map asset unavailable');geo=await response.json();
         if(version!==request||!panel.isConnected)return;
         if(!geo.features?.length||geo.features.some(f=>f.properties?.drawCode!==code||f.properties?.drawChoice!==selected||!['Polygon','MultiPolygon'].includes(f.geometry?.type)))throw Error('Boundary identity mismatch');
         cached={key,entry,geo};
       }
       if(trophy)window.HSTrophyData.setZone(trophy,geo.features.map(f=>f.geometry),'Draw choice '+selected);
       drawStatic(staticEl,geo,entry.bbox);staticEl.hidden=false;live.hidden=true;badge.textContent=entry.areas.map(v=>/^\d+[A-Z]?$/i.test(v)?'WMU '+v:v).join(' · ');status.textContent='Official 2026 hunt boundary';desc.textContent=(entry.descriptions||[]).join(' · ');
       if(!interactive||version!==request||globalVersion!==sequence||!visible(panel))return;
       if(typeof ensureHuntMapLibrary==='function')await ensureHuntMapLibrary();
       if(version!==request||globalVersion!==sequence||!visible(panel))return;
       const token=typeof MAPBOX_TOKEN!=='undefined'?MAPBOX_TOKEN:'';
       if(!token||!window.mapboxgl?.Map){status.textContent+=' · interactive map unavailable';return}
       mapboxgl.accessToken=token;live.hidden=false;
       const styles={satellite:'mapbox://styles/mapbox/standard-satellite',topo:'mapbox://styles/mapbox/outdoors-v12'};
       const bounds=[[entry.bbox[0],entry.bbox[1]],[entry.bbox[2],entry.bbox[3]]];
       const map=new mapboxgl.Map({container:live,style:styles.satellite,bounds,fitBoundsOptions:{padding:34,maxZoom:12,duration:0},scrollZoom:false,attributionControl:false});
       const a={map,panel,live,static:staticEl,controls,fullscreen,observer:null,resize:null};active=a;
       let currentStyle='satellite',is3D=false;
       const context=contextForBounds(entry.bbox,typeof AB_WMU_GEOJSON!=='undefined'?AB_WMU_GEOJSON.features:[]);
       const empty={type:'FeatureCollection',features:[]};
       const paint=()=>{
         if(active!==a)return;
         if(!map.getSource('ab-context'))map.addSource('ab-context',{type:'geojson',data:context});
         if(!map.getLayer('ab-context-fill'))map.addLayer({id:'ab-context-fill',type:'fill',source:'ab-context',paint:{'fill-color':'#f0b429','fill-opacity':.025}});
         if(!map.getLayer('ab-context-line'))map.addLayer({id:'ab-context-line',type:'line',source:'ab-context',paint:{'line-color':'#f0b429','line-width':2,'line-opacity':.9}});
         if(!map.getSource('ab-choice'))map.addSource('ab-choice',{type:'geojson',data:geo});
         if(!map.getLayer('ab-choice-fill'))map.addLayer({id:'ab-choice-fill',type:'fill',source:'ab-choice',paint:{'fill-color':'#f0b429','fill-opacity':.19}});
         if(!map.getLayer('ab-choice-line'))map.addLayer({id:'ab-choice-line',type:'line',source:'ab-choice',paint:{'line-color':'#9a5f08','line-width':3.3,'line-opacity':1}});
         if(!map.getSource('ab-hover'))map.addSource('ab-hover',{type:'geojson',data:empty});
         if(!map.getLayer('ab-hover-fill'))map.addLayer({id:'ab-hover-fill',type:'fill',source:'ab-hover',paint:{'fill-color':'#f0b429','fill-opacity':.24}});
         if(!map.getLayer('ab-hover-line'))map.addLayer({id:'ab-hover-line',type:'line',source:'ab-hover',paint:{'line-color':'#6f3f00','line-width':5,'line-opacity':1}});
         if(is3D)applyTerrain(true);
       };
       const popup=new mapboxgl.Popup({closeButton:false,closeOnClick:false,className:'leh-card-tip'});
       function clearHover(){popup.remove();map.getCanvas().style.cursor='';map.getSource('ab-hover')?.setData(empty)}
       function identify(event){
         const layers=['ab-choice-fill','ab-context-fill'].filter(id=>map.getLayer(id));
         if(!layers.length)return;
         const hit=map.queryRenderedFeatures(event.point,{layers}).find(f=>f.layer.id==='ab-choice-fill')||map.queryRenderedFeatures(event.point,{layers}).find(f=>f.layer.id==='ab-context-fill');
         if(!hit){clearHover();return}
         const selectedHit=hit.layer.id==='ab-choice-fill';
         const feature=selectedHit?geo.features[0]:context.features.find(f=>String(f.properties.WMUNIT_NUM)===String(hit.properties.WMUNIT_NUM));
         map.getSource('ab-hover')?.setData(selectedHit?geo:feature?{type:'FeatureCollection',features:[feature]}:empty);
         const label=node('div'),title=node('b',selectedHit?badge.textContent:'WMU '+hit.properties.WMUNIT_NUM);
         title.style.color='#f0b429';const sub=node('div',selectedHit?String(c.draw||c.species||'Special licence').toUpperCase():'MANAGEMENT UNIT · CONTEXT ONLY');sub.style.cssText='font-size:10px;color:#aaa;margin-top:3px';label.append(title,sub);
         map.getCanvas().style.cursor='crosshair';popup.setLngLat(event.lngLat).setDOMContent(label).addTo(map);
       }
       map.on('mousemove',identify);map.on('click',identify);map.getCanvas().addEventListener('mouseleave',clearHover);map.once('remove',()=>popup.remove());
       function applyTerrain(on){if(active!==a)return;try{hsHuntCardTerrain(map,'ab-dem',on);terrain.textContent=on?'2D':'3D'}catch(e){status.textContent='Terrain unavailable for this map style.';is3D=false;terrain.textContent='3D';terrain.setAttribute('aria-pressed','false')}}
       hsHuntCardReferenceControls(map);hsHuntCardControl(map,'top-left',expand);hsHuntCardFullscreenLabel(expand,full);hsHuntCardControl(map,'bottom-right',terrain);
       map.on('style.load',()=>{try{paint()}catch(e){status.textContent='Boundary overlay unavailable; consult official source.'}});
       map.once('load',()=>{if(active!==a)return;try{paint();staticEl.hidden=true;controls(true);syncStyle('satellite');map.resize()}catch(e){closeActive();status.textContent='Interactive map unavailable; outline retained.'}});
       function switchStyle(style){if(active!==a||currentStyle===style)return;clearHover();currentStyle=style;map.setStyle(styles[style]);syncStyle(style)}
       sat.onclick=()=>switchStyle('satellite');topo.onclick=()=>switchStyle('topo');terrain.onclick=()=>{is3D=!is3D;terrain.setAttribute('aria-pressed',String(is3D));applyTerrain(is3D)};
       const timer=setTimeout(()=>{if(active===a&&!map.loaded()){closeActive();status.textContent='Interactive map did not finish loading; official outline retained.'}},18000);
       map.once('load',()=>clearTimeout(timer));map.once('remove',()=>clearTimeout(timer));
       a.resize=typeof ResizeObserver==='function'?new ResizeObserver(()=>{if(active===a)map.resize()}):null;a.resize?.observe(frame);
       a.observer=new MutationObserver(()=>{if(active===a&&(!panel.isConnected||!visible(panel)))clearFor(panel)});a.observer.observe(document.body,{childList:true,subtree:true});for(let el=panel;el&&el!==document.body;el=el.parentElement)a.observer.observe(el,{attributes:true,attributeFilter:['class','style','hidden']});
     }catch(e){if(version===request){clearFor(panel);status.textContent='Boundary or interactive map unavailable. Retry or consult the official source.'}}
     finally{if(version===request){load.disabled=false;if(active?.panel!==panel)load.hidden=false}}
   }
   select.addEventListener('change',()=>{++request;clearFor(panel);cached=null;if(trophy)window.HSTrophyData.setZone(trophy,[],null);staticEl.replaceChildren(node('p','Loading boundary…'));renderAnalytics();requestBoundary(true)});
   renderAnalytics();insert();byPanel.set(panel,{start:()=>requestBoundary(true),close:()=>{++request;clearFor(panel);fullscreen(false)}});
   // Preserve legacy aggregate and source detail rather than conflating it with a selected choice.
   if(!detail){
     const legacy=[...parent.children].filter(el=>el!==panel&&el!==credit);
     if(legacy.length){const disclosure=node('details',null,'hs-ab-legacy');disclosure.append(node('summary','Additional historical WMU & licence data'));for(const el of legacy)disclosure.append(el);parent.append(disclosure)}
   }
 }
 function start(parent){const panel=parent?.querySelector('.hs-ab-research');const entry=panel&&byPanel.get(panel);if(entry)requestAnimationFrame(()=>{if(visible(panel))entry.start()})}
 function stop(parent){const panel=parent?.querySelector('.hs-ab-research');byPanel.get(panel)?.close()}

 // Main hunting map: a draw choice, not a WMU approximation. Keep the
 // existing card entitlement and fetch a single geometry only on selection.
 function initABMainMapChoices(){
   if(typeof fullMapShowResults!=='function'||typeof fullMapHideResults!=='function'||typeof fullMapSetProvince!=='function')return;
   if(window.__hsABMainMapChoices)return;window.__hsABMainMapChoices=true;
   const SOURCE='hs-ab-official-choice',FILL=SOURCE+'-fill',LINE=SOURCE+'-line';
   let selected=null,version=0,control=null,selector=null,status=null,open=null,catalogue=null,cataloguePending=false;
   function removeOverlay(){
     ++version;const old=selected;selected=null;
     if(!old?.map)return;
     try{old.map.off('style.load',old.restore);old.map.off('idle',old.restore);if(old.map.getLayer(LINE))old.map.removeLayer(LINE);if(old.map.getLayer(FILL))old.map.removeLayer(FILL);if(old.map.getSource(SOURCE))old.map.removeSource(SOURCE)}catch(e){}
   }
   function reset(){removeOverlay();if(selector)selector.value='';if(status)status.textContent='Choose a draw choice. Official boundaries and historical records are listed separately when unmatched.';if(open)open.hidden=true}
   function clear(){reset();control?.remove();control=selector=status=open=null}
   function candidates(){
     if(fullMapProvince!=='AB'||!fullMapSelRegions.size)return [];
     const regions=[...fullMapSelRegions],result=new Map();
     for(const c of buildABCards()){
       if(!c||!regions.some(id=>abCardMatchesWMU(c,id))||!_fullMapDrawMatchesSpeciesName(c.species))continue;
       const code=category(c.draw);
       for(const ch of historyFor(c)){
         const key=(code||'unmapped-'+String(c.draw).toLowerCase())+'-'+ch.choice;
         // The same geometry may appear in multiple WMU groups. Keep a card
         // whose research is already unlocked when one exists.
         if(!result.has(key)||window.HSResearchPreview?.locked('AB',result.get(key).card)&&!window.HSResearchPreview?.locked('AB',c))
           result.set(key,{key,code,choice:ch.choice,card:c,label:(c.draw||c.species).replace(/ Draw$/i,'')+' · '+ch.choice+' · WMU '+c.wmu+(!code?' · Boundary not supplied':catalogue&&!catalogue.choices[key]?' · No current boundary':'')});
       }
     }
     // Discover official-only choices even when their latest historical record is absent.
     for(const [key,entry] of Object.entries(catalogue?.choices||{})){
       if(result.has(key)||!entry.areas?.some(id=>regions.includes(String(id))))continue;
       const name=entry.licence||'',species=window.HSABOfficialCatalogue?.species(name);
       if(!species||!_fullMapDrawMatchesSpeciesName(species))continue;
       result.set(key,{key,code:entry.drawCode,choice:entry.drawChoice,card:null,label:name.replace(/ Special Licence Draw$/i,'')+' · '+entry.drawChoice+' · Official boundary only'});
     }
     return [...result.values()].sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true}));
   }
   function paint(record,fit){
     const map=record.map;
     if(selected!==record||fullMapProvince!=='AB'||fullMapInstance!==map)return;
     if(!map.isStyleLoaded())return;
     if(!map.getSource(SOURCE))map.addSource(SOURCE,{type:'geojson',data:record.geo});
     if(!map.getLayer(FILL))map.addLayer({id:FILL,type:'fill',source:SOURCE,paint:{'fill-color':'#e5bd52','fill-opacity':.16}});
     if(!map.getLayer(LINE))map.addLayer({id:LINE,type:'line',source:SOURCE,paint:{'line-color':'#e5bd52','line-width':3}});
     if(fit||record.needsFit){const b=record.entry.bbox;record.needsFit=false;map.fitBounds([[b[0],b[1]],[b[2],b[3]]],{padding:55,maxZoom:12,duration:500})}
   }
   async function choose(item){
     removeOverlay();if(open)open.hidden=true;
     if(!item){status.textContent='Choose a draw choice. Official boundaries and historical records are listed separately when unmatched.';return}
     if(item.card&&window.HSResearchPreview?.locked('AB',item.card)){
       status.textContent='Unlock this hunt’s research to view its official boundary.';open.hidden=false;
       open.onclick=()=>openABDrawDetailFromMap(item.card.draw,item.card.wmu);return;
     }
     if(!item.code){status.textContent='Official digital boundary not supplied for this licence; consult current official regulations. No substitute polygon is shown.';return}
     const request=version,map=fullMapInstance;if(!map){status.textContent='Map is not ready. Select again after it loads.';return}status.textContent='Loading official 2026 boundary…';
     try{
       const catalog=await index(),entry=catalog.choices[item.key];
       if(request!==version||!control?.isConnected||fullMapInstance!==map||fullMapProvince!=='AB')return;
       if(!entry){status.textContent='No matching 2026 boundary for this historical choice. It may have changed or closed.';return}
       if(entry.file!==item.key+'.geojson'||!/^\d+-\d{3}\.geojson$/.test(entry.file))throw Error('Invalid boundary reference');
       const res=await fetch(root+entry.file);if(!res.ok)throw Error('Boundary unavailable');const geo=await res.json();
       if(request!==version||!control?.isConnected||fullMapInstance!==map||fullMapProvince!=='AB')return;
       if(!geo.features?.length||geo.features.some(f=>f.properties?.drawCode!==item.code||f.properties?.drawChoice!==item.choice||!['Polygon','MultiPolygon'].includes(f.geometry?.type)))throw Error('Boundary identity mismatch');
       const record={...item,map,entry,geo,restore:null,needsFit:true};record.restore=()=>{try{if(record.needsFit||!map.getSource(SOURCE))paint(record,false)}catch(e){if(selected===record&&status)status.textContent='Boundary could not be restored on this basemap.'}};
       selected=record;map.on('style.load',record.restore);map.on('idle',record.restore);paint(record,true);
       status.textContent='Official 2026 boundary · '+entry.areas.join(', ')+' · '+(item.card?'':'Historical draw statistics unavailable · ')+'Check current regulations and access.';
     }catch(e){if(request===version&&status){removeOverlay();status.textContent='Boundary unavailable. Select again to retry.'}}
   }
   function refresh(){
     if(fullMapProvince!=='AB'||!fullMapSelRegions.size){clear();return}
     const grid=document.getElementById('fullMapResultsGrid');if(!grid)return;
     const items=candidates();
     if(!catalogue&&!cataloguePending){cataloguePending=true;index().then(value=>{catalogue=value;cataloguePending=false;if(fullMapProvince==='AB'){if(typeof fullMapRefreshStyles==='function')fullMapRefreshStyles();refresh()}}).catch(()=>{cataloguePending=false})}
     if(!items.length){clear();return}
     const prior=selector?.value||'';
     if(!control||!control.isConnected){
       control=node('section',null,'hs-ab-research hs-ab-main-choices');control.style.cssText='padding:8px 12px;margin:0;border-bottom:1px solid var(--border);flex-shrink:0';
       const label=node('label','Official hunt zone · 2026');label.style.margin='0';selector=node('select');selector.setAttribute('aria-label','Alberta official hunt zone');label.append(selector);control.append(label);
       status=node('p','Choose a draw choice. Official boundaries and historical records are listed separately when unmatched.');status.setAttribute('role','status');status.style.margin='4px 0';control.append(status);
       open=button('Open hunt research');open.hidden=true;control.append(open);grid.before(control);
     }
     selector.replaceChildren(node('option','Choose draw choice'));selector.firstChild.value='';
     for(const item of items){const opt=node('option',item.label);opt.value=item.key;selector.append(opt)}
     if(items.some(i=>i.key===prior)){selector.value=prior;if(selected&&selected.key!==prior)reset()}
     else reset();
     selector.onchange=()=>choose(items.find(i=>i.key===selector.value));
   }
   const show=fullMapShowResults;fullMapShowResults=function(...args){const result=show.apply(this,args);refresh();return result};
   const hide=fullMapHideResults;fullMapHideResults=function(...args){clear();return hide.apply(this,args)};
   const province=fullMapSetProvince;fullMapSetProvince=function(p){if(p!==fullMapProvince)clear();return province.call(this,p)};
 }
 if(typeof fullMapShowResults!=='function'||document.readyState==='loading')document.addEventListener('DOMContentLoaded',initABMainMapChoices,{once:true});else initABMainMapChoices();
 const baseFill=abFillExpandContent;abFillExpandContent=function(idx,c){baseFill(idx,c);mount(document.getElementById('ab-expand-'+idx),c,false)};
 const baseSaved=abFillSavedExpandContent;abFillSavedExpandContent=function(key,c){baseSaved(key,c);mount(document.getElementById('saved-ab-exp-'+key),c,false)};
 const baseToggle=abToggleCard;abToggleCard=function(idx){const el=document.getElementById('ab-expand-'+idx),was=el?.classList.contains('open');baseToggle(idx);const btn=document.getElementById('ab-expbtn-'+idx);btn?.setAttribute('aria-expanded',String(!was));el?.closest('.hs-ab-compact')?.classList.toggle('hs-ab-expanded',!was);if(was)stop(el);else start(el)};
 const baseSavedToggle=abToggleSavedCard;abToggleSavedCard=function(key){const el=document.getElementById('saved-ab-exp-'+key),was=el?.classList.contains('open');baseSavedToggle(key);const btn=document.getElementById('saved-ab-expbtn-'+key);btn?.setAttribute('aria-expanded',String(!was));el?.closest('.hs-ab-compact')?.classList.toggle('hs-ab-expanded',!was);if(was)stop(el);else start(el)};
 const baseDetail=renderDrawDetailPage;renderDrawDetailPage=function(){baseDetail();if(typeof _drawDetailData!=='undefined'&&_drawDetailData?.type==='AB'){const p=document.querySelector('#drawDetailPage .draw-detail-wrap');mount(p,_drawDetailData.data,true);start(p)}};
})();
