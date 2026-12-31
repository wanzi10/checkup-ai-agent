import assert from 'node:assert/strict';
const base=(process.env.CHECKUP_TEST_URL||'http://127.0.0.1:18738').replace(/\/$/,'');
console.log('Clinic verification target:',base);
const marker=await fetch(base+'/workspace.js');assert.equal(marker.status,200,'v2 required');assert.ok((await marker.text()).includes('clinicWorkspace'),'Refusing legacy/non-v2 target');
const suffix=Date.now().toString(36),username='trial'+suffix;
async function call(cookie,path,method='GET',body){let r=await fetch(base+'/api'+path,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});let t=await r.text();return {r,data:t?JSON.parse(t):null}}
async function login(user,password){const {r}=await call('','/login','POST',{user,password});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0]}
async function ok(cookie,path,method,body){const {r,data}=await call(cookie,path,method,body);assert.equal(r.status,200,path+JSON.stringify(data));return data}
const pwd='demoTest2026';
await ok('','/register','POST',{user:username,password:pwd});
const member=await login(username,pwd), admin=await login('admin',process.env.CHECKUP_TEST_ADMIN_PASSWORD||'demo2026');
assert.equal((await call(member,'/desk')).r.status,403);
await ok(admin,'/admin/members','POST',{username,tier:'优享',enabled:true});
let catalog=await ok(member,'/catalog');let name='验收套餐'+suffix;
await ok(admin,'/admin/packages','POST',{name,description:'回归用套餐',price:12000,discount:2000,items:[catalog.items[0].id]});
let date=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
await ok(admin,'/admin/slots','POST',{name,site:catalog.sites[0].id,day:date,time:'13:30',capacity:2});
let slot=(await ok(member,'/slots')).find(s=>s.package_name===name);
await ok(member,'/slots/'+slot.id+'/book','POST');
let [o]=await ok(member,'/orders');assert.equal(o.amount_cents,9000);assert.equal(o.status,'UNPAID');
await ok(member,'/orders/'+o.id+'/pay','POST');await ok(member,'/orders/'+o.id+'/pay','POST');
await ok(member,'/orders/'+o.id+'/cancel','POST');
assert.equal((await ok(member,'/orders'))[0].status,'REFUNDED');
await ok(member,'/slots/'+slot.id+'/book','POST');[o]=await ok(member,'/orders');await ok(member,'/orders/'+o.id+'/pay','POST');
await ok(admin,'/admin/reports/'+o.id,'POST',{text:'演示报告已交付'});
assert.equal((await ok(member,'/orders'))[0].report,'演示报告已交付');
assert.equal((await call(member,'/orders/'+o.id+'/cancel','POST')).r.status,409);
await ok(member,'/tickets','POST',{text:'人工回访'+suffix});const [ticket]=(await ok(member,'/inbox')).tickets;
await ok(admin,'/admin/tickets/'+ticket.id,'POST',{text:'已登记'});assert.equal((await ok(member,'/inbox')).tickets[0].reply,'已登记');
async function chat(q){const res=await fetch(base+'/api/agent/chat',{method:'POST',headers:{Cookie:member,'Content-Type':'application/json'},body:JSON.stringify({question:q})});const frames=(await res.text()).split('\n\n').filter(Boolean).map(s=>JSON.parse(s.slice(5)));assert.ok(frames.at(-1).done,JSON.stringify(frames));return {meta:frames[0].meta,text:frames.map(f=>f.replace||f.delta||'').join(''),fallback:frames.some(f=>f.replace)}}
assert.ok((await chat('我的订单')).text.includes('#'+o.id));
assert.equal((await chat('推荐预算100元以内的套餐')).meta.choices.every(p=>(p.price_cents-p.discount_cents)<=10000),true);
await ok(admin,'/admin/slots','POST',{name,site:catalog.sites[0].id,day:date,time:'14:30',capacity:2});
let other=(await ok(member,'/slots')).find(s=>s.package_name===name&&s.id!==slot.id&&s.booked<s.capacity);assert.ok(other,'Second synthetic slot required');
let proposal=(await chat('预约时段 '+other.id)).meta.proposal;
await ok(member,'/agent/confirm','POST',{token:proposal.token});assert.equal((await call(member,'/agent/confirm','POST',{token:proposal.token})).r.status,409);
let entry=(await ok(member,'/orders')).find(r=>r.slot_id===other.id && r.active);
proposal=(await chat('取消预约 '+entry.id)).meta.proposal;await ok(member,'/agent/confirm','POST',{token:proposal.token});
const known=await chat('如何取消预约？');assert.ok(known.meta.sources.some(s=>s.title==='取消预约'));assert.ok(known.text);console.log('Model:',known.meta.mode,'fallback:',known.fallback);
assert.equal((await chat('附近哪里可以滑雪？')).meta.sources.length,0);
console.log('PASS: account, admin permissions, catalog, perks, payment/refund, report, support, MCP, SSE, RAG and confirmation replay.');

