// node --test tests/site.cjs. Live mode is strictly read-only.
const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright'),{local,mock,pass,read}=require('./fixtures.cjs');
const live=process.env.TRIP_LIVE==='1',engine=process.env.TRIP_ENGINE==='webkit'?webkit:chromium;
const release=read('sw.js').toString().match(/trip-pwa-[\w-]+/)[0];
let browser,server,url;
const widths=[320,390,1440],localTest=live?test.skip:test;
before(async()=>{
 browser=await engine.launch(engine===chromium?{channel:process.env.CHROME_CHANNEL||'chrome'}:{});
 server=live?null:await local();
 url=live?'https://xy0415.github.io/japan_trip/':server.origin;
});
after(async()=>{await browser?.close();server?.close()});
async function open(t,width=390,db=null,sub=''){
 const ctx=await browser.newContext({viewport:{width,height:width===320?568:844},isMobile:width<500,hasTouch:width<500,deviceScaleFactor:width===390?3:width===320?2:1,reducedMotion:width===320?'reduce':'no-preference'});
 const errors=[];
 t.after(async()=>{await ctx.close();assert.deepEqual(errors,[])});
 ctx.on('page',page=>page.on('pageerror',e=>errors.push(e.name)));
 if(live)await ctx.route('**/public/v1/**',route=>route.request().method()==='GET'?route.continue():route.abort());
 else if(db)await db.connect(ctx);
 else await ctx.route('https://**/*',r=>r.abort());
 const p=await ctx.newPage();p.setDefaultTimeout(8000);
 await p.goto(url+sub,{waitUntil:'domcontentloaded',timeout:45000});
 return p;
}
async function ready(p){
 await p.waitForFunction(()=>document.querySelector('#offline-status')?.textContent.includes('已可離線'),null,{timeout:60000});
 assert(await p.evaluate(async key=>{
  const cache=await caches.open(key),keys=(await cache.keys()).map(k=>new URL(k.url).pathname);
  const needed=['index.html','private.html','manifest.webmanifest','pwa-start.js','icons/app-180.png','icons/app-192.png','icons/app-512.png','icons/app-maskable-512.png',...[1,2,3,4,5].map(i=>'route-assets/public-route-'+i+(i===5?'-v2':'')+'.webp')];
  const links=[...document.querySelectorAll('link[rel=apple-touch-startup-image]')];
  return navigator.serviceWorker.controller&&needed.every(f=>keys.includes('/japan_trip/'+f))&&links.length>=24&&links.every(l=>keys.includes(new URL(l.href).pathname));
 },release));
}
async function nav(p,name){
 await p.click('#nav [data-page="'+name+'"]');
 await p.waitForSelector('#nav [data-page="'+name+'"][aria-current=page]');
}
async function layout(p){
 const a=await p.evaluate(()=>{
  const visible=e=>e.getBoundingClientRect().width&&e.getBoundingClientRect().height;
  const buttons=[...document.querySelectorAll('#nav a,#screen button,.map-point')].filter(visible);
  return [document.documentElement.scrollWidth-innerWidth,buttons.filter(e=>e.scrollWidth>e.clientWidth+2&&e.clientWidth>0).map(e=>e.className).slice(0,4),buttons.filter(e=>e.offsetWidth<24||e.offsetHeight<24).map(e=>e.className).slice(0,4)];
 });
 assert.deepEqual(a,[0,[],[]]);
}
const stops=[
 '桃園機場第二航廈|成田機場第一航廈|TABI 淺草|Shabu禪 澀谷店|澀谷路口|澀谷 SKY|TABI 淺草',
 'TABI 淺草|吉伊卡哇樂園|太陽城|新宿區|Alpen TOKYO|東京鐵塔|TABI 淺草',
 'TABI 淺草|史努比博物館|南町田 Grandberry Park|橫濱紅磚倉庫 1 號館|汽車道|TABI 淺草',
 'TABI 淺草|鶴岡八幡宮|小町通|八十八鎌倉（HATOYA）|鎌倉大佛殿高德院|長谷寺|七里濱海岸・Pacific DRIVE-IN|鎌倉高校前・腰越攝影區|江之島・湘南之寶石|TABI 淺草',
 'TABI 淺草|淺草寺 雷門|上野|Com Terrace 御徒町（mont-bell）|秋葉原電氣街|TABI 淺草|成田機場第一航廈|成田機場起飛'
].map(s=>s.split('|'));
async function day(p,i){
 await p.click('.day[data-value="'+i+'"]');
 await p.waitForFunction(i=>document.querySelector('[data-route-image="'+i+'"]')?.naturalWidth,i);
 assert.deepEqual(await p.locator('#stops .stop h3').allTextContents(),stops[i]);
 assert.equal(await p.locator('#stops .stop p').count(),stops[i].length-1);
 assert.equal(await p.locator('#stops .when-edit').count(),stops[i].length);
 assert.equal(await p.locator('.day[aria-pressed=true] small').textContent(),'01.'+(18+i)+'・'+'一二三四五'[i]);
 assert((await p.locator('[data-route-image]').getAttribute('src')).endsWith('public-route-'+(i+1)+(i===4?'-v2':'')+'.webp'));
 if(i===4)for(const s of ['阿美橫町','末廣町站 → 田原町站','15:00','15:15','17:00–17:30','17:50','20:20','BR195'])assert((await p.locator('#stops').textContent()).replace(/\s*→\s*/g,' → ').includes(s));
 const transit=await p.evaluate(()=>{
  const cards=[...document.querySelectorAll('#stops .trip-transit')];
  const errors=[];
  const box=el=>el.getBoundingClientRect();
  const check=(ok,key)=>{if(!ok)errors.push(key)};
  const facts=s=>Array.from(s.replace(/電車：銀座線淺草站|電車：|步行：|航班：/g,v=>v==='電車：銀座線淺草站'?'淺草站':'').replace(/[\s（），。：｜；]/g,'')).sort().join('');
  cards.forEach((el,n)=>{
   const original=travelRoutes[activeDay][n];
   const copy=el.cloneNode(true);
   copy.querySelectorAll('.trip-transfer').forEach(e=>e.remove());
   const text=copy.textContent.replace(/^步行(?!至)|^航班/,'');
   check(facts(original)===facts(text),n+' content');
   const start=box(el.querySelector('.trip-text')).left;
   for(const c of el.querySelectorAll('.trip-line,.trip-route,.trip-transfer,.trip-note')){
    check(Math.abs(box(c).left-start)<1,n+' alignment');
   }
   for(const c of [el,...el.querySelectorAll('span')])check(c.scrollWidth<=c.clientWidth+1,n+' width '+c.className);
   for(const c of el.querySelectorAll('.trip-time,.trip-unit,.trip-arrow')){
    const range=document.createRange();range.selectNodeContents(c);
    if(c.matches('.trip-arrow'))range.setEnd(c.nextSibling,2);
    const rects=[...range.getClientRects()];
    check(rects.every(r=>Math.abs(r.top-rects[0].top)<5),n+' wrapped '+c.className);
   }
   for(const c of el.querySelectorAll('.trip-station')){
    if(!c.textContent.includes('站')||c.textContent.includes('附近')||c.textContent.includes('Grandberry'))continue;
    check(box(c).height<parseFloat(getComputedStyle(c).lineHeight)+2,n+' split station');
   }
   check(!/站：|電車：/.test(el.innerText),n+' redundant label');
  });
  for(const el of document.querySelectorAll('#stops .stop')){
   const pin=el.querySelector('.map-point');
   check(pin&&Math.abs(box(pin).top-box(el.querySelector('h3')).top)<17&&pin.getAttribute('aria-label'),'pin');
  }
  check(document.querySelectorAll('#stops .trip-mode').length===[6,8,9,12,7][activeDay],'legs');
  check(document.querySelectorAll('#stops .trip-transfer').length===[0,2,3,3,0][activeDay],'changes');
  return errors;
 });
 assert.deepEqual(transit,[]);
}
async function prep(p){
 await nav(p,'prep');
 const cards=await p.locator('#screen section.card').evaluateAll(els=>els.filter(e=>/接機|送機|機場接送/.test(e.textContent)).map(e=>e.textContent.replace(/\s/g,'')));
 assert.deepEqual(cards,['送機2027/01/18（一）05:00台灣時間車型菁英－任意休旅車乘客4人·行李4件（中4）','預計接機2027/01/22（五）23:25台灣時間車型舒適－九座車乘客5人·行李5件（中4）']);
}
for(const width of widths){
 test('routes + map controls '+width,async t=>{
  const p=await open(t,width);await layout(p);await nav(p,'itinerary');
  const img=p.locator('[data-route-image]'),dlg=p.locator('#map-viewer'),x=dlg.locator('button');
  for(let i=0;i<5;i++){
   await day(p,i);await layout(p);
   assert(await p.evaluate(()=>[...document.querySelectorAll('#stops .map-point')].every((el,j)=>{
    const u=new URL(el.href);return u.hostname==='www.google.com'&&u.searchParams.get('query')===days[activeDay].stops[j][3];
   })));
   await p.waitForTimeout(500);await img.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await p.waitForTimeout(100);
   const y=await p.evaluate(()=>scrollY);
   for(const method of ['x','back','outside','esc']){
    await (width<500?img.tap():img.click());await dlg.waitFor();
    await p.waitForFunction(()=>document.querySelector('#map-viewer img').naturalWidth);
    assert(await p.evaluate(()=>document.querySelector('#map-viewer img').src===document.querySelector('[data-route-image]').src));
    if(method==='back'&&width<500&&engine===chromium){
     const cd=await p.context().newCDPSession(p);
     const send=(type,d)=>cd.send('Input.dispatchTouchEvent',{type,touchPoints:d?[{x:width/2-d,y:270,id:1},{x:width/2+d,y:270,id:2}]:[]});
     const start=(await dlg.locator('img').boundingBox()).width;
     await send('touchStart',35);await send('touchMove',55);await send('touchMove',100);await send('touchEnd',0);
     assert((await dlg.locator('img').boundingBox()).width>start*1.4,'pinch');
     await cd.detach();
    }
    if(method==='x'){
     const photo=dlg.locator('img'),w=(await photo.boundingBox()).width;
     await (width<500?photo.tap():photo.click());assert((await photo.boundingBox()).width>w*2);
     const box=await x.boundingBox();assert(box.x+box.width<=width+1&&box.y>=0&&box.y<80);
     await (width<500?x.tap():x.click());
    }else if(method==='back')await p.goBack();else if(method==='esc')await p.keyboard.press('Escape');else await p.mouse.click(4,4);
    await dlg.waitFor({state:'hidden'});await p.waitForTimeout(50);
    assert(await p.evaluate(({i,y})=>Math.abs(scrollY-y)<3&&activeDay===i&&location.hash==='#itinerary/'+(i+1),{i,y}));
   }
  }
 });
 test('nearby + transfer cards '+width,async t=>{
  const p=await open(t,width);await prep(p);await layout(p);
  await nav(p,'shopping');await p.click('[data-store-area="飯店"]');await layout(p);
  const cards=p.locator('#store-results .store-card'),rows=read('tests/food.txt').toString().trim().split(/\r?\n/).map(l=>l.split('|'));
  assert.deepEqual(await p.locator('.store-group-title').allTextContents(),['早餐','宵夜']);
  const links=await cards.evaluateAll(els=>els.map(el=>[el.querySelector('h2').textContent,...Array.from(el.querySelectorAll('a'),a=>a.href)]));
  for(const [n,map,source] of links){
   const row=rows.find(r=>r[0]===n),u=new URL(map),s=u.searchParams;
   assert.equal(u.origin,'https://www.google.com');assert.equal(s.get('origin'),'東京都台東区西浅草2-1-2');assert.equal(s.get('destination'),n+' 東京都台東区'+row[1]);assert.equal(s.get('travelmode'),'walking');assert.equal(source,'https://'+row[4]);
  }
  assert.equal(new Set(links.map(r=>r[0])).size,16);
  for(const [cat,count] of [['早餐',10],['宵夜',8],['全部',18]]){await p.click('[data-store-cat="'+cat+'"]');assert.equal(await cards.count(),count)}
  await p.fill('#store-search','松屋');assert.equal(await cards.count(),2);
  await p.click('[data-store-area="全部"]');
  for(const field of ['area','cat']){
   const key='data-store-'+field,filter=p.locator('['+key+']');
   for(const v of await filter.evaluateAll((els,k)=>els.map(e=>e.getAttribute(k)),key)){
    if(v==='飯店')continue;
    await p.click('['+key+'="'+v+'"]');
    assert(await cards.count()>0,v);
   }
   await p.click('['+key+'="全部"]');
  }
  assert(await p.evaluate(()=>STORES.every(s=>!s.url||/^https?:$/.test(new URL(s.url).protocol))));
 });
 test('offline cold restart '+width,async t=>{
  const p=await open(t,width);await ready(p);const ctx=p.context();
  await ctx.setOffline(true);await p.close();
  const o=await ctx.newPage();o.setDefaultTimeout(7000);
  await o.goto(url+'#itinerary/4',{waitUntil:'domcontentloaded'});
  await o.waitForSelector('[data-route-image="3"]');
  for(let i=0;i<5;i++){await day(o,i);await o.click('[data-route-image]');await o.click('#map-viewer button');await o.waitForSelector('#map-viewer',{state:'hidden'})}
  await prep(o);await nav(o,'shopping');await o.click('[data-store-area="飯店"]');
  await o.reload({waitUntil:'domcontentloaded'});assert.equal(await o.locator('.store-card').count(),18);
  await nav(o,'expenses');await o.waitForSelector('#ledger-expense');await nav(o,'home');
  assert(await o.evaluate(()=>document.body.textContent.includes('TABI')&&!!document.querySelector('#booking-unlock-form')));
  if(!live){
   await o.evaluate(()=>document.querySelector('#booking-unlock-form').closest('details').open=true);
   await o.fill('#booking-password','invalid');await o.click('#booking-unlock-form button');await o.getByText('密碼錯誤。',{exact:true}).waitFor();
   await o.fill('#booking-password',pass);await o.click('#booking-unlock-form button');await o.waitForSelector('[data-booking-lock]');
   assert(await o.getByText('SYNTHETIC ONLY').isVisible());await o.click('[data-booking-lock]');assert.equal(await o.getByText('SYNTHETIC ONLY').count(),0);
  }else assert(await o.evaluate(async()=>/const entries=\[/.test(await (await fetch('private.html',{credentials:'omit'})).text())));
  await ctx.setOffline(false);await o.waitForFunction(()=>document.querySelector('#offline-status').textContent.includes('已可離線'));
 });
}
localTest('search retains edit links',async t=>{
 const p=await open(t,390,null,'#itinerary/5');await p.fill('#plan-search','mont-bell');
 assert(await p.locator('#stops .when-edit').count()>0);
});
localTest('hotel deep link in existing tab',async t=>{
 const p=await open(t);await p.evaluate(()=>location.hash='shopping/hotel');await p.waitForSelector('#store-results');
 assert.equal(await p.locator('.store-card').count(),18);
});
localTest('failure never claims readiness; SW update and failed launch image',async t=>{
 const isolated=await local();t.after(()=>isolated.close());
 const ctx=await browser.newContext();t.after(()=>ctx.close());await ctx.route('https://**/*',r=>r.abort());
 const p=await ctx.newPage();p.setDefaultTimeout(8000);
 isolated.settings.bad=true;
 await p.goto(isolated.origin+'?slow',{waitUntil:'commit'});
 await p.waitForFunction(()=>document.querySelector('#trip-launch img')?.naturalWidth===512);
 await p.evaluate(()=>document.querySelector('#trip-launch img').src='data:image/png;base64,AA==');
 await p.waitForSelector('#trip-launch',{state:'detached'});
 await p.waitForFunction(()=>document.querySelector('#offline-status').textContent.includes('未齊'));
 isolated.settings.bad=false;isolated.settings.old=true;
 await p.reload();await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await p.reload();assert.equal(await p.locator('body').getAttribute('data-old'),'true');
 isolated.settings.old=false;
 await p.evaluate(async()=>{const reg=await navigator.serviceWorker.ready;const changed=new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',()=>resolve(true),{once:true}));await reg.update();await changed});
 await p.waitForFunction(async key=>(await caches.keys()).includes(key)&&!(await caches.keys()).includes('trip-pwa-test-old'),release);
 await p.waitForFunction(async key=>{const r=await (await caches.open(key)).match(new URL('index.html',location.href));return r&&!(await r.text()).includes('data-old=')&&(await navigator.serviceWorker.ready).active?.state==='activated'},release);await ctx.setOffline(true);const r=await p.reload();assert(r.fromServiceWorker());assert.equal(await p.locator('body').getAttribute('data-old'),null);
});
localTest('two clients, stale edit, rejection, offline recovery, lost reply and delete',async t=>{
 const db=await mock(),a=await open(t,390,db,'#expenses'),b=await open(t,320,db,'#expenses');
 const tab=(p,v)=>p.click('[data-action=ledger-tab][data-value="'+v+'"]');
 const submit=p=>p.click('#ledger-expense button.primary');
 const edit=async p=>{await tab(p,'待結清');await p.locator('.debt-actions [data-action=ledger-edit]').first().click()};
 for(const p of [a,b])await p.waitForFunction(()=>syncReady);
 await a.fill('#ledger-expense [name=title]','fixture');
 await a.selectOption('[name=currency]','JPY');await a.fill('#ledger-expense [name=amount]','1.4');await submit(a);
 assert.equal(db.posts,0);assert(await a.locator('#ledger-error').textContent());
 await a.selectOption('[name=currency]','TWD');await a.fill('#ledger-expense [name=amount]','1.001');await submit(a);assert.equal(db.posts,0);
 await a.fill('#ledger-expense [name=amount]','10.03');await submit(a);
 await b.waitForFunction(()=>extra.bills.length===1);assert.deepEqual(Object.values(db.room.ledger.bills[0].shares),[201,201,201,200,200]);
 await edit(b);await b.fill('[name=title]','draft');
 await edit(a);await a.fill('[name=title]','changed');await submit(a);
 await b.waitForFunction(()=>extra.bills[0].title==='changed');
 await submit(b);await b.waitForFunction(()=>syncLocal.conflicts.length===1&&!syncLocal.queue.length);
 assert.equal(db.room.ledger.bills[0].title,'changed');
 await a.context().setOffline(true);await edit(a);await a.fill('[name=title]','offline');await submit(a);
 assert.equal(await a.evaluate(()=>syncLocal.queue.length),1);
 db.drop=true;await a.context().setOffline(false);
 await a.waitForFunction(()=>!syncLocal.queue.length,null,{timeout:15000});
 assert.equal(db.room.revision,3);assert.equal(db.room.ledger.bills.length,1);
 await b.waitForFunction(()=>extra.bills[0]?.title==='offline');
 await tab(a,'待結清');const del=a.locator('.debt-actions [data-action=ledger-delete]').first();
 a.once('dialog',d=>d.dismiss());await del.click();assert.equal(await a.evaluate(()=>extra.bills.length),1);
 a.once('dialog',d=>d.accept());await del.click();await b.waitForFunction(()=>!extra.bills.length);assert.equal(db.room.revision,4);
});
localTest('failed backup import never partially adds bills',async t=>{
 const p=await open(t,390,null,'#expenses');
 assert(await p.evaluate(()=>{
  const b={id:'demo',currency:'JPY',total:80,payer:'0',date:'01.18',shares:{1:80},mode:'equal',title:'demo'};
  extra.bills=[b];
  try{mergeLocalLedger({members:extra.members,bills:[{...b,id:'other'},{...b,title:'changed'}],payments:[]})}catch{}
  return extra.bills.length===1;
 }));
});
localTest('numeric identifiers do not corrupt debt attribution on import',async t=>{
 const p=await open(t,390,null,'#expenses');
 assert(await p.evaluate(()=>{
  const b={id:'demo',currency:'JPY',total:80,payer:0,date:'01.18',shares:{0:40,1:40},mode:'equal',title:'demo'};
  const validated=validateBackup({version:1,ledger:{members:extra.members,bills:[b],payments:[]}});return validated.bills[0].payer==='0';
 }));
});
localTest('rate outage, cached quote and recovery',async t=>{
 const p=await open(t,390,null,'#expenses');let calls=0;
 await p.route('https://open.er-api.com/**',r=>{
  calls++;const now=Math.floor(Date.now()/1000);
  return r.fulfill({json:{result:'success',rates:{TWD:calls===1?-1:0.21},base_code:'JPY',time_last_update_unix:now-60,time_next_update_unix:now+85000}});
 });
 await p.evaluate(()=>{
  extra.bills=[{id:'test',title:'fixture',total:100,shares:{1:100},payer:'0',currency:'JPY',date:'01.18',mode:'equal'}];
  ledgerTab='結算';render();
 });
 await p.waitForSelector('#pair-transfers');
 await p.waitForFunction(()=>!loadingRate);
 assert((await p.locator('#pair-transfers').innerText()).includes('無法換算'));
 await p.evaluate(async()=>{retryRate=0;await refreshRate();await refreshRate()});
 assert.equal(calls,2);assert.equal(await p.locator('.settle-plan strong').innerText(),'NT$21');
 await p.context().setOffline(true);await p.evaluate(()=>{quote.next=Date.now()-1;paintTransfers()});
 const text=await p.locator('#pair-transfers').innerText();assert(text.includes('待更新')&&text.includes('離線')&&text.includes('NT$21'));
});


// Read-only ledger checks. All mutations are in the isolated fixture branch above.
for(const width of widths)test('per-bill and pair-by-pair reconciliation '+width,async t=>{
 const db=live?null:await mock();
 if(db){
  const entries=[[0,1,11003,'TWD'],[1,0,150,'JPY'],[1,2,901,'JPY'],[2,0,2200,'TWD'],[0,1,660,'JPY']];
  db.room.ledger.bills=entries.map(([p,q,total,currency],i)=>({id:'demo'+i,title:'Demo '+i,date:'01.18',mode:'custom',total,currency,payer:String(q),shares:{[p]:total}}));
  db.room.ledger.payments=[{id:'part',bill:'demo0',from:'0',amount:1800,at:new Date().toISOString(),note:''}];
 }
 const p=await open(t,width,db);
 await ready(p);
 if(!live)await p.route('https://open.er-api.com/**',r=>{
  const now=Math.floor(Date.now()/1000);
  return r.fulfill({json:{base_code:'JPY',result:'success',rates:{TWD:0.203594},time_last_update_unix:now-10,time_next_update_unix:now+86400}});
 });
 await nav(p,'expenses');await p.waitForFunction(()=>syncReady,null,{timeout:90000});
 const snapshot=await p.evaluate(async live=>{
  if(live){
   const s=await (await fetch(SYNC_URL+'/v1/state')).json();
   if(JSON.stringify(cloneLedger(s.ledger))!==JSON.stringify(cloneLedger(extra)))return null;
  }
  return [extra.bills.length,extra.payments.length,extra.bills.filter(b=>b.currency==='TWD').reduce((n,b)=>n+b.total,0)];
 },live);
 assert(snapshot);console.log('counts and TWD cents',snapshot);
 await p.click('[data-value="明細"]');
 assert.equal(await p.locator('.bill-detail').count(),snapshot[0]);
 assert.equal(await p.locator('[data-action=payment-delete]').count(),snapshot[1]);
 assert(await p.evaluate(()=>{
  const details=[...document.querySelectorAll('.bill-detail')].reverse();
  return extra.members.length===5&&extra.bills.every((b,i)=>{
   const heading=details[i].querySelector('summary').textContent;
   if(!heading.includes(b.title)||!heading.includes(memberName(b.payer))||!heading.includes(amountText(b.total,b.currency)))return false;
   if(Object.values(b.shares).reduce((x,y)=>x+y,0)!==b.total)return false;
   return Object.entries(b.shares).every(([id,n],j)=>{
    const paid=extra.payments.filter(p=>p.bill===b.id&&p.from===id).reduce((x,p)=>x+p.amount,0);
    const text=details[i].querySelectorAll('li')[j].textContent;
    return text.includes(memberName(id))&&text.includes(amountText(n,b.currency))&&(b.payer===id||text.includes('已還 '+amountText(paid,b.currency))&&text.includes(paid===n?'已結清':'未還 '+amountText(n-paid,b.currency)));
   });
  });
 }));
 await p.click('summary:has-text("各自應收")');await layout(p);
 assert.equal(await p.locator('.settle-members div').count(),10);
 await p.click('[data-value="結算"]');await p.waitForFunction(()=>!!quote&&!loadingRate,null,{timeout:16000});
 await layout(p);
 async function compare(page){
  const result=await page.evaluate(()=>{
   const amount=Array.from({length:5},()=>Array.from({length:5},()=>({JPY:0,TWD:0})));
   for(const b of extra.bills)for(const [id,n] of Object.entries(b.shares))if(b.payer!==id)amount[id][b.payer][b.currency]+=n;
   for(const p of extra.payments){const b=extra.bills.find(b=>b.id===p.bill);amount[p.from][b.payer][b.currency]-=p.amount}
   const cents=v=>v.TWD+Number((BigInt(v.JPY)*BigInt(Math.round(quote.rate*1e10))+50000000n)/100000000n);
   const expected=[];
   for(let i=0;i<5;i++)for(let j=i+1;j<5;j++){
    const delta=cents(amount[i][j])-cents(amount[j][i]);
    if(delta)expected.push(memberName(delta>0?i:j)+' → '+memberName(delta>0?j:i)+amountText(Math.abs(delta),'TWD'));
   }
   const actual=[...document.querySelectorAll('.settle-plan div')].map(n=>n.textContent);
   return !document.querySelector('.settle-members')&&JSON.stringify(actual.sort())===JSON.stringify(expected.sort())&&
    ['TWD','JPY'].every(c=>settlement(c).rows.every((r,i)=>r.due===amount[i].reduce((sum,o)=>sum+o[c],0)&&r.collect===amount.reduce((sum,row)=>sum+row[i][c],0)));
  });assert(result,'Pair totals or member amounts differ');
 }
 await compare(p);
 await p.context().setOffline(true);await p.reload({waitUntil:'domcontentloaded'});
 await p.click('[data-value="結算"]');await compare(p);assert((await p.locator('#pair-transfers').textContent()).includes('離線'));
});
localTest('prep checks, shopping and inert display text survive reload',async t=>{
 const p=await open(t);await prep(p);
 await p.locator('input[data-prep]').first().check();
 await nav(p,'shopping');await p.click('[data-store-area="飯店"]');await p.locator('[data-add-store]').first().click();
 await p.fill('#shopping-form [name=item]','測試 <b>文字</b>');await p.click('#shopping-form button');
 await p.locator('[data-shopping]').first().check();await p.reload({waitUntil:'domcontentloaded'});
 assert.equal(await p.locator('[data-shopping]').count(),2);
 assert(await p.locator('[data-shopping]').first().isChecked());assert(await p.getByText('測試 <b>文字</b>',{exact:true}).isVisible());
 await prep(p);assert(await p.locator('[data-prep]').first().isChecked());
});
localTest('partial repayment, overpayment prevention, undo and reload',async t=>{
 const db=await mock(),p=await open(t,390,db,'#expenses');
 await p.waitForFunction(()=>syncReady);
 await p.fill('#ledger-expense [name=title]','demo');await p.fill('#ledger-expense [name=amount]','505');await p.click('#ledger-expense button.primary');
 await p.waitForFunction(()=>syncRevision===1);
 await p.locator('[data-action=repay]').first().click();
 await p.fill('#repayment-form [name=amount]','102');await p.click('#repayment-form button');assert.equal(db.posts,1);
 await p.fill('#repayment-form [name=amount]','40');await p.click('#repayment-form button');
 await p.waitForFunction(()=>syncRevision===2);
 assert.equal(await p.evaluate(()=>debts()[0].left),61);
 await p.click('[data-value="明細"]');
 p.once('dialog',d=>d.dismiss());await p.click('[data-action=payment-delete]');assert.equal(db.posts,2);
 p.once('dialog',d=>d.accept());await p.click('[data-action=payment-delete]');
 await p.waitForFunction(()=>syncRevision===3);await p.reload();await p.waitForFunction(()=>syncReady);
 assert.equal(await p.evaluate(()=>debts()[0].left),101);
});

localTest('queued changes survive a closed window and a newer edit wins on conflict',async t=>{
 const db=await mock();
 db.room.ledger.bills=[{id:'trip',title:'Before',currency:'JPY',date:'01.19',payer:'0',shares:{1:100},total:100,mode:'equal'}];
 const a=await open(t,320,db,'#expenses'),b=await open(t,390,db,'#expenses');
 await ready(a);
 for(const p of [a,b])await p.waitForFunction(()=>syncReady);
 const edit=async(p,name)=>{
  await p.click('[data-value="待結清"]');await p.click('.debt-actions [data-action=ledger-edit]');
  await p.fill('#ledger-expense [name=title]',name);await p.click('#ledger-expense button.primary');
 };
 const ctx=a.context();await ctx.setOffline(true);await edit(a,'Offline');
 await a.close();await edit(b,'Online');await b.waitForFunction(()=>syncRevision===1);
 const o=await ctx.newPage();await o.goto(url+'#expenses',{waitUntil:'domcontentloaded'});
 assert(await o.evaluate(()=>syncLocal.queue.length===1&&extra.bills[0].title==='Offline'));
 await ctx.setOffline(false);await o.waitForFunction(()=>syncLocal.conflicts.length===1&&!syncLocal.queue.length,null,{timeout:12000});
 assert(await o.evaluate(()=>extra.bills[0].title==='Online'&&syncLocal.conflicts[0].operation.changes.bills[0].after.title==='Offline'));
 assert.equal(db.room.revision,1);
});
localTest('custom split requires correct currency precision and exact sum',async t=>{
 const p=await open(t,320,null,'#expenses');
 const result=await p.evaluate(()=>{
  const f=document.querySelector('#ledger-expense');
  f.elements.title.value='test';f.elements.mode.value='custom';f.elements.amount.value='3.15';f.elements.currency.value='TWD';
  f.elements.mode.dispatchEvent(new Event('change',{bubbles:true}));
  for(let i=0;i<5;i++)f.elements['share'+i].value='0.63';
  const good=parseBill(f);
  const invalid=value=>{f.elements.share2.value=value;try{parseBill(f);return false}catch{return true}};
  return good.total===315&&good.shares[3]===63&&invalid('0.64')&&invalid('0.631')&&invalid('-1');
 });assert(result);
});
localTest('cached daily quote survives reload; empty offline cache reports missing conversion',async t=>{
 const p=await open(t,390,null,'#expenses');await ready(p);
 await p.evaluate(()=>{
  const now=Date.now();
  localStorage.setItem(fxKey,JSON.stringify({base:'JPY',rate:0.201,at:now-90000000,next:now-3600000}));
  localStorage.setItem(extraKey,JSON.stringify({...extra,bills:[{id:'x',title:'Test',currency:'JPY',total:100,payer:'1',shares:{0:100},mode:'equal',date:'01.18'}]}));
 });
 await p.context().setOffline(true);await p.reload();await p.click('[data-value="結算"]');
 const box=p.locator('#pair-transfers');
 assert((await box.innerText()).includes('待更新'));assert.equal(await box.locator('strong').textContent(),'NT$20.1');
 await p.evaluate(()=>localStorage.removeItem(fxKey));await p.reload();await p.click('[data-value="結算"]');
 assert((await box.innerText()).includes('無法換算'));assert.equal(await box.locator('strong').count(),0);
});
