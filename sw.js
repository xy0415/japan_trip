const CACHE='trip-pwa-20261231-v6';
const STATIC=['./','./index.html','./private.html','./manifest.webmanifest','./pwa-start.js','./icons/app-180.png','./icons/app-192.png','./icons/app-512.png','./icons/app-maskable-512.png',...Array.from({length:5},(_,i)=>'./route-assets/public-route-'+(i+1)+(i===4?'-v2':'')+'.webp')];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(STATIC.map(p=>new Request(p,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('trip-pwa-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url),scope=new URL(self.registration.scope);
 if(e.request.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const rel=u.pathname.slice(scope.pathname.length);
 if(e.request.mode==='navigate'&&(rel===''||rel==='index.html'||rel==='private.html')){
  const fallback=new URL(rel==='private.html'?'private.html':'index.html',scope);
  e.respondWith(fetch(e.request).then(r=>{if(!r.ok)throw new Error('offline');return r;}).catch(()=>caches.open(CACHE).then(c=>c.match(fallback))));return;
 }
 if(STATIC.includes('./'+rel))e.respondWith(caches.open(CACHE).then(c=>c.match(new URL(rel,scope)).then(r=>r||fetch(e.request))));
});
