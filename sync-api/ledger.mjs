import {createHash,randomUUID} from 'node:crypto';
export const defaults=()=>({members:Array.from({length:5},(_,i)=>`成員${i+1}`),bills:[],payments:[]});
export const stable=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export const fingerprint=x=>createHash('sha256').update(stable(x)).digest('hex');
export class Problem extends Error {constructor(status,message){super(message);this.status=status;}}
const fail=m=>{throw new Problem(422,m)};
const idOK=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
export function validate(ledger){
 if(!ledger||!Array.isArray(ledger.members)||ledger.members.length!==5||ledger.members.some(m=>typeof m!=='string'||!m.trim()||m.length>20)||new Set(ledger.members).size!==5)fail('請填寫五位不同的旅伴姓名。');
 if(!Array.isArray(ledger.bills)||!Array.isArray(ledger.payments)||ledger.bills.length>3000||ledger.payments.length>10000)fail('帳本資料格式或筆數不正確。');
 const ids=new Set(),dates=['01.18','01.19','01.20','01.21','01.22'];
 for(const b of ledger.bills){if(!idOK(b.id)||ids.has(b.id)||typeof b.title!=='string'||!b.title.trim()||b.title.length>100||!['JPY','TWD'].includes(b.currency)||!Number.isSafeInteger(b.total)||b.total<=0||b.total>9999999900||!['0','1','2','3','4'].includes(String(b.payer))||!dates.includes(b.date)||!['equal','custom'].includes(b.mode)||!b.shares||Array.isArray(b.shares)||!Object.keys(b.shares).length||Object.entries(b.shares).some(([p,n])=>!['0','1','2','3','4'].includes(p)||!Number.isSafeInteger(n)||n<0)||Object.values(b.shares).reduce((a,b)=>a+b,0)!==b.total)fail('支出金額或分攤資料不正確。');ids.add(b.id);}
 const paymentIds=new Set(),totals={};for(const p of ledger.payments){const b=ledger.bills.find(b=>b.id===p.bill);if(!b||!idOK(p.id)||paymentIds.has(p.id)||!Object.hasOwn(b.shares,String(p.from))||String(p.from)===String(b.payer)||!Number.isSafeInteger(p.amount)||p.amount<=0||typeof p.note!=='string'||p.note.length>100||typeof p.at!=='string'||!Number.isFinite(Date.parse(p.at)))fail('還款資料不正確。');paymentIds.add(p.id);const k=p.bill+':'+p.from;totals[k]=(totals[k]||0)+p.amount;if(totals[k]>b.shares[p.from])fail('還款加總超過尚欠金額，可能有其他旅伴剛記錄還款。');}
 return ledger;
}
export const initialDocument=()=>({schema:1,rooms:{main:{revision:0,ledger:defaults(),receipts:[]}}});
export function applyOperation(state,op){
 if(!op||!idOK(op.id)||!op.changes||stable(op).length>700000)fail('同步請求格式不正確。');
 const hash=fingerprint(op),receipt=state.receipts.find(r=>r.id===op.id);
 if(receipt){if(receipt.hash!==hash)throw new Problem(409,'同步編號重複且內容不同。');return {state,duplicate:true};}
 const ledger=structuredClone(state.ledger),changes=op.changes;
 for(const collection of ['bills','payments']){
  const list=changes[collection]||[];if(!Array.isArray(list)||list.length>5000)fail('同步變更格式不正確。');
  const touched=new Set();for(const change of list){if(!idOK(change.id)||touched.has(change.id)||!Object.hasOwn(change,'before')||!Object.hasOwn(change,'after'))fail('同步變更格式不正確。');touched.add(change.id);const index=ledger[collection].findIndex(x=>x.id===change.id),current=index<0?null:ledger[collection][index];
   if(stable(current)!==stable(change.before))throw new Problem(409,'這筆資料已被其他旅伴修改，請查看共用帳本後重新編輯。');
   if(change.after===null){if(index>=0)ledger[collection].splice(index,1);}else {if(change.after.id!==change.id)fail('紀錄編號不符。');if(index<0)ledger[collection].push(change.after);else ledger[collection][index]=change.after;}
  }
 }
 if(changes.members){if(stable(ledger.members)!==stable(changes.members.before))throw new Problem(409,'旅伴姓名已更新，請重新確認。');ledger.members=changes.members.after;}
 // A repayment cannot be silently reassigned to a different payer or currency.
 for(const old of state.ledger.bills){const now=ledger.bills.find(b=>b.id===old.id);if(now&&(String(old.payer)!==String(now.payer)||old.currency!==now.currency)&&ledger.payments.some(p=>p.bill===old.id))fail('已有還款，不能更改付款人或幣別。');}
 validate(ledger);
 const next={revision:state.revision+1,ledger,updatedAt:new Date().toISOString(),receipts:[...state.receipts,{id:op.id,hash}].slice(-2000)};
 return {state:next,duplicate:false};
}
