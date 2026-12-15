// Omertà service worker. The app opens offline once visited; live game data (/api, Supabase) is never cached.
// Bump VERSION when the caching rules change. Built files under /_next/static have content hashes, so they can
// be kept for good; pages are fetched fresh first and only fall back to the cache when offline.
const VERSION = 'omerta-next-v12';
const SHELL = ['/', '/play', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;                       // Supabase, live updates and anything else go straight to the network
  if (url.pathname.startsWith('/api/')) return;                      // game data and accounts are never cached
  if (url.pathname.startsWith('/stage') || url.pathname === '/tv' || url.pathname.startsWith('/tv/')) return; // the TV screen is live-only: never cached, and never stored as the home page
  if (req.mode === 'navigate') {
    const key = url.pathname.startsWith('/play') ? '/play' : url.pathname.startsWith('/roles') ? '/roles' : '/'; // each page in its own slot: the role cards must never become the home page
    e.respondWith(fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(key, copy)); } return res; })
      .catch(() => caches.match(key).then(hit => hit || (key === '/roles' ? offlineCards() : caches.match('/')))));
    return;
  }
  if (url.pathname.startsWith('/_next/static/')) {                   // hashed build files: cache first
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return res; })));
    return;
  }
  // icons, the manifest and other public files: network first, cache as a fallback
  e.respondWith(fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return res; }).catch(() => caches.match(req)));
});

// A role-cards link opened offline for the first time on this device: say so, rather than showing the Game Master's app.
function offlineCards() {
  return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Omertà — role cards</title>'
    + '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#101b4a;color:#eef2ff;font:17px/1.5 system-ui,sans-serif;padding:24px;text-align:center">'
    + '<div><h1 style="font-size:26px;margin:0 0 8px">You’re offline</h1><p style="margin:0;color:#b2bdea">Open this link again once you’re connected to see the role cards.</p></div>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
