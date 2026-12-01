// stripe.js — HuntSmart Canada preview billing bridge
// Opt-in Stripe sandbox checkout. Real checkout remains disabled here.

import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { BILLING_CONFIG } from "./billing-config.js";

const firebaseConfig = {
  apiKey: "AIzaSyDgiLQD2MVdX-OoeviFpQSRPT6isZNJVVQ",
  authDomain: "huntsmart-canada.firebaseapp.com",
  projectId: "huntsmart-canada",
  storageBucket: "huntsmart-canada.firebasestorage.app",
  messagingSenderId: "342472703908",
  appId: "1:342472703908:web:f9ca542982549d4e1d8b31",
  measurementId: "G-VK3HNNDEW2"
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const ENTITLEMENT_ID = BILLING_CONFIG.entitlementId;
const RC_PUBLIC_API_KEY = BILLING_CONFIG.revenueCatPublicApiKey;
const PREVIEW_GRANTS_ACCESS = BILLING_CONFIG.previewGrantsAccess;

let purchases = null;
let configuredUid = null;
let hasPremiumEntitlement = false;
let selectedPlan = "yearly";
let sdkPromise = null;
let lastCustomerInfo = null;
let authGeneration = 0;
let checkoutBusy = false;
let queue = Promise.resolve();
const params = new URLSearchParams(window.location.search);
const sandboxTest = params.get("premium-test") === "1" && params.get("billing-test") === "1";
function enqueue(task) { const next = queue.then(task); queue = next.catch(() => {}); return next; }
function sandboxUid(user) { return `hs-sandbox-${user.uid}`; }
function stillCurrent(user, generation) { return auth.currentUser?.uid === user.uid && generation === authGeneration; }

function revenueCatConfigured() {
  return sandboxTest && BILLING_CONFIG.mode === "preview" && /^strp_sb_[A-Za-z0-9]+$/.test(RC_PUBLIC_API_KEY || "");
}

function formatCad(value) {
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    minimumFractionDigits: 2
  }).format(value);
}

async function loadRevenueCatSdk() {
  if (window.Purchases?.Purchases) return window.Purchases.Purchases;
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = BILLING_CONFIG.revenueCatSdkUrl;
    script.async = true;
    script.dataset.hsRevenuecat = "1";
    script.onload = () => {
      if (window.Purchases?.Purchases) resolve(window.Purchases.Purchases);
      else reject(new Error("RevenueCat SDK loaded without the Purchases API."));
    };
    script.onerror = () => reject(new Error("RevenueCat SDK failed to load."));
    document.head.appendChild(script);
  });

  sdkPromise.catch(() => { sdkPromise = null; });
  return sdkPromise;
}

async function ensureRevenueCat(user, generation) {
  if (!user || !revenueCatConfigured() || !stillCurrent(user,generation)) throw new Error("Sandbox sign-in required");
  const Purchases = await loadRevenueCatSdk();
  if (!stillCurrent(user,generation)) throw new Error("Account changed");
  const uid = sandboxUid(user);
  if (purchases && configuredUid !== uid) {
    purchases.close();
    purchases = null;
    configuredUid = null;
  }
  if (!purchases) {
    purchases = Purchases.configure({apiKey: RC_PUBLIC_API_KEY, appUserId: uid});
    configuredUid = uid;
  }
  if (purchases.isSandbox() !== true || purchases.getAppUserId() !== uid) throw new Error("Refusing non-sandbox checkout");
  return purchases;
}

function entitlementActive(customerInfo) {
  const entitlement = customerInfo?.entitlements?.active?.[ENTITLEMENT_ID];
  return entitlement?.isActive === true && entitlement.isSandbox === true &&
    Object.values(BILLING_CONFIG.sandboxPrices).includes(entitlement.productIdentifier);
}

export async function refreshEntitlements() {
  const user = auth.currentUser;
  const generation = authGeneration;
  if (!user || !revenueCatConfigured()) return hasAccess();
  return enqueue(async () => {
    if (!stillCurrent(user,generation)) return hasAccess();
    try {
      const rc = await ensureRevenueCat(user,generation);
      const customerInfo = await rc.getCustomerInfo();
      if (stillCurrent(user,generation)) {
        lastCustomerInfo = customerInfo;
        hasPremiumEntitlement = entitlementActive(customerInfo);
      }
    } catch (err) {
      if (stillCurrent(user,generation)) {
        lastCustomerInfo = null;
        hasPremiumEntitlement = false;
        console.warn("[billing-sandbox] Entitlement lookup failed", err);
      }
    }
    if (stillCurrent(user,generation)) publishState();
    return hasAccess();
  });
}

// Existing feature gates can keep using this synchronous helper.
export function hasAccess() {
  if (BILLING_CONFIG.mode === "preview" && PREVIEW_GRANTS_ACCESS) return true;
  return hasPremiumEntitlement;
}

