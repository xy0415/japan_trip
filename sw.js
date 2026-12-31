const CACHE='trip-pwa-20261231-v7';
const scope=new URL(self.registration.scope);
const files=['index.html','private.html','manifest.webmanifest','pwa-start.js','icons/app-180.png','icons/app-192.png','icons/app-512.png','icons/app-maskable-512.png',...Array.from({length:5},(_,i)=>'route-assets/public-route-'+(i+1)+(i===4?'-v2':'')+'.webp')];
const target=path=>new URL(path,scope).href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 await c.addAll(files.map(path=>new Request(target(path),{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 await self.clients.claim();
 for(const key of await caches.keys())if(key.startsWith('trip-pwa-')&&key!==CACHE)await caches.delete(key);
})()));
self.addEventListener('message',e=>{
 if(e.data!=='check-trip'||!e.ports[0])return;
 e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  const keys=new Set((await c.keys()).map(k=>k.url));
  const missing=files.filter(path=>!keys.has(target(path)));
  if(missing.length){
   try{await c.addAll(missing.map(path=>new Request(target(path),{cache:'reload'})));}
   catch{e.ports[0].postMessage(false);return;}
  }
  e.ports[0].postMessage(true);
 })());
});
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const path=u.pathname.slice(scope.pathname.length)||'index.html';
 if(!files.includes(path))return;
 e.respondWith((async()=>{
  const c=await caches.open(CACHE),key=target(path);
  const saved=await c.match(key,{ignoreVary:true});
  if(saved)return saved;
  const fresh=await fetch(key,{cache:'reload'});
  if(fresh.ok)await c.put(key,fresh.clone());
  return fresh;
 })());
});
