let DATA = [];
let WRITEUPS = null;
let WRITEUPS_LOADING = null;
let AB_TERRAIN = null;
let AB_TERRAIN_LOADING = null;
let AB_DATA = [];

// ── ALBERTA PROFILE (localStorage) ──
const AB_PROFILE_KEY = 'huntsmart_ab_profile';
let abProfile = null;

function loadAbProfile() {
  try { abProfile = JSON.parse(localStorage.getItem(AB_PROFILE_KEY)) || null; } catch(e) { abProfile = null; }
}
function saveAbProfile(p) {
  abProfile = p;
  localStorage.setItem(AB_PROFILE_KEY, JSON.stringify(p));
}
function clearAbProfile() {
  abProfile = null;
  localStorage.removeItem(AB_PROFILE_KEY);
}
let activeProvince = 'BC'; // 'BC' or 'AB'

// ── DATA SOURCES ──
const DATA_URL = 'https://raw.githubusercontent.com/jamiegazzola/HuntSmartCanada/main/draws.json';
const WRITEUPS_URL = 'https://raw.githubusercontent.com/jamiegazzola/HuntSmartCanada/main/writeups.json';
const AB_TERRAIN_URL = './ab_terrain.json?v=20261201terrain2';
const AB_DATA_URL = './AlbertaData.json';
const AB_HARVEST_URL = 'https://raw.githubusercontent.com/jamiegazzola/HuntSmartCanada/main/alberta_2024_huntcode_harvest_success_matched_only.json';
let AB_HARVEST = null;
let AB_ELK_HISTORY = null; // { wmu: { year: pct, ... }, ... } — also handles grouped WMUs
let AB_MOOSE_HISTORY = null; // { wmu: { year: pct, ... } }
let AB_MULEDEER_HISTORY = null; // { wmu: { year: pct, ... } }
let AB_ANTELOPE_HISTORY = null; // { wmu: { year: pct, ... } }
let AB_WTDEER_HISTORY = null; // { wmu: { year: pct, ... } }
let AB_BISON_HISTORY = null; // [ { season, pct }, ... ] — province-level, no WMU breakdown

let bcDrawDataPending = null;
function loadAppData() {
  if (DATA.length) return Promise.resolve(DATA);
  if (bcDrawDataPending) return bcDrawDataPending;
  bcDrawDataPending = fetch(DATA_URL)
    .then(response => {
      if (!response.ok) throw new Error(`Failed to load draw data: ${response.status}`);
      return response.json();
    }).then(rows => { DATA = rows; return DATA; })
    .finally(() => { bcDrawDataPending = null; });
  return bcDrawDataPending;
}

let abDataPromise = null;
function loadABData() {
  if (abDataPromise) return abDataPromise;
  const descriptions = loadABTerrain().catch(() => null);
  if (AB_DATA.length > 0) return descriptions.then(() => undefined);
  abDataPromise = Promise.all([fetchABData(), descriptions])
    .then(() => undefined).finally(() => { abDataPromise = null; });
  return abDataPromise;
}
async function fetchABData() {
  if (AB_DATA.length > 0) return;
  const response = await fetch(AB_DATA_URL);
  if (!response.ok) throw new Error(`Failed to load Alberta data: ${response.status}`);
  const raw = await response.json();
  // Filter junk rows and invalid pctDrawn
  const _abJunkWMU = new Set(['Grand Total','Subtotal','Draw Choice','See season dates for locations']);
  const _abJunkHC  = new Set(['Grand Total','Subtotal','Draw Choice']);
  AB_DATA = raw.filter(r =>
    r.wmu &&
    !r.wmu.includes('*') &&
    r.pctDrawn <= 100 &&
    !_abJunkWMU.has(r.wmu) &&
    !_abJunkHC.has(r.huntCode)
  );
  _abAllCardsCache = null; // invalidate card cache
}
async function loadABHarvest() {
  if (AB_HARVEST) return;
  try {
    const r = await fetch(AB_HARVEST_URL);
    const raw = r.ok ? await r.json() : {};
    AB_HARVEST = {};

    // Current matched-only export is a lookup object: { "Species||Draw||WMU": pct }.
    // Retain compatibility with the older record-array export shape as well.
    if (Array.isArray(raw)) {
      for (const rec of raw) {
        const key = `${rec.species}||${rec.draw}||${rec.wmu}`;
        if (!(key in AB_HARVEST) || rec.matchedBy === 'draw_choice') {
          AB_HARVEST[key] = {
            pct: rec.participantSuccessPercent,
            participants: rec.totalParticipants ?? rec.participants ?? rec.licencesIssued ?? rec.total_participants ?? null
          };
        }
      }
    } else if (raw && typeof raw === 'object') {
      for (const [key, value] of Object.entries(raw)) {
        const pct = typeof value === 'number' ? value : value?.pct ?? value?.participantSuccessPercent;
        if (pct !== null && pct !== undefined && Number.isFinite(Number(pct))) {
          AB_HARVEST[key] = {
            pct: Number(pct),
            participants: typeof value === 'object' && value
              ? (value.participants ?? value.totalParticipants ?? value.licencesIssued ?? null)
              : null
          };
        }
      }
    }
  } catch(e) {
    console.error('[ABHarvest] failed:', e);
    AB_HARVEST = {};
  }
}

