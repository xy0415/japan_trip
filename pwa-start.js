(()=>{
 const main=document.querySelector('#main-content');
 const badge=document.createElement('small');
 badge.id='offline-status';
 badge.setAttribute('role','status');
 badge.style.cssText='display:block;text-align:right;margin-bottom:6px;color:#43594e';
 main?.prepend(badge);
 let ready=false,failed=false,updated=false;
 let registration=null,lastUpdate=0;
 const hadController=!!navigator.serviceWorker?.controller;
 function show(){
  if(updated&&navigator.onLine){
   badge.replaceChildren();
   const button=document.createElement('button');
   button.type='button';button.className='button';
   button.textContent='新版已就緒，重新整理';
   button.addEventListener('click',()=>location.reload());
   badge.append(button);return;
  }
  badge.textContent=ready?(navigator.onLine?'行程已可離線使用':'離線中 · 導航、外部網站與同步需連網'):
   failed||!navigator.onLine?'離線資料未齊，請連網重新整理':'正在下載離線行程…';
 }
 function check(){
  const sw=navigator.serviceWorker.controller;
  if(!sw)return;
  const channel=new MessageChannel();
  channel.port1.onmessage=e=>{ready=e.data===true;failed=!ready;show();channel.port1.close();};
  sw.postMessage('check-trip',[channel.port2]);
 }
 show();
 window.addEventListener('offline',show);
 function checkUpdate(){
  if(!registration||!navigator.onLine||document.visibilityState==='hidden'||Date.now()-lastUpdate<60000)return;
  lastUpdate=Date.now();registration.update().catch(()=>{});
 }
 window.addEventListener('pageshow',e=>{if(e.persisted){check();checkUpdate();}});
 window.addEventListener('online',()=>{show();check();checkUpdate();});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkUpdate();});
 document.addEventListener('click',e=>{
  const a=e.target.closest('a[href]');
  if(!navigator.onLine&&a&&a.origin!==location.origin&&/^https?:$/.test(a.protocol)){
   e.preventDefault();alert('開啟外部地圖或網站需要網路連線。');
  }
 },true);
 if(!('serviceWorker' in navigator)||!window.isSecureContext){failed=true;show();return;}
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadController){updated=true;show();}check();});
 navigator.serviceWorker.ready.then(check);
 navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{
  registration=reg;checkUpdate();
  const watch=()=>{const w=reg.installing;w?.addEventListener('statechange',()=>{if(w.state==='redundant'&&!ready){failed=true;show();}});};
  watch();reg.addEventListener('updatefound',watch);
 }).catch(()=>{failed=true;show();});
})();
