/* Original, dependency-free, local-only progressive motion. */
(() => {
 'use strict';
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const scrollSel='#hsLehResearch,#hsGosResearch,#bcOpenSeasonsPage .os-panel.pv-panel,#fullMapResultsDrawer.hs-bc-view,.fullmap-species-dropdown,.hs-species-drop,.hs-history-table-scroll';
 const metricSel='.hs-context-stat>strong,.pv-total>strong,.hs-history-headline>strong,.hs-research-tile>strong';
 const tracked=new Set(), values=new Map(), active=new WeakSet();
 const edge=el=>{
  if(!el.isConnected)return;
  const overflow=el.scrollHeight-el.clientHeight;
  el.toggleAttribute('data-fade-top',el.scrollTop>3&&overflow>5);
  el.toggleAttribute('data-fade-bottom',overflow-el.scrollTop>3&&el.clientHeight>0);
 };
 const resize=new ResizeObserver(entries=>entries.forEach(e=>edge(e.target)));
 const scanScroll=()=>{
  for(const el of tracked)if(!el.isConnected){resize.unobserve(el);tracked.delete(el)}
  document.querySelectorAll(scrollSel).forEach(el=>{
   if(!tracked.has(el)){tracked.add(el);el.classList.add('hs-motion-scroll');el.addEventListener('scroll',()=>edge(el),{passive:true});resize.observe(el)}
   edge(el);
  });
 };
 function roll(el,old,next){
  if(reduced.matches||!el.getClientRects().length||el.children.length||active.has(el))return;
  if(!/^[\d,.]+(?:\s?[%a-zA-Z]+)?$/.test(next)||!/^[\d,.]+(?:\s?[%a-zA-Z]+)?$/.test(old))return;
  const a=old.match(/\d/g)||[], b=next.match(/\d/g)||[];
  if(!a.length||!b.length)return;
  let n=0;const fragment=document.createDocumentFragment(), direction=parseFloat(next.replace(/,/g,''))>=parseFloat(old.replace(/,/g,''))?'100%':'-100%';
  for(const char of next){
   if(!/\d/.test(char)){fragment.append(char);continue}
   const prev=a[a.length-b.length+n++];
   if(prev===char){fragment.append(char);continue}
   const digit=document.createElement('span'), face=document.createElement('span');
   digit.className='hs-motion-digit';digit.dataset.old=prev||'';digit.style.setProperty('--hs-digit-from',direction);
   face.textContent=char;digit.append(face);fragment.append(digit);
  }
  active.add(el);el.replaceChildren(fragment);
  setTimeout(()=>{if(el.isConnected&&el.textContent===next&&el.querySelector('.hs-motion-digit'))el.textContent=next;active.delete(el)},300);
 }
 function scanMetrics(){
  const seen=new Map();
  document.querySelectorAll(metricSel).forEach(el=>{
   if(!el.getClientRects().length)return;
   const host=el.closest('#hsLehHistory,#hsGosHistory,#hsLehResearch,#gosPrototype')?.id||'research';
   const label=el.parentElement.matches('.hs-history-headline')?'history headline':el.parentElement.querySelector('span')?.textContent||el.parentElement.className;
   const base=host+'|'+label;const nth=seen.get(base)||0;seen.set(base,nth+1);
   const key=base+'|'+nth,next=el.textContent.trim(),old=values.get(key);values.set(key,next);
   if(old&&old!==next)roll(el,old,next);
  });
 }
 let scheduled=false;
 function schedule(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;scanScroll();scanMetrics()})}
 const observer=new MutationObserver(records=>{
  if(records.some(r=>(r.target.nodeType===1?r.target:r.target.parentElement)&&!(r.target.nodeType===1?r.target:r.target.parentElement).closest('.hs-motion-digit,.hs-motion-tooltip,.maplibregl-map,.leaflet-container')))schedule();
 });
 // Watch research roots, not map tiles or the entire live map.
 const relevant='.hs-adaptive-history,.hs-research-viewer,.hs-context-history,.hs-research-tile,.hs-history-headline,#gosPrototype,#hsLehResearch,#hsGosResearch';
 const researchObserver=new MutationObserver(records=>{
  for(const r of records){
   const target=r.target.nodeType===1?r.target:r.target.parentElement;
   if(target?.closest('.hs-motion-digit,.maplibregl-map,.leaflet-container'))continue;
   if(target?.closest(relevant)||Array.from(r.addedNodes).some(n=>n.nodeType===1&&(n.matches(relevant)||n.querySelector(relevant)))){schedule();break}
  }
 });
 const observe=()=>{for(const id of ['hsLehResearch','hsGosResearch','hsLehHistory','hsGosHistory','gosPrototype','fullMapResultsDrawer','bcOpenSeasonsPage']){
  const el=document.getElementById(id);if(el)observer.observe(el,{subtree:true,childList:true,characterData:true});
 }researchObserver.observe(document.body,{subtree:true,childList:true,characterData:true});schedule()};
 let tooltip=null,range=null,tipTimer=0;
 function hide(){clearTimeout(tipTimer);tooltip?.remove();tooltip=null;range=null}
 function delayHide(){clearTimeout(tipTimer);tipTimer=setTimeout(hide,750)}
 function tip(el){
  if(!el?.isConnected)return;
  const rect=el.getBoundingClientRect(), min=Number(el.min||0),max=Number(el.max||100),value=Number(el.value);
  if(!rect.width||max<=min)return hide();
  if(!tooltip){tooltip=document.createElement('div');tooltip.className='hs-motion-tooltip';tooltip.setAttribute('aria-hidden','true');document.body.append(tooltip)}
  clearTimeout(tipTimer);range=el;const isOpacity=/opacity/i.test([el.id,el.getAttribute('aria-label'),el.getAttribute('oninput')].join(' '));
  tooltip.textContent=isOpacity?Math.round(max===1?value*100:value)+'%':el.value;
  const thumbX=rect.left+8+(rect.width-16)*(value-min)/(max-min);
  const t=tooltip.getBoundingClientRect(),left=Math.max(6,Math.min(innerWidth-t.width-6,thumbX-t.width/2));
  tooltip.style.left=left+'px';tooltip.style.top=(rect.top>t.height+13?rect.top-t.height-8:rect.bottom+8)+'px';
  delayHide();
 }
 const isRange=el=>el?.matches?.('input[type=range]')&&!!el.closest('#mapPage,#bcOpenSeasonsPage');
 document.addEventListener('pointerdown',e=>{if(isRange(e.target))tip(e.target)},true);
 document.addEventListener('input',e=>{if(isRange(e.target))tip(e.target)},true);
 document.addEventListener('keydown',e=>{if(isRange(e.target)&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.key))tip(e.target)},true);
 document.addEventListener('focusin',e=>{if(isRange(e.target)&&e.target.matches(':focus-visible'))tip(e.target)},true);
 document.addEventListener('focusout',e=>{if(e.target===range)delayHide()},true);
 document.addEventListener('pointerup',()=>{if(range&&!range.matches(':focus-visible'))delayHide()},true);
 document.addEventListener('pointercancel',hide,true);
 document.addEventListener('scroll',()=>{if(range?.isConnected){const r=range.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight)hide();else tip(range)}},true);
 window.addEventListener('resize',()=>{hide();schedule()});
 document.addEventListener('click',e=>{if(e.target.closest('button,summary,select'))schedule()},true);
 // Native details fallback: animation on real open only. No interception of summary clicks.
 if(!CSS.supports('selector(details::details-content)'))document.addEventListener('toggle',e=>{
  if(reduced.matches||!e.target.matches('details[open]')||!e.target.closest('#gosPrototype,#hsLehResearch,#hsLehHistory,#hsGosHistory'))return;
  Array.from(e.target.children).filter(c=>c.tagName!=='SUMMARY').forEach(c=>c.animate([{opacity:.3,transform:'translateY(-3px)'},{opacity:1,transform:'none'}],{duration:190,easing:'ease-out'}));
 },true);
 // Real async copy lifecycle; callback invoked only by the existing clipboard handler.
 window.hsLocalCopyState=(button,state)=>{
  if(!button?.isConnected)return;
  if(!button.dataset.hsCopyOriginal)button.dataset.hsCopyOriginal=button.textContent.trim();
  if(state==='pending'){clearTimeout(button._hsCopyReset);button.dataset.hsCopy='pending';button.setAttribute('aria-busy','true')}
  else{button.removeAttribute('aria-busy');button.dataset.hsCopy=state}
  button.classList.add('hs-motion-share');
  const label=document.createElement('span');label.className='hs-motion-share-label';
  label.textContent=state==='pending'?'Copying…':state==='success'?'✓ Link copied':button.dataset.hsCopyOriginal;
  button.replaceChildren(label);
  if(state==='success')button._hsCopyReset=setTimeout(()=>window.hsLocalCopyState(button,'idle'),1700);
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',observe,{once:true});else observe();
 window.addEventListener('load',observe,{once:true});
})();

