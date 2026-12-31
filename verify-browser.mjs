import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const base=(process.env.CHECKUP_TEST_URL||'http://127.0.0.1:18738').replace(/\/$/,'');
console.log('Browser smoke target:',base);
const marker=await fetch(base+'/workspace.js');
assert.equal(marker.status,200,'v2 workspace.js required');
assert.ok((await marker.text()).includes('clinicWorkspace'),'Refusing legacy/non-v2 target');
const stamp=Date.now().toString(36), user='ui'+stamp, pack='UI套餐'+stamp, pwd='demoTest2026';
async function call(cookie,path,method='GET',body){
 const r=await fetch(base+'/api'+path,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 const raw=await r.text();
 assert.equal(r.status,200,path+': '+raw);
 return {r,data:raw?JSON.parse(raw):null};
}
const login=await call('','/login','POST',{user:'admin',password:process.env.CHECKUP_TEST_ADMIN_PASSWORD||'demo2026'});
const admin=login.r.headers.get('set-cookie').split(';')[0];
const {data:catalog}=await call(admin,'/catalog');
await call(admin,'/admin/packages','POST',{name:pack,description:'浏览器冒烟验收专用套餐',price:9000,discount:0,items:[catalog.items[0].id]});
const day=new Date(Date.now()+14*86400000).toISOString().slice(0,10);
await call(admin,'/admin/slots','POST',{name:pack,site:catalog.sites[0].id,day,time:'10:00',capacity:2});
const browser=await chromium.launch({channel:'msedge',headless:true});
const btn=(p,n)=>p.getByRole('button',{name:n,exact:true});
try{
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);
 assert.equal(new URL(page.url()).origin,new URL(base).origin);
 await page.getByLabel('用户名',{exact:true}).fill(user);
 await page.getByLabel('密码',{exact:true}).fill(pwd);
 await btn(page,'注册会员').click();await page.getByRole('status').filter({hasText:'会员注册成功'}).waitFor();
 await btn(page,'登录').click();await btn(page,'退出 '+user).waitFor();
 const card=page.locator('article').filter({has:page.getByRole('heading',{name:pack,exact:true})});
 await card.getByText('剩余 2 / 2 个名额').waitFor();
 await btn(card,'预约此时段').click();
 await card.getByText('剩余 1 / 2 个名额').waitFor();
 await btn(page,'我的预约').click();
 const order=page.locator('article').filter({has:page.getByRole('heading',{name:pack,exact:true})});
 await btn(order,'取消预约').click();await order.getByText('已取消',{exact:true}).waitFor();
 await page.reload();await btn(page,'退出 '+user).waitFor();
 await btn(page,'我的预约').click();await order.getByText('已取消',{exact:true}).waitFor();
 await btn(page,'可约时段').click();await card.getByText('剩余 2 / 2 个名额').waitFor();
 await btn(page,'预约助手').click();
 await page.getByPlaceholder('怎么取消预约？').fill('我的预约');await btn(page,'查询').click();
 await page.locator('.chat-card .pre').filter({hasText:/订单 #.*UI套餐/}).waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS: v2 Edge registration, login, synthetic booking, cancellation, reload, capacity recovery and assistant.');
}finally{await browser.close()}
