import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';

const base=process.env.CHECKUP_TEST_URL||'http://127.0.0.1:18738';
const suffix=randomBytes(4).toString('hex'), taskPass='auditTest2026';
const fixtureSite='UI机构'+suffix, fixtureItem='UI项目'+suffix, fixturePack='UI套餐'+suffix;
const evalUser='eval'+suffix+'01', creatorUser='ui'+suffix;
const fixture=/^(?:UI(?:机构|项目|套餐|规则|工单)|边界(?:机构[AB]?|套餐)|验收套餐)[a-z0-9]{8}$/i;

async function call(cookie,path,method='GET',body,raw=false){
 const response=await fetch(base+'/api'+path,{method,headers:{Cookie:cookie||'','Content-Type':'application/json'},body:body===undefined?undefined:raw?body:JSON.stringify(body)});
 const text=await response.text();
 let data;try{data=text?JSON.parse(text):null}catch{data=text}
 return {status:response.status,cookie:response.headers.get('set-cookie')?.split(';')[0],data};
}
async function ok(cookie,path,method,body){
 const r=await call(cookie,path,method,body);
 assert.equal(r.status,200,path+' '+JSON.stringify(r.data));return r.data;
}
async function login(user,password){
 const r=await call('','/login','POST',{user,password});
 assert.equal(r.status,200,'login '+user);return r.cookie;
}
async function mcp(cookie,name){
 const r=await ok(cookie,'/mcp','POST',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:{}}});
 return JSON.parse(r.result.content[0].text);
}
async function slotNow(cookie,id){
 const row=(await ok(cookie,'/slots')).find(s=>s.id===id);
 assert.ok(row,'admin fixture slot visible');
 return {capacity:row.capacity,booked:row.booked};
}
const admin=await login('admin',process.env.CHECKUP_TEST_ADMIN_PASSWORD||'demo2026');
const ordinary=await login('member1',process.env.CHECKUP_TEST_MEMBER_PASSWORD||'demo2026');
for(const user of [evalUser,creatorUser])await ok('','/register','POST',{user,password:taskPass});
const evaluator=await login(evalUser,taskPass),creator=await login(creatorUser,taskPass);
await ok(admin,'/admin/sites','POST',{name:fixtureSite,address:'自动验收虚构地址'});
await ok(admin,'/admin/items','POST',{name:fixtureItem,description:'自动验收虚构项目'});
const initial=await ok(admin,'/catalog');
const site=initial.sites.find(x=>x.name===fixtureSite).id;
const item=initial.items.find(x=>x.name===fixtureItem).id;
await ok(admin,'/admin/packages','POST',{name:fixturePack,description:'API硬化用合成套餐',price:10000,discount:0,items:[item]});
await ok(admin,'/admin/slots','POST',{name:fixturePack,site,day:new Date(Date.now()+14*86400000).toISOString().slice(0,10),time:'10:30',capacity:3});
const slot=(await ok(admin,'/slots')).find(x=>x.package_name===fixturePack);
assert.ok(slot);
const path='/slots/'+slot.id+'/capacity';
const before=await slotNow(admin,slot.id);
assert.deepEqual(before,{capacity:3,booked:0});

for(const body of [{},{capacity:null},{capacity:''},{capacity:'2'},{capacity:1.9},{capacity:2.0e-1},{capacity:true},{capacity:[]},{capacity:{}},{capacity:2147483648},{capacity:-1},{capacity:1000},[],null]){
 const r=await call(admin,path,'PUT',body);
 assert.equal(r.status,400,'invalid capacity '+JSON.stringify(body)+' -> '+JSON.stringify(r.data));
 assert.equal(typeof r.data.message,'string');
 assert.deepEqual(await slotNow(admin,slot.id),before,'invalid capacity modified slot');
}
for(const raw of ['{"capacity":', '{"capacity":2.0}', '{"capacity":2e0}']){
 const r=await call(admin,path,'PUT',raw,true);
 assert.equal(r.status,400,raw+' '+JSON.stringify(r.data));
 assert.deepEqual(await slotNow(admin,slot.id),before,raw+' mutated slot');
}
try {
 await ok(admin,path,'PUT',{capacity:0}); // Explicit zero remains valid by design.
 assert.deepEqual(await slotNow(admin,slot.id),{capacity:0,booked:0});
 await ok(admin,path,'PUT',{capacity:5});
 assert.deepEqual(await slotNow(admin,slot.id),{capacity:5,booked:0});
 const forbidden=await call(ordinary,path,'PUT',{capacity:2});
 assert.equal(forbidden.status,403);
 assert.deepEqual(await slotNow(admin,slot.id),{capacity:5,booked:0});
}finally{
 await ok(admin,path,'PUT',{capacity:3});
}
for(const badId of ['abc','1.9','9223372036854775808']){
 for(const [cookie,p,m,b] of [
  [ordinary,'/slots/'+badId+'/book','POST'],
  [ordinary,'/orders/'+badId+'/cancel','POST'],
  [admin,'/slots/'+badId+'/capacity','PUT',{capacity:2}]
 ]){
  const r=await call(cookie,p,m,b);
  assert.equal(r.status,400,p+' '+JSON.stringify(r.data));
  assert.equal(r.data.message,'路径参数格式不正确');
 }
}
for(const cookie of [ordinary,evaluator]){
 const catalog=await ok(cookie,'/catalog'),slots=await ok(cookie,'/slots');
 assert.ok(catalog.packs.some(p=>p.name==='基础体检'));
 for(const rows of [catalog.sites,catalog.items,catalog.packs,slots])
  assert.ok(!rows.some(r=>[r.name,r.package_name,r.site_name].some(x=>fixture.test(String(x||'')))),'fixture REST leak');
 for(const pack of catalog.packs)assert.ok(!pack.items?.some(x=>fixture.test(String(x.name||''))),'nested fixture REST leak');
 for(const [key,tool] of [['sites','sites'],['items','items'],['packs','packages']])
  assert.deepEqual(await mcp(cookie,tool),catalog[key],key+' REST and MCP diverge');
 assert.deepEqual(await mcp(cookie,'slots'),slots,'slots REST and MCP diverge');
}
for(const cookie of [admin,creator]){
 const catalog=await ok(cookie,'/catalog'), slots=await ok(cookie,'/slots');
 assert.ok(catalog.sites.some(x=>x.name===fixtureSite));
 assert.ok(catalog.items.some(x=>x.name===fixtureItem));
 const pack=catalog.packs.find(x=>x.name===fixturePack);
 assert.ok(pack?.items.some(x=>x.name===fixtureItem),'fixture nested relation missing');
 assert.ok(slots.some(x=>x.id===slot.id),'fixture creator/admin slot hidden');
}
console.log('PASS: strict capacity JSON + immutable failures + explicit 0; path mismatch 400; ordinary/eval REST+MCP fixture consistency; admin/creator visibility.');
