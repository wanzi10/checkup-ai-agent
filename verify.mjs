import assert from 'node:assert/strict';
const base=(process.env.CHECKUP_TEST_URL||'http://127.0.0.1:18738').replace(/\/$/,'');
console.log('Legacy API regression target:',base);
const marker=await fetch(base+'/workspace.js');assert.equal(marker.status,200,'v2 required');assert.ok((await marker.text()).includes('clinicWorkspace'),'Refusing legacy/non-v2 target');
const suffix=Date.now().toString(36),pwd='demoTest2026',userA='edgeA'+suffix,userB='edgeB'+suffix,pack='边界套餐'+suffix;
for(const user of [userA,userB]){const r=await fetch(base+'/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user,password:pwd})});assert.equal(r.status,200,'synthetic registration');}
async function client(user){
 const login=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user,password:user==='admin'?(process.env.CHECKUP_TEST_ADMIN_PASSWORD||'demo2026'):pwd})});
 assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 return async(path,method='GET',body)=>{const res=await fetch(base+'/api'+path,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const text=await res.text();return {status:res.status,data:text?JSON.parse(text):null}};
}
const [a,b,admin]=await Promise.all([userA,userB,'admin'].map(client));
assert.equal((await fetch(base+'/api/orders')).status,401);
const catalog=(await admin('/catalog')).data;
assert.equal((await admin('/admin/packages','POST',{name:pack,description:'旧接口回归验收专用套餐',price:9000,discount:0,items:[catalog.items[0].id]})).status,200);
const date=new Date(Date.now()+16*86400000).toISOString().slice(0,10);
assert.equal((await admin('/admin/slots','POST',{name:pack,site:catalog.sites[0].id,day:date,time:'10:30',capacity:2})).status,200);
const s=(await admin('/slots')).data.find(s=>s.package_name===pack&&s.booked===0&&s.capacity>0);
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