function currentState() {
  return {
    mode: BILLING_CONFIG.mode,
    revenueCatConfigured: revenueCatConfigured(),
    entitlementId: ENTITLEMENT_ID,
    firebaseUid: auth.currentUser?.uid || null,
    revenueCatUid: configuredUid,
    entitlementActive: hasPremiumEntitlement,
    accessGranted: hasAccess(),
    checkoutEnabled: revenueCatConfigured() && Boolean(auth.currentUser),
    sandboxTest,
    sandboxEntitled: revenueCatConfigured() && Boolean(auth.currentUser) && configuredUid === sandboxUid(auth.currentUser) && hasPremiumEntitlement,
    checkoutBusy,
    customerInfo: lastCustomerInfo
  };
}

function publishState() {
  window.HS = window.HS || {};
  window.HS.billing = window.HS.billing || {};
  window.HS.billing.state = currentState();
  window.dispatchEvent(new CustomEvent("huntsmart:billing-state", { detail: window.HS.billing.state }));
}

onAuthStateChanged(auth, (user) => {
  authGeneration++;
  hasPremiumEntitlement = false;
  lastCustomerInfo = null;
  publishState();
  hideTrialBar();
  if (user && revenueCatConfigured()) void refreshEntitlements();
  else void enqueue(async () => {
    if (purchases) purchases.close();
    purchases = null;
    configuredUid = null;
    publishState();
  });
});

function hideTrialBar() {
  const bar = document.getElementById("hsTrialBar");
  if (bar) bar.style.display = "none";
}

export function showPaywall() {
  if (document.getElementById("hs-paywall")) return;

  const monthly = formatCad(BILLING_CONFIG.monthlyPriceCad);
  const annual = formatCad(BILLING_CONFIG.annualPriceCad);
  const annualMonthly = formatCad(BILLING_CONFIG.annualPriceCad / 12);
  selectedPlan = "yearly";
  const rcStatus = revenueCatConfigured() ? "STRIPE SANDBOX · TEST ONLY" : "Preview Mode · No payments";

  const overlay = document.createElement("div");
  overlay.id = "hs-paywall";
  overlay.innerHTML = `
    <div class="hs-paywall-backdrop" onclick="window._hsClosePaywall()"></div>
    <div class="hs-paywall-modal">
      <button class="hs-paywall-close" onclick="window._hsClosePaywall()">✕</button>
      <div class="hs-trial-badge">${rcStatus}</div>

      <div class="hs-paywall-logo">
        <img src="Images/logo.png" alt="HuntSmart Canada" class="hs-paywall-logo-img" />
        <div class="hs-pro-badge">PRO</div>
      </div>

      <h2 class="hs-paywall-title">Unlock HuntSmart Premium</h2>
      <p class="hs-paywall-sub">Advanced LEH research, premium mapping, terrain tools, travel-time analysis, and future premium e-scouting features.</p>

      <div class="hs-plan-toggle">
        <button id="hsPlanMonthly" class="hs-plan-btn" onclick="window._hsSelectPlan('monthly')">Monthly</button>
        <button id="hsPlanYearly" class="hs-plan-btn active" onclick="window._hsSelectPlan('yearly')">Annual <span class="hs-save-badge">Best Value</span></button>
      </div>

      <div class="hs-price-display">
        <div id="hsPriceMonthly" style="display:none">
          <span class="hs-price-amount">${monthly}</span>
          <span class="hs-price-period">CAD / month</span>
        </div>
        <div id="hsPriceYearly">
          <span class="hs-price-amount">${annual}</span>
          <span class="hs-price-period">CAD / year</span>
          <div class="hs-price-equiv">about ${annualMonthly}/mo</div>
        </div>
      </div>

      <button class="hs-cta-btn" onclick="window._hsContinueFree()">Continue Free in Preview</button>
      <p class="hs-no-card">${revenueCatConfigured() ? "Test cards only. No real charge. Test membership is separate from your live account." : "Preview-safe: checkout is disabled."}</p>
      <button id="hsSandboxCheckout" class="hs-cta-btn hs-cta-btn-outline" onclick="window._hsPreviewCheckout()">${revenueCatConfigured() ? "Start sandbox checkout" : "Preview Subscription Flow"}</button>

      <ul class="hs-features">
        <li>✓ Advanced BC & Alberta draw analytics</li>
        <li>✓ Premium Mapbox layers and interaction</li>
        <li>✓ Terrain and e-scouting tools</li>
        <li>✓ Travel-time analysis</li>
        <li>✓ Cross-platform premium entitlement</li>
      </ul>
    </div>
  `;

  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add("hs-visible"));
}

window._hsClosePaywall = () => document.getElementById("hs-paywall")?.remove();

window._hsSelectPlan = (plan) => {
  selectedPlan = plan === "monthly" ? "monthly" : "yearly";
  document.getElementById("hsPlanMonthly")?.classList.toggle("active", selectedPlan === "monthly");
  document.getElementById("hsPlanYearly")?.classList.toggle("active", selectedPlan === "yearly");
  const monthly = document.getElementById("hsPriceMonthly");
  const yearly = document.getElementById("hsPriceYearly");
  if (monthly) monthly.style.display = selectedPlan === "monthly" ? "block" : "none";
  if (yearly) yearly.style.display = selectedPlan === "yearly" ? "block" : "none";
};

