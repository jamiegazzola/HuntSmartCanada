// HuntSmart Canada — public billing configuration
// This file is safe to ship to browsers. Never put Stripe secret keys,
// RevenueCat secret API keys, or webhook secrets here.

export const BILLING_CONFIG = Object.freeze({
  // preview = no real checkout; sandbox = RevenueCat/Stripe test checkout; live = real payments
  mode: "preview",

  // Public SDK key; only explicitly opted-in sandbox sessions may use it.
  revenueCatPublicApiKey: "strp_sb_IPmYSitRFXAALAFMeCfeXlfA",
  sandboxPrices: Object.freeze({ monthly: "price_1UhgjCEQBhRLhvU4izYdjGKp", yearly: "price_1TJIifEQBhRLhvU402TcmsP7" }),

  entitlementId: "premium_maps_analytics",
  previewGrantsAccess: true,

  // Fallback display prices while the RevenueCat Offering is not connected.
  monthlyPriceCad: 3.49,
  annualPriceCad: 24.99,

  // Pinned browser SDK build. Keep this version explicit so preview behavior is reproducible.
  revenueCatSdkUrl: "https://unpkg.com/@revenuecat/purchases-js@1.59.0"
});
