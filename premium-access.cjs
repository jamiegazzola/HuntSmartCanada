"use strict";
// Server-only access policy. Do not bundle into public browser assets.
function resourceKey(resource) {
  if (!resource || !["BC","AB"].includes(resource.province) || !["hunt","distribution","harvest","hunter-density"].includes(resource.kind) || typeof resource.id !== "string" || !/^[A-Za-z0-9_.-]{1,160}$/.test(resource.id)) throw new Error("Invalid canonical resource");
  return `${resource.province}:${resource.kind}:${resource.id}`;
}

function validEntitlement(data,environment,now) {
  if (!data || data.entitlementId !== "premium_maps_analytics" || data.active !== true || data.environment !== environment) return false;
  if (Object.hasOwn(data,"expiresAt") && data.expiresAt === null) return true;
  return [data.expiresAt,data.gracePeriodExpiresAt].some(value => typeof value === "string" && Number.isFinite(Date.parse(value)) && Date.parse(value)>now);
}

function createResearchAccess({db,resolveResource,environment,clock=Date.now}) {
  if (!db || typeof resolveResource !== "function" || !["SANDBOX","PRODUCTION"].includes(environment)) throw new Error("Invalid access service configuration");
  const ledgerCollection=environment==="SANDBOX"?"premiumResearchSandbox":"premiumResearch";
  const entitlementCollection=environment==="SANDBOX"?"billingEntitlementsSandbox":"billingEntitlements";
  const limit=25;
  return async function authorize({uid,request,action="check"}) {
    // uid must originate from verified Firebase Authentication, never request JSON.
    if (typeof uid!=="string" || !uid || uid.includes("/") || uid.length>128 || uid==="." || uid==="..") throw new Error("Authenticated user required");
    if (!["check","unlock"].includes(action)) throw new Error("Invalid action");
    // The server owns the resource resolver; never accept a browser-supplied canonical key.
    const resource=await resolveResource(request);
    if (!resource) return {allowed:false,reason:"unknown-resource"};
    const key=resourceKey(resource);
    const ledgerRef=db.collection(ledgerCollection).doc(uid);
    const entitlementRef=db.collection(entitlementCollection).doc(uid);
    return db.runTransaction(async tx=>{
      const ledger=await tx.get(ledgerRef);
      const entitlement=await tx.get(entitlementRef);
      const data=ledger.exists?ledger.data():{version:1,unlocked:[]};
      if (!data || data.version!==1 || !Array.isArray(data.unlocked) || data.unlocked.length>limit || new Set(data.unlocked).size!==data.unlocked.length || data.unlocked.some(k=>typeof k!=="string"||!/^(BC|AB):(hunt|distribution|harvest|hunter-density):[A-Za-z0-9_.-]{1,160}$/.test(k))) throw new Error("Invalid premium research ledger");
      const remaining=limit-data.unlocked.length;
      const result=(allowed,reason,credits=remaining,spent=0)=>({allowed,reason,remaining:credits,spent,limit,key});
      if (validEntitlement(entitlement.exists?entitlement.data():null,environment,clock())) return result(true,"subscriber");
      if (data.unlocked.includes(key)) return result(true,"previously-unlocked");
      if (remaining===0) return result(false,"limit-reached");
      if (action==="check") return result(false,"unlock-available");
      tx.set(ledgerRef,{version:1,unlocked:[...data.unlocked,key],updatedAt:new Date(clock())});
      return result(true,"unlocked",remaining-1,1);
    });
  };
}

module.exports={resourceKey,validEntitlement,createResearchAccess};
