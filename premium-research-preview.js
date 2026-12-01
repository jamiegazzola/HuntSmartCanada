// Opt-in, browser-only preview. Never use for actual subscription authorization.
function createPreviewLedger(storage,limit=25){
 const storageKey="hs-premium-preview-v1";
 let volatile=[];
 function read(){try{const v=storage.getItem(storageKey);if(v===null)return volatile.slice();const x=JSON.parse(v);if(Array.isArray(x)&&x.every(k=>typeof k==="string"))return [...new Set(x)].slice(0,limit);return []}catch(_){return volatile.slice()}}
 function state(key){const keys=read();return {allowed:keys.includes(key),remaining:limit-keys.length}}
 function unlock(key){if(typeof key!=="string"||!key)return state(key);const keys=read();if(!keys.includes(key)&&keys.length<limit){keys.push(key);volatile=keys;try{storage.setItem(storageKey,JSON.stringify(keys))}catch(_){}}return state(key)}
 function reset(){volatile=[];try{storage.removeItem(storageKey)}catch(_){}}
 return {state,unlock,reset,limit};
}
(function(){
 if(typeof window==="undefined")return;
 const params=new URLSearchParams(location.search);
 const enabled=params.get("premium-test")==="1";
 const billingTest=enabled&&params.get("billing-test")==="1";
 let storage;try{storage=window.localStorage}catch(_){storage={getItem(){return null},setItem(){},removeItem(){}}}
 const ledger=createPreviewLedger(storage);
 const resources=new Map(),badges=new Map();
 function key(type,d){return JSON.stringify(type==="BC"?["BC",d.Code,d.MU,d.Zone,d.Species,d.Class,d.Season]:["AB",d.draw,d.wmu,d.species,d.season,d.priorityKey])}
 function subscribed(){return window.HS?.billing?.getState?.()?.sandboxEntitled===true}
 function locked(type,d){return enabled&&!subscribed()&&!ledger.state(key(type,d)).allowed}
 function badge(type,d,html){if(!enabled)return html;const k=encodeURIComponent(key(type,d));badges.set(k,html);return badgeMarkup(k)}
 function badgeMarkup(k){const html=badges.get(k)||'';return (subscribed()||ledger.state(decodeURIComponent(k)).allowed?html:'<span class="fill-badge">Locked</span>').replace('<span ','<span data-hs-preview-badge="'+k+'" ')}
 function updateStatus(){
   const status=document.getElementById("hsResearchTestStatus");
   if(status)status.textContent=subscribed()?"Sandbox Premium · Unlimited":"Premium test · "+ledger.state("").remaining+"/25 credits";
   document.querySelectorAll("[data-hs-preview-badge]").forEach(el=>{const html=badgeMarkup(el.dataset.hsPreviewBadge);if(html&&el.outerHTML!==html)el.outerHTML=html});
   document.querySelectorAll("[data-hs-preview-count]").forEach(el=>{el.textContent=ledger.state("").remaining+"/25 credits remaining"});
 }
 function disposeMaps(el){el.querySelectorAll(".hs-bc-zone-map").forEach(map=>{if(typeof _lehCardMaps!=="undefined"&&_lehCardMaps[map.id]){try{_lehCardMaps[map.id].remove()}catch(_){}delete _lehCardMaps[map.id]}})}
 function refreshInline(el){
   const id=el.id;
   if(id.startsWith("exp-")||id.startsWith("saved-exp-")){
     const saved=id.startsWith("saved-exp-");const suffix=id.slice(saved?10:4);
     const r=saved?(typeof savedDraws!=="undefined"?savedDraws.find(v=>v._key===suffix):null):(typeof filtered!=="undefined"?filtered[Number(suffix)]:null);
     if(!r)return;
     const record=saved&&typeof _bcFreshDrawForSaved==="function"?_bcFreshDrawForSaved(r):r;
     disposeMaps(el);el.classList.remove("hs-v4-detail-ready");
     el.innerHTML=buildBCExpandHTML(record,saved?"sv_"+suffix:suffix);
     if(el.classList.contains("open")){
       el.classList.remove("open");
       if(saved)toggleSavedCard(suffix);else toggleCard(Number(suffix));
     }
   }else if(id.startsWith("ab-expand-")||id.startsWith("saved-ab-exp-")){
     const saved=id.startsWith("saved-ab-exp-");const suffix=id.slice(saved?13:10);
     const record=saved?(typeof abSavedDraws!=="undefined"?abSavedDraws.find(v=>v._key===suffix):null):(typeof abLastFilteredCards!=="undefined"?abLastFilteredCards[Number(suffix)]:null);
     if(!record)return;
     delete el.dataset.filled;
     if(el.classList.contains("open")){if(saved)abFillSavedExpandContent(suffix,record);else abFillExpandContent(Number(suffix),record)}
     else el.innerHTML='<div class="ab-expand-placeholder">Show details to view research.</div>';
   }
 }
 function rerender(k){
   if(!enabled)return;
   const page=document.getElementById("drawDetailPage");
   if(page&&page.style.display!=="none"&&typeof _drawDetailData!=="undefined"&&_drawDetailData&&typeof renderDrawDetailPage==="function"&&(!k||key(_drawDetailData.type,_drawDetailData.data)===k)){
     page.querySelector(".hs-pd-bc")?.removeAttribute("data-hunt-key");renderDrawDetailPage();
   }
   document.querySelectorAll(".card-expand").forEach(el=>{
     const panel=el.querySelector("[data-hs-preview-resource]");
     if(panel&&(!k||decodeURIComponent(panel.dataset.hsPreviewResource)===k))refreshInline(el);
   });
   updateStatus();
 }
 function action(button){
   if(!enabled||subscribed())return;
   const resource=button?.closest("[data-hs-preview-resource]")?.dataset.hsPreviewResource;
   const k=resource?decodeURIComponent(resource):(typeof _drawDetailData!=="undefined"&&_drawDetailData?key(_drawDetailData.type,_drawDetailData.data):null);
   if(!k||!resources.has(k))return;
   if(!ledger.state(k).remaining&&!ledger.state(k).allowed){window.showPaywall?.();return}
   ledger.unlock(k);rerender(k);
 }
 function panel(type,d){
   if(!enabled)return "";const k=key(type,d);resources.set(k,true);const s=ledger.state(k);
   const active=subscribed(),label=s.allowed?"Research unlocked":s.remaining?"Unlock hunt research · 1 credit":"View membership options";
   return '<section class="hs-preview-credit" data-hs-preview-resource="'+encodeURIComponent(k)+'" style="border:1px solid var(--border,#48564a);border-radius:10px;padding:14px;margin:12px 0;display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between"><div><strong>'+(active?'Sandbox Premium active · Unlimited test access':'Premium test · <span data-hs-preview-count>'+s.remaining+'/25 credits remaining</span>')+'</strong><div style="font-size:13px;margin-top:5px;opacity:.85">'+(active?'Test subscription only.':s.allowed?'Revisits are free.':'Unlock harvest history and any available detailed zone map together.')+'</div></div><div style="display:flex;gap:8px;flex-wrap:wrap">'+(active||s.allowed?'<span style="color:#4ade80">Research unlocked</span>':'<button type="button" class="hs-pd-btn green" style="background:#294b35;color:white;border:1px solid #64876b;border-radius:8px;padding:10px 14px" onclick="event.stopPropagation();HSResearchPreview.action(this)">'+label+'</button>')+'<button type="button" class="hs-pd-btn" style="padding:10px" onclick="event.stopPropagation();HSResearchPreview.reset()">Reset test</button>'+(billingTest?'<button type="button" class="hs-pd-btn" style="padding:10px" onclick="event.stopPropagation();window.showPaywall?.()">Test subscription</button>':'')+'<a href="/" onclick="event.stopPropagation()" style="align-self:center">Exit test</a></div></section>'
 }
 function reset(){if(!enabled)return;ledger.reset();rerender()}
 window.HSResearchPreview={enabled,locked,panel,badge,action,reset};
 if(!enabled)return;
 const banner=document.createElement("div");banner.id="hsResearchTestBanner";banner.style.cssText="position:fixed;right:12px;bottom:16px;z-index:1100;max-width:calc(100vw - 24px);background:#192b20;border:1px solid #64876b;border-radius:10px;padding:9px 12px;color:#e4f1e5;display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px;box-shadow:0 4px 16px #0005";
 if(window.matchMedia?.("(max-width:768px)").matches)banner.style.bottom="calc(78px + env(safe-area-inset-bottom, 0px))";
 banner.innerHTML='<strong id="hsResearchTestStatus"></strong>'+(billingTest?'<button type="button" style="background:#294b35;color:white;border:1px solid #64876b;padding:6px 10px;border-radius:6px" onclick="window.showPaywall?.()">Test subscription</button>':'')+'<a href="/" style="color:#d6e8db">Exit</a>';
 document.body.appendChild(banner);updateStatus();
 let wasSubscribed=subscribed();
 window.addEventListener("huntsmart:billing-state",()=>{const next=subscribed();if(next!==wasSubscribed){wasSubscribed=next;rerender()}});
})();
if(typeof module!=="undefined")module.exports={createPreviewLedger};
