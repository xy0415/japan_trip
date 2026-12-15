import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {Problem} from './ledger.mjs';
export function seal(value,key){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv),data=Buffer.concat([c.update(JSON.stringify(value),'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),data]).toString('base64');}
export function unseal(value,key){const b=Buffer.from(value.trim(),'base64');if(b.length<29)throw Error('Invalid encrypted snapshot');const c=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),b.subarray(0,12));c.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([c.update(b.subarray(28)),c.final()]).toString());}
export class HookStore {
 constructor(config){this.config=config;}
 async readBlob(){const r=await fetch(this.config.readUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token:this.config.token}),signal:AbortSignal.timeout(55000)});if(!r.ok)throw new Problem(503,'帳本儲存暫時無法讀取。');const text=await r.text();unseal(text,this.config.key);return text.trim();}
 async load(){const blob=await this.readBlob();return {blob,document:unseal(blob,this.config.key)};}
 async save(base,document){const blob=seal(document,this.config.key);let acknowledged=false;
  try {const r=await fetch(this.config.writeUrl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token:this.config.token,base,blob}),signal:AbortSignal.timeout(55000)});const text=await r.text();acknowledged=r.ok&&text.trim()==='{"ok":true}';}catch{}
  if(!acknowledged){let known=false;for(let attempt=0;attempt<15;attempt++){
   try{const observed=await this.readBlob();known=true;if(observed===blob)return blob;if(observed!==base)throw new Problem(409,'其他裝置剛更新帳本，正在重新整理。');}catch(e){if(e instanceof Problem&&e.status===409)throw e;}
   await new Promise(resolve=>setTimeout(resolve,1000));
  }throw new Problem(503,known?'雲端尚未確認保存，請保留待同步資料並重試。':'未能確認雲端保存，請保留待同步資料並重試。');}
  return blob;
 }
}
// Used by tests only. Production refuses to start without the durable hook store.
export class MemoryStore {constructor(document){this.document=structuredClone(document);this.version=0;}async load(){return{blob:String(this.version),document:structuredClone(this.document)}}async save(base,document){if(base!==String(this.version))throw new Problem(409,'Storage changed');this.document=structuredClone(document);return String(++this.version);}}
