(() => {
  'use strict';
  const species=document.querySelector('.species-control');
  const era=document.getElementById('era-control');
  const province=document.querySelector('.province-control');
  const tools=document.querySelector('.map-tools');
  const opacity=document.querySelector('.opacity-control');
  const success=document.getElementById('hs-harvest-toggle');
  const note=document.getElementById('layer-note');
  if(!species||!era||!province||!tools||!opacity||!success) {
    console.error('HuntSmart compact map controls were not found.');
    return;
  }
  // The four mutually exclusive legends can wrap differently by species and
  // viewport. Reserve their actual height so the map inspector never covers them.
  const legends=[...document.querySelectorAll('#hs-metric-legend,#hs-history-legend,#hs-modern-legend,#hs-bear-legend,#hs-grizzly-legend,#hs-trophy-legend')];
  const syncLegendSpace=()=>{
    const height=Math.ceil(Math.max(0,...legends.filter(el=>!el.hidden&&getComputedStyle(el).display!=='none').map(el=>el.getBoundingClientRect().height)));
    document.documentElement.style.setProperty('--hs-legend-height',height+'px');
    document.documentElement.style.setProperty('--hs-legend-gap',height?'10px':'0px');
  };
  if(typeof ResizeObserver!=='undefined'){
    const observer=new ResizeObserver(syncLegendSpace);
    legends.forEach(el=>observer.observe(el));
  }
  const legendVisibility=new MutationObserver(syncLegendSpace);
  legends.forEach(el=>legendVisibility.observe(el,{attributes:true,attributeFilter:['hidden'],childList:true,subtree:true}));
  window.addEventListener('resize',syncLegendSpace,{passive:true});
  syncLegendSpace();
  const node=(tag,cls,text)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!=null)el.textContent=text;
    return el;
  };
  const toolbar=node('div','hs-map-toolbar');
  toolbar.setAttribute('aria-label','Species map controls');
  // Mount the toolbar before moving its existing controls into it.
  species.parentNode.insertBefore(toolbar,species);
  const header=node('div','hs-toolbar-header');
  const speciesSelect=species.querySelector('select');
  const selectedSpecies=node('span','hs-selected-species');
  selectedSpecies.setAttribute('aria-hidden','true');
  species.prepend(selectedSpecies);
  const provinceStatus=node('div','hs-province-status');
  provinceStatus.setAttribute('role','status');
  const refreshSpeciesLabel=()=>{
    selectedSpecies.textContent=speciesSelect.selectedOptions[0]?.textContent||'';
  };
  refreshSpeciesLabel();
  speciesSelect.addEventListener('change',()=>{
    refreshSpeciesLabel();
    provinceStatus.textContent='';
  });
  const modes=node('div','hs-toolbar-modes');
  // BC-only distribution. Keep a noninteractive geographic label.
  province.hidden=true;
  province.style.display='none';
  const provinceLabel=node('span','hs-province-label','BC');
  provinceLabel.setAttribute('aria-label','British Columbia');
  const backToMaps=node('a','hs-map-back','← Back');
  backToMaps.href='/interactive-map/';
  backToMaps.setAttribute('aria-label','Back to HuntSmart app');
  header.append(backToMaps,species,provinceLabel);

  const settingsWrap=node('div','hs-settings-wrap');
  const settingsToggle=node('button','hs-settings-toggle');
  settingsToggle.type='button';
  settingsToggle.setAttribute('aria-label','Map settings');
  settingsToggle.setAttribute('aria-expanded','false');
  settingsToggle.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M4 17h16M8 3v8M16 13v8"/></svg>';
  const settings=node('div','hs-settings-panel');
  settings.hidden=true;
  settings.appendChild(opacity);
  // The pinned production viewer intentionally supports only Modern/Historical.
  // Do not expose legacy seasonal buttons via the settings menu.
  for(const id of ['era-winter','era-summer']){
    const button=document.getElementById(id);
    if(button)button.hidden=true;
  }
  if(note){settings.appendChild(note);}
  settingsWrap.append(settingsToggle,settings);

  // Preserve the existing mode buttons and their event listeners.
  era.appendChild(success);
  const trophy=document.getElementById('hs-trophy-toggle');if(trophy)era.appendChild(trophy);
  modes.append(era,settingsWrap);
  toolbar.append(header,modes,provinceStatus);
  const trophyTools=document.getElementById('hs-trophy-tools');if(trophyTools)toolbar.append(trophyTools);
  const sheepFilterRow=document.getElementById('hs-sheep-filter-row');
  if(sheepFilterRow)toolbar.append(sheepFilterRow);
  // Keep metric and reporting years together under the map modes; the years
  // popover opens only on demand, instead of covering the map by default.
  const metricSwitch=document.querySelector('#hs-harvest-panel .hs-metric-switch');
  const metricHead=document.querySelector('#hs-harvest-panel .hs-metric-head');
  const yearTrigger=document.getElementById('hs-year-trigger');
  const yearPanel=document.getElementById('hs-harvest-panel');
  if(metricSwitch&&yearTrigger&&yearPanel){
    const successTools=node('div','hs-success-tools');
    successTools.setAttribute('role','group');
    successTools.setAttribute('aria-label','Hunter success map settings');
    const yearStatus=document.getElementById('hs-year-status');
    const yearPresets=yearPanel.querySelector('.hs-year-presets');
    successTools.append(metricSwitch,yearPresets,yearStatus);
    yearTrigger.hidden=true;
    metricHead?.remove();
    toolbar.append(successTools,yearPanel);
    yearTrigger.setAttribute('aria-expanded','false');
    const closeYears=()=>{
      yearPanel.classList.remove('is-open');
      yearTrigger.setAttribute('aria-expanded','false');
    };
    yearTrigger.addEventListener('click',()=>{
      yearTrigger.setAttribute('aria-expanded',String(yearPanel.classList.contains('is-open')));
    });
    document.addEventListener('pointerdown',event=>{
      if(!yearPanel.contains(event.target)&&!successTools.contains(event.target))closeYears();
    });
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape')closeYears();
    });
    for(const id of ['era-modern','era-historical','hs-harvest-toggle','province-bc','province-alberta']){
      document.getElementById(id)?.addEventListener('click',()=>{
        if(id!=='hs-harvest-toggle')closeYears();
      });
    }
    document.getElementById('hs-year-close')?.addEventListener('click',closeYears);
  }
  // Terrain stays an independent floating control, outside the compact toolbar.
  settingsToggle.addEventListener('click',()=>{
    const expanded=settings.hidden;
    settings.hidden=!expanded;
    settingsToggle.setAttribute('aria-expanded',String(expanded));
    // The province control is a direct toggle; no province menu exists to close.
  });
  document.addEventListener('pointerdown',event=>{
    if(!settingsWrap.contains(event.target)){
      settings.hidden=true;settingsToggle.setAttribute('aria-expanded','false');
    }
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      settings.hidden=true;
      settingsToggle.setAttribute('aria-expanded','false');
      document.getElementById('hs-harvest-panel')?.classList.remove('is-open');
    }
  });
  // When species/map mode changes, keep only one information surface open.
  for(const id of ['era-modern','era-historical','era-winter','era-summer']){
    document.getElementById(id)?.addEventListener('click',()=>{
      document.getElementById('hs-harvest-panel')?.classList.remove('is-open');
      settings.hidden=true;settingsToggle.setAttribute('aria-expanded','false');
    });
  }
})();