// Exact grouped source areas remain grouped, rather than being copied into individual WMUs.
let abHarvestHistoryPromise=null;
function abHarvestAreaKey(value){
  const parts=String(value||'').trim().split(/\s*[/,]\s*/);
  return parts.every(p=>/^\d{3}[A-Z]?$/.test(p))?[...new Set(parts)].sort().join('/'):null;
}
function abHarvestHistoryForChoice(c,ch){
  const species=String(c.species||'').toLowerCase();
  if(species==='bison')return {key:null,scope:'Provincial wood bison',data:Object.fromEntries((AB_BISON_HISTORY||[]).map(r=>[String(r.season),r.pct]))};
  const data=species==='elk'?AB_ELK_HISTORY:species==='moose'?AB_MOOSE_HISTORY:species==='mule deer'?AB_MULEDEER_HISTORY:species==='antelope'?AB_ANTELOPE_HISTORY:species==='white-tailed deer'?AB_WTDEER_HISTORY:null;
  const m=String(ch?.label||'').match(/^\d{3}\s+-\s+WMU\s+(\d{3}[A-Z]?(?:\s*[,/]\s*\d{3}[A-Z]?)*)/);
  const key=abHarvestAreaKey(m?m[1]:c.wmu);
  return {key,scope:key?'Resident harvest · WMU '+key.replaceAll('/',', '):'Resident harvest',data:key&&data?data[key]:null};
}
function abHarvestCardSeries(c){
  const choices=c.latestChoices||[];
  if(!choices.length)return abHarvestHistoryForChoice(c,null);
  const series=choices.map(ch=>abHarvestHistoryForChoice(c,ch));
  if(series.every(s=>s.key===series[0].key&&s.scope===series[0].scope))return series[0];
  return {key:null,scope:'Select a draw choice for its harvest history',data:null};
}
// Ten completed calendar years; do not count missing years as zero.
function abHarvestSummary(series){
  const entries=Object.entries(series||{}).filter(([y,v])=>/^\d{4}(?:\/\d{2,4})?$/.test(y)&&Number(y.slice(0,4))<=2025&&v!==null&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=100).map(([y,v])=>[y,Number(v)]).sort((a,b)=>a[0].localeCompare(b[0]));
  const recent=entries.filter(([y])=>Number(y.slice(0,4))>=2016);
  return {entries,recent,rate:recent.length?recent.reduce((s,[,v])=>s+v,0)/recent.length:null,years:recent.length,start:2016,end:2025};
}
function loadABHarvestHistory(){
  if(AB_ELK_HISTORY&&AB_MOOSE_HISTORY&&AB_MULEDEER_HISTORY&&AB_ANTELOPE_HISTORY&&AB_WTDEER_HISTORY&&AB_BISON_HISTORY)return Promise.resolve();
  if(!abHarvestHistoryPromise)abHarvestHistoryPromise=fetch('./ab-harvest-history.json').then(r=>{if(!r.ok)throw Error('Alberta harvest history '+r.status);return r.json()}).then(d=>{
    if(d.edition!==2025||!d.species)throw Error('Invalid Alberta harvest history');
    AB_ELK_HISTORY=d.species.elk||{};AB_MOOSE_HISTORY=d.species.moose||{};AB_MULEDEER_HISTORY=d.species.mule_deer||{};AB_ANTELOPE_HISTORY=d.species.antelope||{};AB_WTDEER_HISTORY=d.species.white_tailed_deer||{};AB_BISON_HISTORY=Array.isArray(d.bison)?d.bison:[];
    if(typeof _abHarvestAvgCache!=='undefined')_abHarvestAvgCache.clear();
  }).catch(e=>console.error('[ABHarvestHistory]',e)).finally(()=>{abHarvestHistoryPromise=null});
  return abHarvestHistoryPromise;
}
function loadABElkHistory(){return loadABHarvestHistory()}
function loadABMooseHistory(){return loadABHarvestHistory()}
function loadABMuleDeerHistory(){return loadABHarvestHistory()}
function loadABAntelopeHistory(){return loadABHarvestHistory()}
function loadABWTDeerHistory(){return loadABHarvestHistory()}
function loadABBisonHistory(){return loadABHarvestHistory()}


async function loadWriteups() {
  if (WRITEUPS) return WRITEUPS;
  if (WRITEUPS_LOADING) return WRITEUPS_LOADING;
  WRITEUPS_LOADING = fetch(WRITEUPS_URL)
    .then(r => r.ok ? r.json() : {})
    .then(data => { WRITEUPS = data; return data; });
  return WRITEUPS_LOADING;
}

