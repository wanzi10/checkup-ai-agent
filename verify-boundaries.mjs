import assert from 'node:assert/strict';
const base=process.env.CHECKUP_TEST_URL||'http://127.0.0.1:18738';
const suffix=Date.now().toString(36), one='edgeA'+suffix,two='edgeB'+suffix,pass='demoTest2026', siteA='边界机构A'+suffix,siteB='边界机构B'+suffix,name='边界套餐'+suffix;
async function call(cookie,path,method='GET',body){const r=await fetch(base+'/api'+path,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},body:body==null?undefined:JSON.stringify(body)});let text=await r.text();let data;try{data=text?JSON.parse(text):null}catch{data=text}return {status:r.status,cookie:r.headers.get('set-cookie')?.split(';')[0],data}}
const ok=async(c,p,m,b)=>{let r=await call(c,p,m,b);assert.equal(r.status,200,p+' '+JSON.stringify(r.data));return r.data};
async function login(u,p){const r=await call('','/login','POST',{user:u,password:p});assert.equal(r.status,200);return r.cookie;}
async function chat(c,question){let r=await call(c,'/agent/chat','POST',{question});assert.equal(r.status,200);let frames=r.data.split('\n\n').filter(Boolean).map(x=>JSON.parse(x.slice(5)));assert.ok(frames.at(-1).done,JSON.stringify(frames));return {meta:frames[0].meta,text:frames.map(f=>f.replace||f.delta||'').join('')}}
let admin=await login('admin',process.env.CHECKUP_TEST_ADMIN_PASSWORD||'demo2026');
for(let u of [one,two])await ok('','/register','POST',{user:u,password:pass});
let a=await login(one,pass),b=await login(two,pass);
for(let name of [siteA,siteB])await ok(admin,'/admin/sites','POST',{name,address:'虚构验收地址'});
let catalog=await ok(a,'/catalog'), ids=[siteA,siteB].map(n=>catalog.sites.find(s=>s.name===n).id);
await ok(admin,'/admin/packages','POST',{name,description:'边界验收',price:12000,discount:2000,items:[catalog.items[0].id]});
const day=new Date(Date.now()+20*86400000).toISOString().slice(0,10);
for(let site of ids)await ok(admin,'/admin/slots','POST',{name,site,day,time:'10:30',capacity:1});
let slots=(await ok(admin,'/slots')).filter(s=>s.package_name===name);assert.equal(slots.length,2);
let [s,t]=[siteA,siteB].map(n=>slots.find(s=>s.site_name===n));
assert.equal((await call(admin,'/admin/slots','POST',{name,site:ids[0],day,time:'10:30',capacity:1})).status,409);
let results=await Promise.all([call(a,'/slots/'+s.id+'/book','POST'),call(b,'/slots/'+s.id+'/book','POST')]);assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);let winner=results[0].status===200?a:b,other=winner===a?b:a;
let [old]=await ok(winner,'/orders');assert.equal(old.amount_cents,10000);
assert.equal((await ok(other,'/orders')).length,0);assert.equal((await call(other,'/orders/'+old.id+'/cancel','POST')).status,409);
assert.ok(!(await chat(other,'我的订单')).text.includes('#'+old.id+' ·'));
await ok(admin,'/admin/packages','POST',{name,description:'零金额',price:500,discount:500,items:[catalog.items[0].id]});
assert.equal((await ok(winner,'/orders'))[0].amount_cents,10000);
await ok(other,'/slots/'+t.id+'/book','POST');let [free]=await ok(other,'/orders');assert.equal(free.amount_cents,0);assert.equal(free.status,'PAID');assert.equal(free.channel,'FREE');
let proposal=(await chat(winner,'改期 '+old.id+' 到 '+t.id)).meta.proposal;assert.equal((await call(other,'/agent/confirm','POST',{token:proposal.token})).status,409);
assert.equal((await call(winner,'/agent/confirm','POST',{token:proposal.token})).status,409);
assert.equal((await ok(winner,'/orders'))[0].active,1);
assert.equal((await ok(winner,'/slots')).find(x=>x.id===s.id).booked,1);
await ok(other,'/orders/'+free.id+'/cancel','POST');assert.equal((await ok(other,'/orders'))[0].status,'CANCELLED');
await ok(winner,'/orders/'+old.id+'/cancel','POST');
const recommendation=await chat(a,'推荐预算100元以内的套餐');assert.ok(recommendation.meta.choices.every(x=>x.price_cents-x.discount_cents<=10000));let more=await chat(a,'50元以内');assert.ok(more.meta.choices.every(x=>x.price_cents-x.discount_cents<=5000));
await ok(admin,'/admin/members','POST',{username:one,tier:'普通',enabled:false});assert.equal((await call(a,'/orders')).status,401);
console.log('PASS: multi-site scheduling, duplicate slot rejection, race, account isolation, price snapshot, zero-charge settlement, token isolation, reschedule rollback, recommendation follow-up, disabled session.');

