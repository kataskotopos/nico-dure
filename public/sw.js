// App shell sin conexión. Los datos (Supabase) nunca pasan por este caché.
const CACHE = 'shell-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  const save = (key, res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy))) }
    return res
  }
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => save('/', r)).catch(() => caches.match('/').then((r) => r || Response.error())))
  } else if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icon')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => save(e.request, r))))
  }
})
