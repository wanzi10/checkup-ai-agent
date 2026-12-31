import assert from 'node:assert/strict';
const base=process.env.CHECKUP_TEST_URL??'http://127.0.0.1:18735';
async function client(user){
 const login=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user,password:'demo2026'})});
 assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 return async(path,method='GET',body)=>{const res=await fetch(base+'/api'+path,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const text=await res.text();return {status:res.status,data:text?JSON.parse(text):null}};
}
const [a,b,admin]=await Promise.all(['member1','member2','admin'].map(client));
assert.equal((await fetch(base+'/api/orders')).status,401);
const s=(await admin('/slots')).data.find(s=>s.booked===0 && s.capacity>0);
assert.ok(s,'Need an empty future slot');
const caps='/slots/'+s.id+'/capacity', book='/slots/'+s.id+'/book';
let winner,id;
try{
 assert.equal((await a(caps,'PUT',{capacity:1})).status,403);
 assert.equal((await admin(caps,'PUT',{capacity:1})).status,200);
 const results=await Promise.all([a(book,'POST'),b(book,'POST')]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 winner=results[0].status===200?a:b;
 const other=winner===a?b:a;
 const order=(await winner('/orders')).data.find(o=>o.active && o.slot_id===s.id);id=order.id;
 assert.equal((await other('/orders')).data.some(o=>o.id===id),false);
 assert.equal((await other('/orders/'+id+'/cancel','POST')).status,409);
 assert.equal((await admin(caps,'PUT',{capacity:0})).status,409);
 assert.equal((await admin(caps,'PUT',{capacity:2})).status,200);
 assert.equal((await winner(book,'POST')).status,409);
 assert.equal((await admin('/slots')).data.find(row=>row.id===s.id).booked,1);
 assert.ok((await winner('/assistant','POST',{question:'我的预约'})).data.answer.includes('#'+id+' '));
 assert.equal((await winner('/orders/'+id+'/cancel','POST')).status,200);
 assert.equal((await winner('/orders/'+id+'/cancel','POST')).status,409);
 assert.equal((await admin('/slots')).data.find(row=>row.id===s.id).booked,0);
 console.log('PASS: final slot 200/409, duplicate rollback, identity isolation, cancellation and capacity recovery. slot='+s.id+', order='+id);
}finally{if(winner && id)await winner('/orders/'+id+'/cancel','POST');await admin(caps,'PUT',{capacity:s.capacity})}
const known=(await a('/assistant','POST',{question:'怎么取消预约？'})).data;
assert.ok(known.sources.some(s=>s.title==='取消预约'));console.log('Knowledge response:',known);
assert.equal((await a('/assistant','POST',{question:'附近哪里可以停车？'})).data.sources.length,0);
assert.equal((await a('/assistant','POST',{question:'请诊断我的体检报告'})).data.mode,'服务范围');

