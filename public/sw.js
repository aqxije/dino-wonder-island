const CACHE = 'dino-chapter-dev'
const resources = []

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(resources)).then(()=>self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  const path = request.mode==='navigate' && url.pathname==='/' ? '/index.html' : url.pathname
  if(!resources.includes(path))return
  event.respondWith(caches.open(CACHE).then(async cache => {
    if(request.mode==='navigate'){
      try{return await fetch(request,{cache:'no-store'})}catch{}
    }
    return await cache.match(path) || fetch(request)
  }))
})
