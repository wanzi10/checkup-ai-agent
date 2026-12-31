import assert from 'node:assert/strict';
const base=process.env.CHECKUP_TEST_URL||'http://127.0.0.1:18738';
const origin=new URL(base).origin;
const fixture=/^(?:UI(?:机构|项目|套餐|规则|工单)|边界(?:机构[AB]?|套餐)|验收套餐)[a-z0-9]{8}$/i;
const user='eval'+Date.now().toString(36).slice(-8).padStart(8,'0')+'1';
const password='demoTest2026';
async function login(user,password){
 const r=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user,password})});
 assert.equal(r.status,200);
 return r.headers.get('set-cookie').split(';')[0];
}
async function mcp(cookie,name,header){
 const r=await fetch(base+'/api/mcp',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json',...(header===undefined?{}:{Origin:header})},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:{}}})});
 return {status:r.status,body:await r.json()};
}
async function rows(cookie,name){
 const {status,body}=await mcp(cookie,name);
 assert.equal(status,200);
 assert.ok(body.result,JSON.stringify(body));
 return JSON.parse(body.result.content[0].text);
}
const registration=await fetch(base+'/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user,password})});
assert.equal(registration.status,200);
const member=await login('member1','demo2026'), evaluator=await login(user,password);
for(const name of ['packages','slots','knowledge','sites','items']){
 const a=await rows(member,name),b=await rows(evaluator,name);
 assert.deepEqual(b,a,name+' evaluator view must match ordinary user');
 assert.ok(!b.some(row=>[row.name,row.title,row.package_name,row.site_name].some(x=>fixture.test(String(x||'')))),name+' fixture should be hidden');
}
console.log('PASS: eval accounts see the same clean catalog and knowledge as ordinary members.');
assert.equal((await mcp(member,'packages',origin)).status,200);
assert.equal((await mcp(member,'packages')).status,200);
const bad=['null','http://[','https://evil.com',origin+'/path',origin+'?query=1',origin+'#fragment',origin.replace('://','://user@'),origin.replace(/^http:/,'https:').replace(/^https:/,origin.startsWith('https:')?'http:':'https:'),origin+', https://evil.com','file://'];
let first;
for(const header of bad){
 const {status,body}=await mcp(member,'packages',header);
 assert.equal(status,403,'forbidden Origin: '+header);
 assert.ok(typeof body.message==='string');
 if(!first)first=body;
 else assert.deepEqual(body,first,'uniform forbidden response');
}
console.log('PASS: malformed, opaque, cross-origin, user-info, path/query/fragment and multi-origin requests return uniform 403.');
