const CACHE='trip-pwa-20270101-v17';
const scope=new URL(self.registration.scope);
const splash=["launch/640x1136.png","launch/750x1334.png","launch/1242x2208.png","launch/1125x2436.png","launch/828x1792.png","launch/1242x2688.png","launch/1080x2340.png","launch/1170x2532.png","launch/1179x2556.png","launch/1206x2622.png","launch/1284x2778.png","launch/1290x2796.png","launch/1320x2868.png","launch/1260x2736.png","launch/1536x2048.png","launch/2048x1536.png","launch/1620x2160.png","launch/2160x1620.png","launch/1640x2360.png","launch/2360x1640.png","launch/1668x2388.png","launch/2388x1668.png","launch/2048x2732.png","launch/2732x2048.png"];
const files=['index.html','private.html','manifest.webmanifest','pwa-start.js','icons/app-180.png','icons/app-192.png','icons/app-512.png','icons/app-maskable-512.png',...Array.from({length:5},(_,i)=>'route-assets/public-route-'+(i+1)+(i===4?'-v2':'')+'.webp')];
const target=path=>new URL(path,scope).href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 await c.addAll(files.map(path=>new Request(target(path),{cache:'reload'})));
 await Promise.allSettled(splash.map(path=>c.add(new Request(target(path),{cache:'reload'}))));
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
 if(!files.includes(path)&&!splash.includes(path))return;
 e.respondWith((async()=>{
  const c=await caches.open(CACHE),key=target(path);
  const saved=await c.match(key,{ignoreVary:true});
  // Prefer fresh documents when connected; fall back to the saved shell offline.
  // Versioned URL queries must not be swallowed by a cache-first navigation.
  if(e.request.mode==='navigate'&&(path==='index.html'||path==='private.html')){
   const controller=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),3500);
   try{
    const fresh=await fetch(e.request,{cache:'no-store',signal:controller.signal});
    if(fresh.ok){
     await c.put(key,fresh.clone());
     return fresh;
    }
    if(!saved)return fresh;
   }catch(error){if(!saved)throw error;}
   finally{clearTimeout(timeout);}
   return saved;
  }
  if(saved)return saved;
  const fresh=await fetch(key,{cache:'reload'});
  if(fresh.ok)await c.put(key,fresh.clone());
  return fresh;
 })());
});
