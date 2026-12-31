import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const base=process.env.CHECKUP_TEST_URL||'http://127.0.0.1:18738';
const fixture=/^(?:UI(?:机构|项目|套餐|规则|工单)|边界(?:机构[AB]?|套餐)|验收套餐)[a-z0-9]{8}$/i;
const browser=await chromium.launch({channel:'msedge',headless:true});
const errors=[];
async function login(name,password='demo2026',viewport){
 const p=await browser.newPage(viewport?{viewport}:{});
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base);
 await p.getByLabel('用户名',{exact:true}).fill(name);
 await p.getByLabel('密码',{exact:true}).fill(password);
 await p.getByRole('button',{name:'登录',exact:true}).click();
 await p.getByRole('button',{name:'退出 '+name,exact:true}).waitFor();
 await p.locator('section article').first().waitFor();
 return p;
}
const btn=(p,n)=>p.getByRole('button',{name:n,exact:true});
try{
 const admin=await login('admin');
 await btn(admin,'运营工作台').click();await btn(admin,'套餐促销').click();
 await admin.locator('.admin-row strong').first().waitFor();
 const normal=await admin.locator('.admin-row strong').allTextContents();
 assert.ok(normal.includes('基础体检'));assert.ok(!normal.some(x=>fixture.test(x)));
 const toggle=admin.getByLabel('显示验收测试数据',{exact:true});
 assert.equal(await toggle.isChecked(),false);
 await toggle.check();
 const expanded=await admin.locator('.admin-row strong').allTextContents();
 assert.ok(expanded.length>=normal.length);
 if(expanded.length>normal.length)assert.ok(expanded.some(x=>fixture.test(x)));
 await toggle.uncheck();
 assert.deepEqual(await admin.locator('.admin-row strong').allTextContents(),normal);
 await btn(admin,'知识库').click();
 await admin.locator('article strong').first().waitFor();
 const docs=await admin.locator('article strong').allTextContents();
 assert.ok(docs.some(x=>x.includes('取消预约')));assert.ok(!docs.some(x=>/^UI规则[a-z0-9]{8}/i.test(x)));
 const member=await login('member1');
 await btn(member,'套餐与机构').click();
 const titles=await member.locator('article h2').allTextContents();
 assert.ok(titles.includes('基础体检'));assert.ok(titles.includes('青禾体检中心'));assert.ok(!titles.some(x=>fixture.test(x)));
 const result=await member.evaluate(async()=>{const out={};for(let name of ['packages','knowledge','slots']){
  const r=await fetch('/api/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:{}}})});
  const j=await r.json();out[name]=JSON.parse(j.result.content[0].text)
 }return out});
 for(const [k,rows] of Object.entries(result))assert.ok(!rows.some(r=>[r.name,r.title,r.package_name,r.site_name].some(x=>fixture.test(String(x||'')))),k);
 const favicon=await fetch(base+'/favicon.ico');
 assert.equal(favicon.status,200,'favicon must resolve');
 assert.ok((await favicon.arrayBuffer()).byteLength>0,'favicon is nonempty');
 const evalUser='eval'+Date.now().toString(36).slice(-8).padStart(8,'0')+'1', evalPassword='auditTest2026';
 const created=await fetch(base+'/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user:evalUser,password:evalPassword})});
 assert.equal(created.status,200,'eval fixture registration');
 const evaluator=await login(evalUser,evalPassword,{width:390,height:844});
 await btn(evaluator,'套餐与机构').click();
 const evalTitles=await evaluator.locator('article h2').allTextContents();
 assert.deepEqual(evalTitles,titles,'evaluation UI should match normal account');
 assert.ok(await evaluator.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'mobile evaluator horizontal overflow');
 await admin.setViewportSize({width:390,height:844});
 assert.ok(await admin.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'mobile admin horizontal overflow');
 console.log('PASS: eval UI uses normal catalog, mobile member/admin layouts fit, favicon 200.');
 assert.deepEqual(errors,[]);
 console.log('PASS: clean catalog/knowledge, reversible test-data toggle, normal member UI and MCP exclude validation records.');
 console.log('Visible packages:',normal.length,'including fixtures:',expanded.length);
}finally{await browser.close();}

