import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const src=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const calculate=new Function('extra','rate',
 src.slice(src.indexOf('const paidFor='),src.indexOf('const memberName='))+
 src.slice(src.indexOf('function settlement(currency)'),src.indexOf('const fxKey='))+
 'return transferPlan(rate).plan.map(p=>[+p.from,+p.to,p.amount]);');
function check(entries,expected,rate=0.2){
 const extra={members:['A','B','C'],bills:[],payments:[]};
 entries.forEach(([from,to,n,paid=0,unit='TWD'],i)=>{
  const id=String(i);
  extra.bills.push({id,currency:unit,payer:String(to),total:n,shares:{[from]:n}});
  if(paid)extra.payments.push({bill:id,from:String(from),amount:paid});
 });
 const original=structuredClone(extra);
 assert.deepEqual(calculate(extra,rate),expected);
 assert.deepEqual(extra,original);
}
test('reciprocal only',()=>check([[0,1,100],[1,0,40]],[[0,1,60]]));
test('equal reverse amounts disappear',()=>check([[0,1,40],[1,0,40]],[]));
test('never bypass a creditor',()=>check([[0,1,100],[1,2,100]],[[0,1,100],[1,2,100]]));
test('preserve a three-way cycle',()=>check([[0,1,100],[1,2,100],[2,0,100]],[[0,1,100],[1,2,100],[2,0,100]]));
test('aggregate after repayments and allow reverse direction',()=>check([[0,1,100,65],[0,1,20,10],[1,0,80,5]],[[1,0,30]]));
test('convert after partial repayments and offset within same pair only',()=>{
 check([[0,1,100,40,'JPY'],[1,0,200],[1,2,500]],[[0,1,1000],[1,2,500]]);
 check([[0,1,100],[1,0,5,0,'JPY']],[]);
});
test('aggregate before half-up rounding to Taiwan cents',()=>{
 check([[0,1,1,0,'JPY'],[0,1,1,0,'JPY']],[[0,1,41]],0.205);
 check([[0,1,1,0,'JPY']],[[0,1,21]],0.205);
 check([[0,1,1,0,'JPY'],[1,0,21]],[],0.205);
});
test('unavailable quote preserves TWD and marks incomplete conversion',()=>{
 const calc=new Function('extra',src.slice(src.indexOf('const paidFor='),src.indexOf('const memberName='))+src.slice(src.indexOf('function transferPlan('),src.indexOf('const fxKey='))+'return transferPlan(null)');
 const ledger={payments:[],bills:[{currency:'TWD',id:'a',payer:'1',shares:{0:105}}]};
 assert.equal(calc(ledger).missing,false);
 ledger.bills.push({currency:'JPY',id:'b',payer:'0',shares:{1:500}});
 assert.deepEqual(calc(ledger),{missing:true,plan:[{from:'0',to:'1',amount:105}]});
});

const consistency=new Function('extra','syncLocal','dates',
 src.slice(src.indexOf('function validateBackup('),src.indexOf("screen.addEventListener('change',async e=>{if(e.target.id!=='ledger-import'"))+
 src.slice(src.indexOf('const cloneLedger='),src.indexOf('let syncLocal='))+
 src.slice(src.indexOf('function overlayLedger('),src.indexOf('function applyCloud('))+
 src.slice(src.indexOf('function mergeLocalLedger('),src.indexOf('function downloadSyncDrafts('))+
 'return {mergeLocalLedger,overlayLedger};');
const fixture=()=>({members:['A','B','C','D','E'],bills:[{id:'b',title:'test',payer:'0',currency:'JPY',date:'01.18',mode:'equal',total:100,shares:{1:100}}],payments:[]});
const repay=(id,amount)=>({id,bill:'b',from:'1',amount,note:'',at:'2027-01-01T00:00:00.000Z'});
test('failed aggregate repayment import is atomic',()=>{
 const current=fixture(),incoming=fixture();
 current.payments=[repay('p1',70)]; incoming.payments=[repay('p2',40)];
 const original=structuredClone(current);
 const {mergeLocalLedger}=consistency(current,{queue:[]},['01.18']);
 assert.throws(()=>mergeLocalLedger(incoming),/還款超過分攤金額/);
 assert.deepEqual(current,original);
 incoming.payments=[repay('p2',30)];mergeLocalLedger(incoming);
 assert.equal(current.payments.length,2);
});
test('queued delete cannot hide remote payment or orphan its bill',()=>{
 const current=fixture();current.payments=[repay('p1',50)];
 const queue=[{id:'x',changes:{bills:[{id:'b',before:current.bills[0],after:null}]}}];
 const original=structuredClone(queue);
 const {overlayLedger}=consistency(current,{queue},['01.18']);
 assert.deepEqual(overlayLedger(current),current);
 assert.deepEqual(queue,original);
});
test('queued valid paired repayment still overlays normally',()=>{
 const current=fixture(),payment=repay('p1',50);
 const queue=[{changes:{payments:[{id:'p1',after:payment,before:null}]}}];
 const {overlayLedger}=consistency(current,{queue},['01.18']);
 assert.deepEqual(overlayLedger(current).payments,[payment]); 
});
