// App do ponto: abre mesmo sem internet. Só mexe nos próprios caches (prefixo "ponto-neon-").
const VERSAO = 'ponto-neon-v1';
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const CASCA = ['./', 'index.html', 'ponto.js', 'calc.js', 'pin.js', 'manifest.webmanifest', 'icone-180.png', 'icone-192.png', 'icone-512.png', '../firebase-config.js', '../logo-neon.png'];
const SDK = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore-lite.js'].map(x => FB + x);
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(VERSAO);
  await c.addAll(CASCA.map(u => new Request(u, { cache: 'reload' })));
  await Promise.allSettled(SDK.map(u => c.add(u)));
  self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('ponto-neon-') && k !== VERSAO) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.origin !== location.origin && !u.href.startsWith(FB)) return; // conversa com o banco passa direto
  e.respondWith((async () => {
    const c = await caches.open(VERSAO), g = await c.match(e.request, { ignoreSearch: true }); if (g) return g;
    try { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; }
    catch (x) { if (e.request.mode === 'navigate') { const i = await c.match('index.html'); if (i) return i; } throw x; }
  })());
});
