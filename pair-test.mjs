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
