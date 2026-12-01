"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs");
const code=fs.readFileSync("stripe.js","utf8").replace(/^import .*;\n/gm,"").replace(/export /g,"");
const cfg=fs.readFileSync("billing-config.js","utf8").replace("export const","const");
async function run(search){
 let calls=0,customer=null,callback,configured=null,wrong=false;
 const user={uid:"test-user",email:"test@example.invalid"};
 const auth={currentUser:user};
 const testEnt={entitlements:{active:{premium_maps_analytics:{isActive:true,isSandbox:true,productIdentifier:"price_1UhgjCEQBhRLhvU4izYdjGKp"}}}};
 const pkg={identifier:"$rc_monthly",webBillingProduct:{identifier:"price_1UhgjCEQBhRLhvU4izYdjGKp",price:{currency:"CAD",amountMicros:3490000}}};
 const rc={isSandbox:()=>true,getAppUserId:()=>configured,close(){},getCustomerInfo:async()=>customer||{entitlements:{active:{}}},getOfferings:async()=>({all:{default:{monthly:wrong?{...pkg,webBillingProduct:{...pkg.webBillingProduct,identifier:"wrong"}}:pkg}}}),purchase:async()=>{calls++;customer=testEnt;return {customerInfo:testEnt}}};
 const window={location:{search},Purchases:{Purchases:{configure:({apiKey,appUserId})=>{assert.match(apiKey,/^strp_sb_/);configured=appUserId;return rc}}},addEventListener(){},dispatchEvent(){}};
 const document={getElementById(){return null},querySelector(){return null},createElement(){return {remove(){}}},body:{appendChild(){}}};
 const factory=new Function("window","document","auth","onAuthStateChanged","initializeApp","getApps","getAuth","CustomEvent","setTimeout","setInterval","clearInterval","URLSearchParams","console",cfg+"\n"+code.replace("const auth = getAuth(app);","")+"\nreturn {redirectToCheckout,refreshEntitlements,hasAccess};");
 const api=factory(window,document,auth,(_,fn)=>{callback=fn},()=>({}),()=>[{}],()=>auth,class{},()=>0,()=>0,()=>{},URLSearchParams,{warn(){}});
 callback(user);
 await api.refreshEntitlements();
 assert.equal(api.hasAccess(),true);
 if(!search){assert.equal((await api.redirectToCheckout("monthly")).preview,true);assert.equal(calls,0);assert.equal(configured,null);return}
 wrong=true;assert.equal((await api.redirectToCheckout("monthly")).success,false);assert.equal(calls,0);
 wrong=false;assert.equal((await api.redirectToCheckout("monthly")).success,true);assert.equal(configured,"hs-sandbox-test-user");assert.equal(calls,1);assert.equal(window.HS.billing.getState().sandboxEntitled,true);
 assert.equal((await api.redirectToCheckout("monthly")).existing,true);assert.equal(calls,1);
 auth.currentUser=null;callback(null);assert.equal(window.HS.billing.getState().sandboxEntitled,false);assert.equal((await api.redirectToCheckout("monthly")).success,false);assert.equal(calls,1);
}
(async()=>{await run("");await run("?premium-test=1&billing-test=1");console.log("Sandbox checkout guards passed")})().catch(e=>{console.error(e);process.exitCode=1});
