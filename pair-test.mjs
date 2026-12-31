import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const src=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const calculate=new Function('extra','currency',
 src.slice(src.indexOf('const paidFor='),src.indexOf('const memberName='))+
 src.slice(src.indexOf('function settlement(currency)'),src.indexOf('function settlementView()'))+
 'return settlement(currency).plan.map(p=>[+p.from,+p.to,p.amount]);');
function check(entries,expected,currency='TWD'){
 const extra={members:['A','B','C'],bills:[],payments:[]};
 entries.forEach(([from,to,n,paid=0,unit='TWD'],i)=>{
  const id=String(i);
  extra.bills.push({id,currency:unit,payer:String(to),total:n,shares:{[from]:n}});
  if(paid)extra.payments.push({bill:id,from:String(from),amount:paid});
 });
 const original=structuredClone(extra);
 assert.deepEqual(calculate(extra,currency),expected);
 assert.deepEqual(extra,original);
}
test('reciprocal only',()=>check([[0,1,100],[1,0,40]],[[0,1,60]]));
test('equal reverse amounts disappear',()=>check([[0,1,40],[1,0,40]],[]));
test('never bypass a creditor',()=>check([[0,1,100],[1,2,100]],[[0,1,100],[1,2,100]]));
test('preserve a three-way cycle',()=>check([[0,1,100],[1,2,100],[2,0,100]],[[0,1,100],[1,2,100],[2,0,100]]));
test('aggregate after repayments and allow reverse direction',()=>check([[0,1,100,65],[0,1,20,10],[1,0,80,5]],[[1,0,30]]));
test('separate currencies',()=>{
 const bills=[[0,1,100],[1,0,40,0,'JPY']];
 check(bills,[[0,1,100]]);check(bills,[[1,0,40]],'JPY');
});
