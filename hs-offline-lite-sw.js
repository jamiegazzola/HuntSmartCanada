/* HuntSmart offline cache: app shell + versioned scripts/styles, safe for deploys.
 *
 * - Pages (navigations): network first; if the network is down or slower than 4 s
 *   (weak signal in the field) the last good copy is shown, then refreshed in the background.
 * - Scripts/styles carrying a ?v=<content hash>: cache first. The URL changes whenever the
 *   file changes, so a cached copy can never be stale. Old versions are pruned whenever a
 *   fresh index.html arrives, so the cache does not grow across deploys.
 * - Everything else of ours: network first with an offline fallback.
 * - Private species-map resources, vector tiles and large geometry are never cached here.
 */
const HS_PREFIX = 'huntsmart-offline-lite-';
const HS_CACHE = HS_PREFIX + 'v86';
const NAV_TIMEOUT_MS = 4000;
const HS_CORE = [
  './', './index.html', './site.webmanifest', './images/logo.png',
  './app-icons/hs-v2-16.png', './app-icons/hs-v2-32.png', './app-icons/hs-v2-48.png',
  './app-icons/huntsmart-v1-180.png', './app-icons/huntsmart-v1-192.png',
  './app-icons/huntsmart-v1-512.png', './app-icons/huntsmart-v1-maskable-512.png',
  './app-icons/hs-v2.ico', './favicon.ico'
];

function isPrivate(url) {
  return url.pathname === '/species-map' || url.pathname.startsWith('/species-map/') ||
    url.pathname.startsWith('/.netlify/functions/');
}
function isUncacheable(url) {
  return url.pathname.startsWith('/map-tiles/') || url.pathname.startsWith('/app-data/') ||
    /\.(?:pbf|pmtiles|geojson)$/i.test(url.pathname);
}
function isVersioned(url) {
  return url.searchParams.has('v') && /\.(?:js|css)$/i.test(url.pathname);
}

// Same-origin versioned assets referenced by an index.html, as absolute URLs.
function assetsIn(html, base) {
  const out = new Set();
  const re = /(?:src|href)="([^"]+\.(?:js|css)\?v=[^"]+)"/g;
  let m;
  while ((m = re.exec(html))) {
    try {
      const u = new URL(m[1].replace(/&amp;/g, '&'), base);
      if (u.origin === self.location.origin && !isPrivate(u)) out.add(u.href);
    } catch (_) {}
  }
  return [...out];
}

// Drop cached copies of versioned files whose version is no longer referenced.
async function prune(cache, currentAssets) {
  const current = new Map();
  for (const href of currentAssets) { const u = new URL(href); current.set(u.pathname, u.search); }
  for (const req of await cache.keys()) {
    const u = new URL(req.url);
    if (isVersioned(u) && current.has(u.pathname) && current.get(u.pathname) !== u.search) await cache.delete(req);
  }
}

async function precacheFrom(cache, html) {
  const assets = assetsIn(html, self.location.origin + '/');
  // force-cache: reuse what the page just downloaded instead of fetching it again.
  await Promise.allSettled(assets.map(async href => {
    if (await cache.match(href)) return;
    const res = await fetch(new Request(href, { cache: 'force-cache', credentials: 'same-origin' }));
    if (res && res.ok) await cache.put(href, res);
  }));
  await prune(cache, assets);
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(HS_CACHE);
    await Promise.allSettled(HS_CORE.map(url => cache.add(url)));
    try {
      const shell = await cache.match('./index.html');
      if (shell) await precacheFrom(cache, await shell.clone().text());
    } catch (_) {}
    self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(HS_PREFIX) && k !== HS_CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(HS_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  } catch (_) {
    return (await cache.match(request)) || (await cache.match(request, { ignoreSearch: true }));
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(HS_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) cache.put(request, response.clone());
  return response;
}

async function navigate(event) {
  const request = event.request;
  const cache = await caches.open(HS_CACHE);
  const network = fetch(request).then(async response => {
    if (response && response.ok && response.type === 'basic') {
      await cache.put(request, response.clone());
      // Keep the app-shell copy current and refresh versioned assets for the next visit.
      const html = await response.clone().text();
      if (!html.includes('id="mapPage"')) return response; // blog/admin pages are not the app shell
      await cache.put('./index.html', new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
      await precacheFrom(cache, html);
    }
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  const fallback = async () => (await cache.match(request)) || (await cache.match('./index.html'));
  const timeout = new Promise(resolve => setTimeout(resolve, NAV_TIMEOUT_MS, 'timeout'));
  try {
    const first = await Promise.race([network, timeout]);
    if (first !== 'timeout') return first;
    return (await fallback()) || (await network);
  } catch (_) {
    return (await fallback()) || Response.error();
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never persist or serve private species-map resources from Cache Storage.
  // Bypass interception entirely so each request goes through server auth.
  if (isPrivate(url)) return;

  // Do not turn provincial vector tiles or large geometry into an unbounded browser cache.
  if (isUncacheable(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(navigate(event));
    return;
  }

  if (isVersioned(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Unversioned app code/data stays network-first so a new deploy cannot be pinned stale.
  if (['script', 'style', 'document'].includes(request.destination) || /\.(?:json|webmanifest)$/i.test(url.pathname)) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (request.destination === 'image' || request.destination === 'font') {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(networkFirst(request));
});
