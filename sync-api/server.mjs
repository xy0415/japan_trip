import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {applyOperation,Problem,initialDocument,validate} from './ledger.mjs';
import {HookStore} from './storage.mjs';
const MAX_BODY=750000;
export function createServer({store,token,origin='https://xy0415.github.io'}){
 let cache=null,ready=false,tail=Promise.resolve();const waiters=new Set(),limits=new Map();
 const equal=(a,b)=>{const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length===y.length&&timingSafeEqual(x,y)};
 const publicState=()=>cache?{revision:cache.revision,ledger:cache.ledger,updatedAt:cache.updatedAt||null}:null;
 const send=(res,status,data)=>{if(res.writableEnded||res.destroyed)return;res.writeHead(status,{'content-type':'application/json;charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data));};
 const broadcast=()=>{for(const done of [...waiters])done();};
 async function load(){const v=await store.load();if(!v.document||v.document.schema!==1||!v.document.rooms?.main)throw Error('Missing ledger snapshot');validate(v.document.rooms.main.ledger);cache=v.document.rooms.main;ready=true;return v;}
 const server=http.createServer(async(req,res)=>{
  res.setHeader('access-control-allow-origin',origin);res.setHeader('vary','Origin');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS');res.setHeader('access-control-allow-headers','Authorization,Content-Type');
  if(req.headers.origin&&req.headers.origin!==origin)return send(res,403,{error:'不允許的網站來源。'});
  if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/healthz')return send(res,ready?200:503,{ready,version:'ledger-sync-1'});
  if(!equal(req.headers.authorization,'Bearer '+token))return send(res,401,{error:'請由行程網站解鎖後開啟共用帳本。'});
  const ip=req.socket.remoteAddress||'unknown',minute=Math.floor(Date.now()/60000),key=ip+':'+minute;limits.set(key,(limits.get(key)||0)+1);for(const k of limits.keys())if(!k.endsWith(':'+minute))limits.delete(k);if(limits.get(key)>600)return send(res,429,{error:'操作頻繁，請稍候重試。'});
  try{
   if(!ready)await load();
   if(req.method==='GET'&&url.pathname==='/v1/state'){
    const after=Number(url.searchParams.get('after'));if(url.searchParams.has('after')&&after===cache.revision&&url.searchParams.get('wait')==='1'){
     let timer;const done=()=>{clearTimeout(timer);waiters.delete(done);send(res,200,publicState());};waiters.add(done);timer=setTimeout(done,24000);res.on('close',()=>{clearTimeout(timer);waiters.delete(done);});return;
    }
    return send(res,200,publicState());
   }
   if(req.method==='POST'&&url.pathname==='/v1/operations'){
    const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY)throw new Problem(413,'同步資料過大，請分批匯入。');chunks.push(chunk);}let op;try{op=JSON.parse(Buffer.concat(chunks).toString());}catch{throw new Problem(400,'無法讀取同步內容。');}
    const job=tail.then(async()=>{for(let attempt=0;attempt<3;attempt++){const stored=await load(),result=applyOperation(stored.document.rooms.main,op);if(!result.duplicate){stored.document.rooms.main=result.state;try{await store.save(stored.blob,stored.document);}catch(e){if(e instanceof Problem&&e.status===409&&attempt<2)continue;throw e;}cache=result.state;broadcast();}return {...publicState(),duplicate:result.duplicate};}});tail=job.catch(()=>{});const result=await job;return send(res,200,result);
   }
   return send(res,404,{error:'找不到此功能。'});
  }catch(e){const status=e instanceof Problem?e.status:503;if(status===409){try{await load();broadcast();}catch{}}return send(res,status,{error:e instanceof Problem?e.message:'共用帳本暫時無法連線，資料仍保留在此裝置。',...(status===409?{state:publicState()}:{} )});}
 });
 return {server,start:async(port=0)=>{await load();await new Promise(resolve=>server.listen(port,'0.0.0.0',resolve));return server.address();},close:async()=>{for(const done of [...waiters])done();await new Promise(r=>server.close(r));},getState:publicState};
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 const {SYNC_AUTH_TOKEN,STORAGE_ENCRYPTION_KEY,STORAGE_READ_URL,STORAGE_WRITE_URL,STORAGE_HOOK_TOKEN}=process.env;
 if(!SYNC_AUTH_TOKEN||!/^[a-f0-9]{64}$/.test(STORAGE_ENCRYPTION_KEY||'')||!STORAGE_READ_URL||!STORAGE_WRITE_URL||!STORAGE_HOOK_TOKEN){console.error('Required durable storage configuration is missing.');process.exit(1);}
 const app=createServer({store:new HookStore({readUrl:STORAGE_READ_URL,writeUrl:STORAGE_WRITE_URL,token:STORAGE_HOOK_TOKEN,key:STORAGE_ENCRYPTION_KEY}),token:SYNC_AUTH_TOKEN});
 app.start(Number(process.env.PORT||10000)).then(()=>console.log('Shared ledger API ready.')).catch(()=>{console.error('Shared ledger storage initialization failed.');process.exit(1);});
 process.on('SIGTERM',()=>app.close().then(()=>process.exit(0)));
}