function getWriteup(r) {
  if (!WRITEUPS) return null;
  const key = `${r.Species}_${r.MU}_${r.Code}`;
  // Drive estimates come from the selected home city. Keep non-distance access notes.
  return WRITEUPS[key]?.replace(/\s*Approximate Lower Mainland drive:\s*[\d,]+ km \([\d.]+ hrs?\)\./gi,'') || null;
}

async function loadABTerrain() {
  if (AB_TERRAIN) return AB_TERRAIN;
  if (AB_TERRAIN_LOADING) return AB_TERRAIN_LOADING;
  AB_TERRAIN_LOADING = fetch(AB_TERRAIN_URL)
    .then(r => { if (!r.ok) throw new Error('Alberta terrain unavailable: ' + r.status); return r.json(); })
    .then(data => { AB_TERRAIN = data; return data; })
    .finally(() => { AB_TERRAIN_LOADING = null; });
  return AB_TERRAIN_LOADING;
}

function getABTerrain(species, wmu) {
  if (!AB_TERRAIN) return null;
  // Exact species+wmu match
  const key = `${species}||${wmu}`;
  return AB_TERRAIN[key] || null;
}

async function startApp() {
  try {
    loadAbProfile();
    const requestedPage = window.HSAppRoutes.resolve();
    const researchLink = window.location.hash.startsWith('#bcleh?');
    const requestedHuntingMap = requestedPage === 'map';
    const requestedGosMap = requestedPage === 'bcOpenSeasons';
    // Speed: the homepage does not wait for the 7 MB BC draw file. Draw pages are gated in showPage() until it loads;
    // after startup it is prefetched into the HTTP cache (download only, no parse) so opening Draws stays quick.
    const requestedHome = !researchLink && !requestedHuntingMap && !requestedGosMap && requestedPage === 'home';
    if(requestedGosMap) void window.__HS_WMU_VECTOR_TILES__?.prepareGOSRegions().catch(()=>{});
    if (researchLink || requestedHuntingMap || requestedGosMap) {
      // The map only needs the compact WMU index and draw records. Fetch in
      // parallel and leave the expensive hidden draw-card page unmounted.
      void window.__HS_WMU_VECTOR_TILES__?.loadManifest().catch(()=>{});
    }
    if(researchLink){
      const unit = new URLSearchParams(window.location.hash.slice(7)).get('wmu');
      if(/^[1-8]-\d{1,2}$/.test(unit||'') && typeof _lehGetZones==='function')void _lehGetZones([unit]).catch(()=>{});
    }
    // GOS uses its independent regulation inventory, not the large BC LEH draw file.
    // Start its map while draw data downloads; retain the existing ready event for
    // all features that actually depend on DATA.
    if (requestedGosMap) {
      window.__HS_GOS_EARLY_START__ = true;
      window.HSAppRoutes.restore();
    }
    // GOS navigation already gates draw-dependent pages through loadAppData.
    if ((!requestedGosMap && !requestedHome) || researchLink) await loadAppData();
    if(!researchLink && !requestedHuntingMap && !requestedGosMap && DATA.length){
      buildSpeciesChips();
      buildMUList();
      buildClassChips();
      applyFilters();
    }
    // On a return from Species Distribution, start directly in the hunting map.
    // Routing must happen AFTER draw data is ready: an unconditional Home reset
    // here previously overrode the destination selected during page loading.
    const userAlreadyNavigated = [
      'filterPage', 'drawsPage', 'savedPage', 'mapPage', 'abProfilePage',
      'abFilterPage', 'abDrawsPage', 'drawDetailPage', 'bcOpenSeasonsPage'
    ].some(function (id) {
      const el = document.getElementById(id);
      return el && el.style.display === 'block';
    });
    // Also preserve taps on Draws, Maps, or Saved made before data finishes.
    if (!requestedGosMap && !userAlreadyNavigated && !researchLink) window.HSAppRoutes.restore();
    window.__HS_GOS_EARLY_START__ = (requestedGosMap || requestedHome) && !DATA.length;
    updateSavedBadge();
    window.__HUNTSMART_MAIN_APP_READY__ = true;
    window.dispatchEvent(new Event('huntsmart:main-app-ready'));
    // Demand-load Alberta records on its existing navigation paths. Only the
    // small descriptions are warmed after startup; no 11 MB province prefetch.
    const warmDescriptions = () => {
      void loadWriteups().catch(() => {});
      if (requestedHome && !DATA.length) { const l = document.createElement('link'); l.rel = 'prefetch'; l.as = 'fetch'; l.crossOrigin = 'anonymous'; l.href = DATA_URL; document.head.appendChild(l); }
    };
    if (!researchLink && !requestedHuntingMap && !requestedGosMap) {
      if ('requestIdleCallback' in window) requestIdleCallback(warmDescriptions, { timeout:5000 });
      else setTimeout(warmDescriptions, 3000);
    }
  } catch (error) {
    console.error(error);
    document.body.innerHTML = '<div style="padding:24px;font-family:DM Sans, sans-serif;color:#f0f2f4;background:#111214;min-height:100vh">Failed to load app data.</div>';
  }
}

