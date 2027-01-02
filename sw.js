const CACHE_NAME = 'framenest-shell-v1'

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  // Never intercept Range requests (video streaming) or API / external tunnel / Gist calls
  if (req.headers.has('range')) return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.includes('/api/')) return

  // Network-first for SPA navigation so updates & tunnel config always stay fresh
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy))
          }
          return res
        })
        .catch(() => caches.match(req))
    )
    return
  }

  // Stale-while-revalidate for same-origin static shell assets
  if (/\.(js|css|png|svg|ico|woff2?)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy))
          }
          return res
        })
        return cached || networkFetch
      })
    )
  }
})

self.addEventListener('push', (event) => {
  let data = { title: 'FrameNest', body: 'New activity', url: '/' }
  try {
    if (event.data) {
      const parsed = event.data.json()
      data = { ...data, ...parsed }
    }
  } catch {
    if (event.data) {
      data.body = event.data.text()
    }
  }

  const scope = self.registration.scope
  const iconUrl = new URL('pwa-192x192.png', scope).toString()

  event.waitUntil(
    self.registration.showNotification(data.title || 'FrameNest', {
      body: data.body || '',
      icon: iconUrl,
      badge: iconUrl,
      data: { url: data.url || '/' },
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const rawPath = (event.notification.data && event.notification.data.url) || '/'
  const cleanRel = rawPath.startsWith('/') ? rawPath.slice(1) : rawPath
  const targetUrl = new URL(cleanRel, self.registration.scope).toString()

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus()
          if ('navigate' in client) {
            return client.navigate(targetUrl)
          }
          return client
        }
      }
      return self.clients.openWindow(targetUrl)
    })
  )
})
