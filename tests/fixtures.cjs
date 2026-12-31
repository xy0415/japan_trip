const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),http=require('node:http');
const root=path.resolve(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name));
const pass=crypto.randomUUID(),salt=crypto.randomBytes(16),iv=crypto.randomBytes(12);
const cipher=crypto.createCipheriv('aes-256-gcm',crypto.pbkdf2Sync(pass,salt,600000,32,'sha256'),iv);
const payload=Buffer.concat([cipher.update('<details class="card detail-card"><summary>機票與住宿訂位資訊</summary><p>SYNTHETIC ONLY</p></details>'),cipher.final(),cipher.getAuthTag()]);
const fixture='const entries='+JSON.stringify([Object.fromEntries(Object.entries({salt,iv,payload}).map(([k,v])=>[k,v.toString('base64')]))])+';';
async function local(){
 const settings={old:false,bad:false};
 const server=http.createServer((req,res)=>{
  const file=req.url.split('?')[0].slice('/japan_trip/'.length)||'index.html';
  if(!/^(?:index\.html|private\.html|sw\.js|pwa-start\.js|manifest\.webmanifest|(?:icons|route-assets|launch)\/[\w-]+\.(?:png|webp))$/.test(file))return res.writeHead(404).end();
  if(settings.bad&&file==='private.html')return res.writeHead(503).end();
  const type={js:'application/javascript',html:'text/html;charset=utf-8',webmanifest:'application/manifest+json',png:'image/png',webp:'image/webp'};
  res.setHeader('Content-Type',type[file.split('.').pop()]);res.setHeader('Cache-Control','no-store');
  let body=file==='private.html'?fixture:read(file);
  if(file==='index.html')body=body.toString().replace('https://japan-ledger-sync.onrender.com/public','https://fixture.invalid/public');
  if(file==='sw.js'&&settings.old)body=body.toString().replace(/trip-pwa-[\w-]+/,'trip-pwa-test-old');
  if(file==='index.html'&&settings.old)body=body.toString().replace('<body>','<body data-old="true">');
  if(req.url.endsWith('?slow')){const i=body.indexOf('<header');res.write(body.slice(0,i));return setTimeout(()=>res.end(body.slice(i)),1600)}
  res.end(body);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 return {settings,origin:'http://127.0.0.1:'+server.address().port+'/japan_trip/',close:()=>server.close()};
}
async function mock(){
 const {initialDocument,applyOperation}=await import('../sync-api/ledger.mjs');
 const db={room:initialDocument().rooms.main,posts:0,drop:false};
 db.connect=async ctx=>{
  // This interceptor never forwards requests. No live credentials or storage.
  await ctx.route('https://**/*',async route=>{
   const q=route.request(),url=new URL(q.url());
   if(url.hostname!=='fixture.invalid'||!url.pathname.startsWith('/public/v1/'))return route.abort();
   let status=200,body;
   if(q.method()==='POST'){
    db.posts++;
    try{db.room=applyOperation(db.room,q.postDataJSON()).state}
    catch(e){status=e.status||503;body={error:'fixture',state:db.room}}
    if(db.drop){db.drop=false;return route.abort()}
   }else if(url.search)await new Promise(r=>setTimeout(r,150));
   await route.fulfill({status,json:body||db.room,headers:{'access-control-allow-origin':'*'}}).catch(()=>{});
  });
 };
 return db;
}
module.exports={local,mock,pass,read};
