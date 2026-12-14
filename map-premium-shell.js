/* HuntSmart Premium Map Shell
   Final presentation/interaction layer for the Interactive Map.
   Keeps the Mapbox canvas stable while selected-unit intelligence floats above it. */
(function () {
  'use strict';

  if (window.__HUNTSMART_PREMIUM_MAP_SHELL__) return;
  window.__HUNTSMART_PREMIUM_MAP_SHELL__ = true;

  const MOBILE_QUERY = '(max-width: 768px)';
  const STYLE_ID = 'hsPremiumMapShellStyles';
  let drawerObserver = null;

  function isMobile() {
    return !!(window.matchMedia && window.matchMedia(MOBILE_QUERY).matches);
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
/* ===== HuntSmart premium map shell ===== */
#mapPage.hs-premium-map {
  --hs-inspector-width: clamp(350px, 32vw, 450px);
  --hs-map-gap: 14px;
  --hs-map-surface: rgba(12,16,14,.92);
  --hs-map-surface-strong: rgba(12,16,14,.975);
  --hs-map-border: rgba(255,255,255,.12);
  --hs-map-border-strong: rgba(255,255,255,.18);
  --hs-map-accent: #65d576;
  --hs-map-muted: rgba(236,241,237,.58);
}

@media (min-width: 769px) {
  #mapPage.hs-premium-map .fullmap-body {
    position: relative !important;
    display: block !important;
    overflow: hidden !important;
  }
  #mapPage.hs-premium-map .fullmap-container {
    position: absolute !important;
    inset: 0 !important;
    width: 100% !important;
    height: 100% !important;
    min-width: 0 !important;
  }

  #mapPage.hs-premium-map .fullmap-floating-search {
    width: 230px !important;
    max-width: 230px !important;
  }
  #mapPage.hs-premium-map .fullmap-floating-search .fullmap-search-input {
    width: 100% !important;
    max-width: 100% !important;
  }
  body #mapPage.hs-premium-map .fullmap-topbar {
    left: 252px !important;
    right: auto !important;
    width: max-content !important;
    max-width: none !important;
    min-width: 0 !important;
    padding: 0 !important;
    overflow: visible !important;
  }
  body #mapPage.hs-premium-map .fullmap-topbar .fullmap-toolbar-main {
    width: max-content !important;
    max-width: none !important;
    flex: 0 0 auto !important;
    overflow: visible !important;
  }
  body #mapPage.hs-premium-map .fullmap-toolbar-main > .hs-map-research-open {
    flex: 0 0 auto !important;
  }
  #mapPage.hs-premium-map .fullmap-basemap-buttons,
  #mapPage.hs-premium-map .fullmap-toolbar-main > *:has(input[type="range"]),
  #mapPage.hs-premium-map #fullMapClearBtn,
  #mapPage.hs-premium-map #fullMapExpandBtn {
    display: none !important;
  }
  #mapPage.hs-premium-map #fullMapSpeciesSelect {
    width: 136px !important;
    min-width: 136px !important;
    max-width: 136px !important;
  }
  #mapPage.hs-premium-map #hsWorldSettingsBtn {
    min-width: 78px !important;
    padding: 0 12px !important;
  }

  #mapPage.hs-premium-map #hsWorldSettingsPanel {
    position: fixed !important;
    left: 252px !important;
    right: auto !important;
    top: 112px !important;
    width: min(365px, calc(100vw - 32px)) !important;
    max-height: min(620px, calc(100dvh - 132px)) !important;
    z-index: 9470 !important;
  }
  #mapPage.hs-premium-map #hsWorldSettingsPanel .hs-wc-panel-body > .hs-wc-section {
    display: block !important;
  }

  #mapPage.hs-premium-map #fullMapResultsDrawer {
    position: absolute !important;
    top: 70px !important;
    right: var(--hs-map-gap) !important;
    bottom: auto !important;
    left: auto !important;
    z-index: 9360 !important;
    width: var(--hs-inspector-width) !important;
    min-width: 0 !important;
    max-width: calc(100% - 28px) !important;
    height: auto !important;
    min-height: 0 !important;
    max-height: min(480px, calc(100% - 84px)) !important;
    margin: 0 !important;
    border: 1px solid var(--hs-map-border) !important;
    border-radius: 10px !important;
    background: #111713 !important;
    box-shadow: 0 6px 20px rgba(0,0,0,.30) !important;
    overflow: hidden !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    animation: hsInspectorIn .18s ease-out both;
  }
  @keyframes hsInspectorIn {
    from { opacity: 0; transform: translateX(10px); }
    to { opacity: 1; transform: translateX(0); }
  }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-results-header {
    position: sticky !important;
    top: 0 !important;
    z-index: 4 !important;
    flex: 0 0 auto !important;
    padding: 10px 12px 8px !important;
    border-bottom: 1px solid rgba(255,255,255,.08) !important;
    background: rgba(12,16,14,.97) !important;
    backdrop-filter: blur(18px) !important;
    -webkit-backdrop-filter: blur(18px) !important;
  }
  #mapPage.hs-premium-map .fullmap-results-title-row {
    align-items: flex-start !important;
    gap: 10px !important;
  }
  #mapPage.hs-premium-map .fullmap-results-title-wrap {
    min-width: 0 !important;
    flex: 1 1 auto !important;
  }
  #mapPage.hs-premium-map .hs-premium-kicker {
    display: block;
    margin: 0 0 4px;
    color: rgba(236,241,237,.45);
    font-size: 9px;
    line-height: 1;
    font-weight: 800;
    letter-spacing: .11em;
    text-transform: uppercase;
  }
  #mapPage.hs-premium-map .fullmap-results-title {
    display: block !important;
    color: #f4f7f4 !important;
    font-size: 17px !important;
    line-height: 1.2 !important;
    font-weight: 760 !important;
    letter-spacing: -.015em !important;
  }
  #mapPage.hs-premium-map .fullmap-results-count {
    display: inline-flex !important;
    align-items: center !important;
    margin-top: 6px !important;
    padding: 3px 7px !important;
    border: 1px solid rgba(255,255,255,.08) !important;
    border-radius: 999px !important;
    background: rgba(255,255,255,.04) !important;
    color: var(--hs-map-muted) !important;
    font-size: 10px !important;
    font-weight: 650 !important;
  }
  #mapPage.hs-premium-map .fullmap-goto-btn {
    min-height: 32px !important;
    padding: 0 9px !important;
    border: 1px solid rgba(101,213,118,.22) !important;
    border-radius: 9px !important;
    background: rgba(101,213,118,.08) !important;
    color: #c8f8ce !important;
    font-size: 10px !important;
    font-weight: 720 !important;
    white-space: nowrap !important;
  }
  #mapPage.hs-premium-map .fullmap-close-results {
    width: 32px !important;
    height: 32px !important;
    min-width: 32px !important;
    border: 1px solid rgba(255,255,255,.09) !important;
    border-radius: 9px !important;
    background: rgba(255,255,255,.035) !important;
    color: rgba(236,241,237,.62) !important;
  }
  #mapPage.hs-premium-map .fullmap-close-results:hover,
  #mapPage.hs-premium-map .fullmap-goto-btn:hover {
    border-color: rgba(255,255,255,.18) !important;
    color: #fff !important;
    background: rgba(255,255,255,.07) !important;
  }

  #mapPage.hs-premium-map .hs-premium-inspector-summary {
    display: grid;
    grid-template-columns: minmax(0,1fr) auto;
    gap: 3px 12px;
    align-items: center;
    margin: 12px 0 10px;
    padding: 11px 12px;
    border: 1px solid rgba(101,213,118,.15);
    border-radius: 12px;
    background: linear-gradient(135deg, rgba(101,213,118,.09), rgba(255,255,255,.025));
  }
  #mapPage.hs-premium-map .hs-premium-summary-label {
    grid-column: 1 / -1;
    color: rgba(236,241,237,.47);
    font-size: 9px;
    font-weight: 800;
    letter-spacing: .09em;
    text-transform: uppercase;
  }
  #mapPage.hs-premium-map .hs-premium-summary-species {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #f4f7f4;
    font-size: 12px;
    font-weight: 720;
  }
  #mapPage.hs-premium-map .hs-premium-summary-value {
    color: #70dd7e;
    font-size: 16px;
    line-height: 1;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  #mapPage.hs-premium-map .fullmap-results-sort-row {
    display: flex !important;
    align-items: center !important;
    gap: 5px !important;
    padding: 0 !important;
    margin: 0 !important;
  }
  #mapPage.hs-premium-map .fullmap-sort-btn {
    min-height: 29px !important;
    padding: 0 9px !important;
    border-radius: 8px !important;
    font-size: 10px !important;
  }
  #mapPage.hs-premium-map .fullmap-leh-species-wrap {
    margin-top: 9px !important;
    width: 100% !important;
  }
  #mapPage.hs-premium-map .fullmap-leh-species-wrap select {
    width: 100% !important;
    min-height: 35px !important;
    border-radius: 9px !important;
  }

  #mapPage.hs-premium-map .fullmap-results-grid {
    min-height: 0 !important;
    overflow-y: auto !important;
    overscroll-behavior: contain !important;
    padding: 11px !important;
    scrollbar-width: thin;
    scrollbar-color: rgba(255,255,255,.16) transparent;
  }
  #mapPage.hs-premium-map .fm-card {
    margin: 0 0 8px !important;
    padding: 12px 12px 11px !important;
    border: 1px solid rgba(255,255,255,.08) !important;
    border-radius: 12px !important;
    background: rgba(255,255,255,.035) !important;
    box-shadow: none !important;
  }
  #mapPage.hs-premium-map .fm-card:hover {
    transform: translateY(-1px) !important;
    border-color: rgba(255,255,255,.14) !important;
    background: rgba(255,255,255,.055) !important;
  }
  #mapPage.hs-premium-map .fm-card-species {
    font-size: 13px !important;
    line-height: 1.15 !important;
  }
  #mapPage.hs-premium-map .fm-card-meta {
    margin-top: 3px !important;
    font-size: 10.5px !important;
    color: rgba(236,241,237,.48) !important;
  }
  #mapPage.hs-premium-map .fm-card-odds {
    font-size: 18px !important;
    line-height: 1 !important;
    font-variant-numeric: tabular-nums;
  }
  #mapPage.hs-premium-map .fm-card-bottom {
    gap: 5px !important;
    margin-top: 9px !important;
  }
  #mapPage.hs-premium-map .fm-card-code,
  #mapPage.hs-premium-map .fm-card-success {
    font-size: 9.5px !important;
  }


  /* Floating comparison panel — the same three-column model as mobile.
     Keep the panel content-sized instead of occupying the full map height. */
  #mapPage.hs-premium-map #fullMapResultsDrawer .hs-premium-kicker,
  #mapPage.hs-premium-map #fullMapResultsDrawer .hs-premium-inspector-summary,
  #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-leh-species-wrap.hs-leh-species-synced,
  #mapPage.hs-premium-map #fullMapResultsDrawer:has(.fm-no-results) .fullmap-results-sort-row,
  #mapPage.hs-premium-map #fullMapResultsDrawer:has(.fm-no-results) .fullmap-leh-species-wrap {
    display: none !important;
  }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-results-count {
    margin-top: 3px !important; padding: 0 !important;
    border: 0 !important; border-radius: 0 !important; background: none !important;
    font-size: 11px !important; font-weight: 500 !important;
  }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-results-sort-row { margin-top: 8px !important; }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-results-grid {
    display: flex !important;
    flex-direction: column !important;
    flex: 0 1 auto !important;
    min-height: 0 !important;
    max-height: none !important;
    gap: 0 !important;
    padding: 0 12px 6px !important;
    overflow-y: auto !important;
    mask-image: none !important;
    -webkit-mask-image: none !important;
  }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-heading,
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-top {
    display: grid !important;
    grid-template-columns: minmax(0,1fr) minmax(66px,23%) minmax(65px,23%) !important;
    align-items: center !important;
    gap: 8px !important;
  }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-heading {
    flex: 0 0 auto; position: sticky; top: 0; z-index: 1;
    padding: 7px 3px;
    background: #111713; color: #a8b4aa;
    border-bottom: 1px solid rgba(255,255,255,.15);
    font-size: 11px; font-weight: 600;
  }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-heading > :not(:first-child),
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-success,
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-odds-context { text-align: right !important; }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card {
    flex: 0 0 auto !important;
    min-height: 44px !important;
    margin: 0 !important;
    padding: 7px 3px !important;
    border: 0 !important;
    border-bottom: 1px solid rgba(255,255,255,.09) !important;
    border-radius: 0 !important;
    background: transparent !important;
  }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card:last-child { border-bottom: 0 !important; }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card:hover,
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card:focus-visible {
    transform: none !important; background: #202c23 !important;
  }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-species,
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-meta,
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-bottom { display: none !important; }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-identity { min-width: 0 !important; }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-copy,
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-success { display: block !important; min-width: 0; }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-title {
    font-size: 13px; line-height: 1.25; font-weight: 600; color: #f4f7f4; overflow-wrap: anywhere;
  }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-meta,
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-success small,
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-basis {
    font-size: 10px !important; line-height: 1.2 !important; color: #a1aea4 !important;
    margin: 2px 0 0 !important;
  }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-meta:empty { display: none !important; }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-success small { display: block; }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-success,
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-odds {
    font-size: 14px !important; line-height: 1.2 !important; font-weight: 650 !important;
    font-variant-numeric: tabular-nums;
  }
  #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-odds-context { max-width: none !important; min-width: 0; }
  body:has(#mapPage.hs-premium-results-open) #hsFullMapTooltip { display: none !important; }

  #mapPage.hs-premium-map #fullMapControlStack {
    transition: right .18s ease, opacity .15s ease !important;
  }
  #mapPage.hs-premium-map.hs-premium-results-open #fullMapControlStack {
    right: calc(var(--hs-inspector-width) + 30px) !important;
  }
  #mapPage.hs-premium-map.hs-premium-results-open .mapboxgl-ctrl-bottom-right {
    right: calc(var(--hs-inspector-width) + 18px) !important;
  }
}

