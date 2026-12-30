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
  } else if (url.pathname.startsWith('/canciones/')) {
    e.respondWith(song(e, url.pathname))
  }
})

// Safari pide el audio por partes (Range): se guarda entero y se responde el pedazo.
async function song(e, key) {
  const cache = await caches.open(CACHE)
  let res = await cache.match(key)
  if (!res) {
    res = await fetch(key)
    if (res.status !== 200) return res
    await cache.put(key, res.clone())
  }
  const range = /^bytes=(\d+)-(\d*)$/.exec(e.request.headers.get('range') || '')
  if (!range) return res
  const body = await res.arrayBuffer(), from = +range[1], to = Math.min(range[2] ? +range[2] : Infinity, body.byteLength - 1)
  if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${body.byteLength}` } })
  return new Response(body.slice(from, to + 1), { status: 206, headers: { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Content-Length': to - from + 1, 'Content-Range': `bytes ${from}-${to}/${body.byteLength}` } })
}

self.addEventListener('push', (e) => {
  let m = {}
  try { m = e.data.json() } catch { /* iOS exige mostrar algo igual */ }
  e.waitUntil(self.registration.showNotification(m.title || 'Bebé al día', { body: m.body || '', tag: m.tag, renotify: !!m.tag, icon: '/icon-192.png', data: { path: m.path || '' } }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const { path } = e.notification.data
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((all) => {
    const open = all.find((c) => 'focus' in c)
    if (!open) return self.clients.openWindow('/#/' + path)
    open.postMessage({ path })
    return open.focus()
  }))
})
