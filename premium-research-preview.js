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
 const enabled=new URLSearchParams(location.search).get("premium-test")==="1";
 let storage;try{storage=window.localStorage}catch(_){storage={getItem(){return null},setItem(){},removeItem(){}}}
 const ledger=createPreviewLedger(storage);
 function key(type,d){return JSON.stringify(type==="BC"?["BC",d.Code,d.MU,d.Zone,d.Species,d.Class,d.Season]:["AB",d.draw,d.wmu,d.species,d.season,d.priorityKey])}
 function subscribed(){return window.HS?.billing?.getState?.()?.sandboxEntitled===true}
 function locked(type,d){return enabled&&!subscribed()&&!ledger.state(key(type,d)).allowed}
 function rerender(){const page=document.getElementById("drawDetailPage");if(page&&typeof renderDrawDetailPage==="function"){page.querySelector(".hs-pd-bc")?.removeAttribute("data-hunt-key");renderDrawDetailPage()}}
 function action(){if(!enabled||typeof _drawDetailData==="undefined"||!_drawDetailData)return;if(subscribed())return;const {type,data}=_drawDetailData;const k=key(type,data);if(!ledger.state(k).remaining&&!ledger.state(k).allowed){if(typeof window.showPaywall==="function")window.showPaywall();return}ledger.unlock(k);rerender()}
 function panel(type,d){if(!enabled)return "";const s=ledger.state(key(type,d));if(subscribed())return '<section class="hs-preview-credit" style="padding:14px;border:1px solid var(--border,#48564a);border-radius:12px;margin:12px 0"><strong>Sandbox Premium active · Unlimited test access</strong> <a href="/">Exit test</a></section>';const label=s.allowed?"Research unlocked":s.remaining?"Unlock hunt research · 1 credit":"View membership options";return '<section class="hs-preview-credit" style="border:1px solid var(--border,#48564a);border-radius:12px;padding:14px;margin:12px 0;display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between"><div><strong>Premium test · '+s.remaining+'/25 credits remaining</strong><div style="font-size:13px;margin-top:5px;opacity:.8">Browser-only preview · no charges · '+(s.allowed?'Revisits are free.':'Unlock harvest history and any available detailed zone map together.')+'</div></div><div style="display:flex;gap:8px;flex-wrap:wrap">'+(s.allowed?'<span style="color:#4ade80">'+label+'</span>':'<button type="button" class="hs-pd-btn green" style="padding:10px 14px" onclick="HSResearchPreview.action()">'+label+'</button>')+'<button type="button" class="hs-pd-btn" style="padding:10px" onclick="HSResearchPreview.reset()">Reset test</button>'+(new URLSearchParams(location.search).get("billing-test")==="1"?'<button type="button" class="hs-pd-btn" style="padding:10px" onclick="window.showPaywall?.()">Test subscription</button>':'')+'<a href="/" style="align-self:center">Exit test</a></div></section>'}
 function reset(){if(!enabled)return;ledger.reset();rerender()}
 window.HSResearchPreview={enabled,locked,panel,action,reset};
 let wasSubscribed=false;
 window.addEventListener("huntsmart:billing-state",()=>{const next=subscribed();if(enabled&&next!==wasSubscribed){wasSubscribed=next;if(typeof _drawDetailData!=="undefined"&&_drawDetailData)rerender()}});
})();
if(typeof module!=="undefined")module.exports={createPreviewLedger};