@media (min-width: 769px) and (max-width: 1080px) {
  #mapPage.hs-premium-map { --hs-inspector-width: 350px; }
  #mapPage.hs-premium-map .fullmap-floating-search {
    width: 195px !important;
    max-width: 195px !important;
  }
  body #mapPage.hs-premium-map .fullmap-topbar { left: 217px !important; }
  #mapPage.hs-premium-map #hsWorldSettingsPanel { left: 217px !important; }
  #mapPage.hs-premium-map #fullMapSpeciesSelect {
    width: 122px !important;
    min-width: 122px !important;
    max-width: 122px !important;
  }
}

@media (min-width: 769px) and (max-width: 920px) {
  /* No overlap with the right-hand province/mode controls on small tablets. */
  body #mapPage.hs-premium-map .fullmap-topbar { left: 14px !important; top: 64px !important; }
  body #mapPage.hs-premium-map #hsWorldSettingsPanel { left: 14px !important; top: 162px !important; }
}

@media (max-width: 768px) {
  /* A content-fit card over the map, capped so longer lists scroll internally. */
  body #mapPage.hs-premium-map #fullMapResultsDrawer.hs-drawer-open {
    position: absolute !important;
    inset: auto max(8px, env(safe-area-inset-right)) 8px max(8px, env(safe-area-inset-left)) !important;
    z-index: 9460 !important;
    display: flex !important;
    flex-direction: column !important;
    width: auto !important;
    max-width: none !important;
    height: auto !important;
    min-height: 0 !important;
    max-height: min(62%, 460px) !important;
    margin: 0 !important;
    border: 1px solid rgba(255,255,255,.15) !important;
    border-radius: 16px !important;
    background: rgba(12,16,14,.985) !important;
    box-shadow: 0 8px 28px rgba(0,0,0,.42) !important;
    overflow: hidden !important;
    animation: none !important;
    transition: none !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer:not(.hs-drawer-open) {
    display: none !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer.hs-drawer-open::before {
    content: '';
    display: block;
    flex: 0 0 auto;
    width: 34px;
    height: 4px;
    margin: 6px auto 0;
    border-radius: 999px;
    background: rgba(255,255,255,.25);
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-results-header {
    flex: 0 0 auto !important;
    padding: 5px 12px 7px !important;
    border-bottom: 1px solid rgba(255,255,255,.09) !important;
    background: transparent !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-results-title-row {
    display: flex !important;
    align-items: flex-start !important;
    flex-wrap: nowrap !important;
    padding: 0 !important;
    gap: 8px !important;
    margin: 0 !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-results-title-wrap {
    display: block !important;
    flex: 1 1 auto !important;
    min-width: 0 !important;
    text-align: left !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-results-title {
    display: block !important;
    font-size: 16px !important;
    font-weight: 750 !important;
    white-space: normal !important;
    overflow: visible !important;
    line-height: 1.25 !important;
    color: #f4f7f4 !important;
    margin: 0 !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-results-count {
    display: block !important;
    width: auto !important;
    color: rgba(236,241,237,.70) !important;
    font-size: 12px !important;
    font-weight: 500 !important;
    background: none !important;
    border: 0 !important;
    padding: 0 !important;
    margin: 3px 0 0 !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-close-results {
    box-sizing: border-box !important;
    width: 44px !important;
    height: 44px !important;
    min-width: 44px !important;
    min-height: 44px !important;
    flex: 0 0 44px !important;
    border-radius: 50% !important;
    color: #f4f7f4 !important;
    background: rgba(255,255,255,.09) !important;
    font-size: 20px !important;
    padding: 0 !important;
    pointer-events: auto !important;
    touch-action: manipulation !important;
    position: relative !important;
    z-index: 3 !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .hs-premium-kicker,
  body #mapPage.hs-premium-map #fullMapResultsDrawer .hs-premium-inspector-summary,
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-goto-btn,
  body #mapPage.hs-premium-map #fullMapResultsDrawer:has(.fm-no-results) .fullmap-results-sort-row,
  body #mapPage.hs-premium-map #fullMapResultsDrawer:has(.fm-no-results) .fullmap-leh-species-wrap,
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-leh-species-wrap.hs-leh-species-synced,
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-leh-species-wrap[style*="display: none"] {
    display: none !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-leh-species-wrap {
    margin: 5px 0 0 !important;
    width: 100% !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-results-sort-row {
    margin: 6px 0 0 !important;
    gap: 6px !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-sort-btn {
    min-height: 36px !important;
    height: 36px !important;
    font-size: 11px !important;
    padding: 0 10px !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fullmap-results-grid {
    display: flex !important;
    flex-direction: column !important;
    flex: 0 1 auto !important;
    min-height: 0 !important;
    max-height: none !important;
    gap: 0 !important;
    overflow-y: auto !important;
    padding: 0 12px 8px !important;
    mask-image: none !important;
    -webkit-mask-image: none !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card {
    flex: 0 0 auto !important;
    gap: 3px !important;
    padding: 5px 2px !important;
    margin: 0 !important;
    min-height: 44px !important;
    background: transparent !important;
    border: 0 !important;
    border-bottom: 1px solid rgba(255,255,255,.09) !important;
    border-radius: 0 !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card:last-child {
    border-bottom: 0 !important;
  }
  /* Mobile comparison table: aligned values and one tap target per hunt.
     Desktop uses the existing card markup and layout. */
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-heading,
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-top {
    display: grid !important;
    grid-template-columns: minmax(0,1fr) minmax(58px,23%) minmax(60px,23%) !important;
    gap: 6px !important;
    align-items: center !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-heading {
    position: sticky;
    top: 0;
    z-index: 1;
    flex: 0 0 auto;
    padding: 7px 2px 6px;
    background: #0c100e;
    border-bottom: 1px solid rgba(255,255,255,.15);
    color: #a8b4aa;
    font-size: 11px;
    font-weight: 600;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-heading > :not(:first-child),
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-success {
    text-align: right !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-success {
    display: block !important;
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-comparison-success small {
    display: block;
    font-size: 9px;
    color: rgba(236,241,237,.60);
    line-height: 1.15;
    margin-top: 2px;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-identity {
    min-width: 0 !important;
    flex: 1 1 auto !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-species,
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-meta,
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-bottom {
    display: none !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-copy {
    display: block !important;
    min-width: 0;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-title {
    font-size: 13px !important;
    font-weight: 600 !important;
    line-height: 1.2 !important;
    color: #f4f7f4 !important;
    overflow-wrap: anywhere;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-meta,
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-success {
    color: rgba(236,241,237,.66) !important;
    font-size: 10px !important;
    line-height: 1.2 !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-meta:empty {
    display: none !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-success {
    border: 0 !important;
    background: transparent !important;
    padding: 0 !important;
    color: #e1e8e1 !important;
    font-size: 13px !important;
    font-weight: 600 !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-success.fill-high { color: var(--green) !important; }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-success.fill-mid { color: var(--yellow) !important; }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-mobile-row-success.fill-low { color: var(--red) !important; }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-top {
    align-items: center !important;
    gap: 6px !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-odds-context {
    flex: 0 0 auto !important;
    text-align: right !important;
    max-width: none !important;
    min-width: 0 !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-odds {
    font-size: 14px !important;
    font-weight: 650 !important;
    font-variant-numeric: tabular-nums;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-card-basis {
    font-size: 9px !important;
    line-height: 1.15 !important;
    margin: 2px 0 0 !important;
  }
  body:has(#mapPage.hs-premium-results-open) #hsFullMapTooltip {
    display: none !important;
  }
  body #mapPage.hs-premium-map #fullMapResultsDrawer .fm-no-results {
    padding: 14px 4px !important;
    font-size: 13px !important;
    text-align: left !important;
  }
  #mapPage.hs-premium-map.hs-premium-results-expanded #hsBrCluster,
  #mapPage.hs-premium-map.hs-premium-results-expanded #hsRail {
    opacity: 0 !important;
    pointer-events: none !important;
  }
  #mapPage.hs-premium-map.hs-premium-results-open #hsRbCards {
    background: rgba(101,213,118,.14) !important;
    border-color: rgba(101,213,118,.30) !important;
  }
}

@media (prefers-reduced-motion: reduce) {
  #mapPage.hs-premium-map #fullMapResultsDrawer,
  #mapPage.hs-premium-map #fullMapControlStack,
  #mapPage.hs-premium-map #hsBrCluster {
    animation: none !important;
    transition: none !important;
  }
}
`;
    document.head.appendChild(style);
  }

  function page() { return document.getElementById('mapPage'); }
  function drawer() { return document.getElementById('fullMapResultsDrawer'); }

  function resultsVisible() {
    const d = drawer();
    if (!d) return false;
    if (isMobile()) return d.classList.contains('hs-drawer-open') && getComputedStyle(d).display !== 'none';
    return getComputedStyle(d).display !== 'none';
  }

  function closeLayersPanel() {
    try {
      if (typeof window.hsWcCloseSettings === 'function') window.hsWcCloseSettings();
      if (typeof window.hsFallbackCloseLayers === 'function') window.hsFallbackCloseLayers();
    } catch (_) {}
  }

  function updateToolbar() {
    const p = page();
    if (!p) return;
    p.classList.add('hs-premium-map');
    const search = document.getElementById('fullMapSearchInput');
    if (search && search.placeholder !== 'Search places or WMU…') search.placeholder = 'Search places or WMU…';
    const layers = document.getElementById('hsWorldSettingsBtn');
    if (layers) {
      const text = layers.querySelector('span');
      if (text && text.textContent !== 'Layers') text.textContent = 'Layers';
      layers.title = 'Basemap, terrain and map layers';
      layers.setAttribute('aria-label', 'Basemap, terrain and map layers');
    }
    const viewAll = document.getElementById('fullMapGotoBtn');
    if (viewAll && viewAll.textContent.trim() !== 'View all draws') viewAll.textContent = 'View all draws';
  }

  function decorateInspector() {
    const d = drawer();
    if (!d) return;
    const header = d.querySelector('.fullmap-results-header');
    const title = d.querySelector('#fullMapResultsTitle');
    const titleWrap = d.querySelector('.fullmap-results-title-wrap');
    const sortRow = d.querySelector('.fullmap-results-sort-row');
    const firstCard = d.querySelector('.fm-card');

    if (titleWrap && title && !titleWrap.querySelector('.hs-premium-kicker')) {
      const kicker = document.createElement('span');
      kicker.className = 'hs-premium-kicker';
      kicker.textContent = 'Selected unit';
      if (title.parentNode === titleWrap) titleWrap.insertBefore(kicker, title);
      else titleWrap.prepend(kicker);
    }

    let summary = header && header.querySelector('.hs-premium-inspector-summary');
    if (!firstCard) {
      if (summary) summary.remove();
      return;
    }

    const species = firstCard.querySelector('.fm-card-species');
    const odds = firstCard.querySelector('.fm-card-odds');
    const success = firstCard.querySelector('.fm-card-success');
    const successSort = !!document.querySelector('#fmSortSuccess.active');
    const [successValue, successBasis] = (success?.textContent || '').split(' success · ');
    const value = successSort ? (successBasis ? successValue : '') : odds?.textContent.trim();
    const basis = successSort ? successBasis : firstCard.querySelector('.fm-card-basis')?.textContent.trim();
    const label = successSort ? 'Highest hunter success' : firstCard.classList.contains('hs-bc-state-revised')?'Historical draw odds':'Best draw odds';
    const labelText = basis ? `${label} · ${basis}` : label;
    const speciesText = species ? species.textContent.trim() : 'Top opportunity';
    const valueText = value || '—';

    if (!summary && header) {
      summary = document.createElement('div');
      summary.className = 'hs-premium-inspector-summary';
      summary.innerHTML = '<span class="hs-premium-summary-label"></span>' +
        '<strong class="hs-premium-summary-species"></strong>' +
        '<b class="hs-premium-summary-value"></b>';
      if (sortRow && sortRow.parentNode === header) header.insertBefore(summary, sortRow);
      else header.appendChild(summary);
    }
    if (summary) {
      const labelEl = summary.querySelector('.hs-premium-summary-label');
      const speciesEl = summary.querySelector('.hs-premium-summary-species');
      const valueEl = summary.querySelector('.hs-premium-summary-value');
      if (labelEl && labelEl.textContent !== labelText) labelEl.textContent = labelText;
      if (speciesEl && speciesEl.textContent !== speciesText) speciesEl.textContent = speciesText;
      if (valueEl && valueEl.textContent !== valueText) valueEl.textContent = valueText;
    }
  }

  function syncDrawerState() {
    const p = page();
    const d = drawer();
    if (!p || !d) return;
    const visible = resultsVisible();
    p.classList.toggle('hs-premium-results-open', visible);
    const expanded = visible && isMobile() && !d.classList.contains('is-collapsed');
    p.classList.toggle('hs-premium-results-expanded', expanded);
    if (visible) {
      closeLayersPanel();
      decorateInspector();
    }
  }

  function showMobileCard() {
    if (!isMobile()) return;
    if (typeof fullMapProvince!=='undefined'&&fullMapProvince==='BC'&&!fullMapResearchRegion&&!fullMapSelRegions.size) return;
    const d = drawer();
    const body = document.getElementById('fullMapBody');
    if (!d) return;
    d.classList.remove('is-collapsed');
    d.classList.add('hs-drawer-open', 'hs-compact-results');
    d.style.setProperty('display', 'flex', 'important');
    if (body) body.classList.add('hs-drawer-open');
  }

  function hideMobileCard() {
    if (!isMobile()) return;
    const d = drawer();
    if (!d) return;
    d.classList.remove('hs-drawer-open', 'is-collapsed', 'hs-compact-results');
    d.style.setProperty('display', 'none', 'important');
    document.getElementById('fullMapBody')?.classList.remove('hs-drawer-open', 'drawer-open');
    document.getElementById('hsBrCluster')?.classList.remove('hs-hidden', 'drawer-open');
    document.getElementById('hsRbCards')?.classList.remove('hs-active');
    syncDrawerState();
  }

  function dismissMobileCard() {
    if (!isMobile() || !resultsVisible() || !page()?.getClientRects().length) return;
    window.fullMapCloseResults();
  }

  function wrapFunction(name, after) {
    const current = window[name];
    if (typeof current !== 'function' || current.__hsPremiumWrapped) return;
    const wrapped = function () {
      const result = current.apply(this, arguments);
      try { after && after.apply(this, arguments); } catch (_) {}
      return result;
    };
    wrapped.__hsPremiumWrapped = true;
    wrapped.__hsPremiumOriginal = current;
    window[name] = wrapped;
    try { eval(name + ' = window[name]'); } catch (_) {}
  }

  function installWrappers() {
    wrapFunction('fullMapShowResults', function () {
      if (isMobile()) showMobileCard();
      setTimeout(syncDrawerState, 0);
      setTimeout(syncDrawerState, 80);
    });
    wrapFunction('fullMapHideResults', function () {
      hideMobileCard();
      setTimeout(syncDrawerState, 0);
    });
    wrapFunction('fullMapCloseResults', function () {
      hideMobileCard();
      if (typeof window.hsClearSelectedLEHZone === 'function') window.hsClearSelectedLEHZone();
      setTimeout(syncDrawerState, 0);
    });
    ['fullMapClearAll', 'fullMapSetProvince'].forEach(function (name) {
      wrapFunction(name, function () { setTimeout(syncDrawerState, 0); });
    });
    wrapFunction('fullMapSetSort', function () {
      setTimeout(function () { decorateInspector(); syncDrawerState(); }, 0);
    });
    wrapFunction('hsCardsToggle', function () {
      if (isMobile() && drawer()?.classList.contains('hs-drawer-open')) showMobileCard();
      else hideMobileCard();
      setTimeout(syncDrawerState, 0);
      setTimeout(syncDrawerState, 120);
    });
  }

  function observeDrawer() {
    const d = drawer();
    if (!d || d.__hsPremiumObserved) return;
    d.__hsPremiumObserved = true;
    const header = d.querySelector('.fullmap-results-header');
    let start = null;
    header?.addEventListener('touchstart', function (event) {
      start = null;
      if (!isMobile() || event.touches.length !== 1 || event.target.closest('button,select,label,a,input')) return;
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });
    header?.addEventListener('touchend', function (event) {
      const from = start;
      start = null;
      if (!from || !event.changedTouches.length) return;
      const touch = event.changedTouches[0];
      if (touch.clientY - from.y >= 48 && Math.abs(touch.clientX - from.x) < 55) dismissMobileCard();
    }, { passive: true });
    header?.addEventListener('touchcancel', function () { start = null; }, { passive: true });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') dismissMobileCard();
    });
    document.addEventListener('click', function (event) {
      if (!isMobile() || !resultsVisible() || !page()?.getClientRects().length) return;
      const canvas = event.target.closest('#fullMapLeaflet .mapboxgl-canvas');
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const hit = { point: [event.clientX - rect.left, event.clientY - rect.top] };
      // A real WMU/LEH hit still selects or toggles the region as before.
      try {
        if (_getTopWMUFeatureAtPoint(hit) || _getTopLEHFeatureAtPoint(hit)) return;
      } catch (_) { return; }
      dismissMobileCard();
    }, true);
    drawerObserver = new MutationObserver(function (mutations) {
      if (!mutations.some(function (mutation) { return mutation.type === 'attributes'; })) return;
      syncDrawerState();
    });
    drawerObserver.observe(d, {
      attributes: true,
      attributeFilter: ['class', 'style']
    });
  }

  function refreshShell() {
    injectStyles();
    updateToolbar();
    installWrappers();
    observeDrawer();
    syncDrawerState();
  }

  function install() {
    refreshShell();
    window.__HUNTSMART_COMPACT_MAP_RESULTS__ = true;
    window.__HUNTSMART_COMPACT_MAP_ROWS__ = true;
    window.__HUNTSMART_MAP_COMPARISON_TABLE__ = true;
    window.__HUNTSMART_FLOATING_DESKTOP_RESULTS__ = true;
    setTimeout(refreshShell, 200);
    setTimeout(refreshShell, 700);
    window.addEventListener('resize', function () { setTimeout(syncDrawerState, 0); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true });
  else install();
})();
