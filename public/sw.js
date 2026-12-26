const cacheName='streamit-shell-9'
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(['/offline.html','/favicon.svg','/manrope.woff2'])).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('streamit-shell-')&&key!==cacheName)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 const r=e.request,url=new URL(r.url)
 if(url.origin!==location.origin||r.method!=='GET')return
 if(r.mode==='navigate')e.respondWith(fetch(r).catch(()=>caches.match('/offline.html')))
 else if(['/favicon.svg','/manrope.woff2'].includes(url.pathname))e.respondWith(caches.match(r).then(v=>v||fetch(r)))
})