window._hsContinueFree = () => {
  window._hsClosePaywall();
  showBanner("HuntSmart Premium remains unlocked on the preview site.");
  if (typeof window.showPage === "function") window.showPage("map");
};

window._hsPreviewCheckout = () => redirectToCheckout(selectedPlan);
window._hsGoToCheckout = window._hsPreviewCheckout;

export async function redirectToCheckout(plan = "yearly") {
  const chosen = plan === "monthly" ? "monthly" : "yearly";
  if (!revenueCatConfigured()) {
    showBanner("Checkout is disabled outside the explicit sandbox test.");
    return {preview:true,plan:chosen};
  }
  const user = auth.currentUser, generation = authGeneration;
  if (!user) { showBanner("Sign in to HuntSmart before starting the sandbox checkout.", "error"); return {sandbox:true,success:false}; }
  if (checkoutBusy) return {sandbox:true,success:false,busy:true};
  checkoutBusy = true;
  const button = document.getElementById("hsSandboxCheckout");
  if (button) {button.disabled = true; button.textContent = "Opening test checkout…";}
  try {
    return await enqueue(async () => {
      const rc = await ensureRevenueCat(user,generation);
      const info = await rc.getCustomerInfo();
      if (!stillCurrent(user,generation)) throw new Error("Account changed");
      if (entitlementActive(info)) {
        lastCustomerInfo = info;
        hasPremiumEntitlement = true;
        publishState();
        window._hsClosePaywall();
        showBanner("Your sandbox membership is already active.");
        return {sandbox:true,success:true,existing:true};
      }
      const offers = await rc.getOfferings({currency:"CAD",offeringIdentifier:"default"});
      const offer = offers.all?.default;
      const pkg = chosen === "monthly" ? offer?.monthly : offer?.annual;
      const product = pkg?.webBillingProduct;
      const expected = BILLING_CONFIG.sandboxPrices[chosen];
      const micros = chosen === "monthly" ? 3490000 : 24990000;
      if (!pkg || product?.identifier !== expected || product.price?.currency?.toUpperCase() !== "CAD" || product.price?.amountMicros !== micros ||
        pkg.identifier !== (chosen === "monthly" ? "$rc_monthly" : "$rc_annual")) throw new Error("Sandbox package does not match expected CAD price");
      if (!stillCurrent(user,generation) || rc.isSandbox() !== true || rc.getAppUserId() !== sandboxUid(user)) throw new Error("Sandbox identity changed");
      window._hsClosePaywall();
      const result = await rc.purchase({rcPackage:pkg, ...(user.email ? {customerEmail:user.email}: {})});
      if (!stillCurrent(user,generation)) throw new Error("Account changed during checkout");
      lastCustomerInfo = result.customerInfo;
      hasPremiumEntitlement = entitlementActive(result.customerInfo);
      publishState();
      showBanner(hasPremiumEntitlement ? "Sandbox premium is active. No real money charged." : "Test checkout returned; premium entitlement is not confirmed yet.", hasPremiumEntitlement ? "success":"error");
      return {sandbox:true,success:hasPremiumEntitlement};
    });
  } catch (error) {
    console.warn("[billing-sandbox] Checkout did not complete",error);
    showBanner("Sandbox checkout did not complete. Verify the sandbox offering or reopen to retry.", "error");
    return {sandbox:true,success:false};
  } finally {
    checkoutBusy = false;
    if (button?.isConnected) {button.disabled=false;button.textContent="Start sandbox checkout";}
    publishState();
  }
}

function showBanner(msg, type = "success") {
  document.querySelector(".hs-banner")?.remove();
  const el = document.createElement("div");
  el.className = `hs-banner hs-banner-${type}`;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 5000);
}

window.showPaywall = showPaywall;
window.hasAccess = hasAccess;
window.startFreeTrial = showPaywall;
window.HS = window.HS || {};
window.HS.billing = {
  refreshEntitlements,
  getState: currentState,
  state: currentState(),
  openSandboxCheckout: () => { if (revenueCatConfigured()) showPaywall(); }
};

function patchShowPageForPaywall() {
  if (typeof window.showPage !== "function" || window.showPage._hsPaywallPatched) return;
  const originalShowPage = window.showPage;
  function patchedShowPage(page, ...args) {
    if (page === "paywall") {
      showPaywall();
      return;
    }
    return originalShowPage.call(this, page, ...args);
  }
  patchedShowPage._hsPaywallPatched = true;
  window.showPage = patchedShowPage;
}

patchShowPageForPaywall();
window.addEventListener("DOMContentLoaded", patchShowPageForPaywall);
const patchTimer = setInterval(patchShowPageForPaywall, 250);
setTimeout(() => clearInterval(patchTimer), 8000);

publishState();
