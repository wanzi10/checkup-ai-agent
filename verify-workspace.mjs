import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const base=process.env.CHECKUP_TEST_URL||'http://127.0.0.1:18738';
const suffix=Date.now().toString(36), user='ui'+suffix, site='UI机构'+suffix, item='UI项目'+suffix, pack='UI套餐'+suffix, doc='UI规则'+suffix, ticket='UI工单'+suffix;
const browser=await chromium.launch({channel:'msedge',headless:true});
let errors=[];
async function page(){let p=await browser.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base);return p;}
const btn=(p,n)=>p.getByRole('button',{name:n,exact:true});
const label=(p,n)=>p.getByLabel(n,{exact:true});
async function login(p,u,pwd='demo2026'){await label(p,'用户名').fill(u);await label(p,'密码').fill(pwd);await btn(p,'登录').click();await p.getByRole('button',{name:'退出 '+u}).waitFor();await p.locator('section article').first().waitFor();}
async function saved(p,n){await btn(p,n).click();await p.getByRole('status').filter({hasText:'已保存'}).waitFor();}
try {
 const admin=await page();await login(admin,'admin');await admin.getByLabel('显示验收测试数据').check();
 await btn(admin,'运营工作台').click();
 await label(admin,'机构名称').fill(site);await label(admin,'地址').fill('虚构验收地址');await saved(admin,'保存机构');
 await admin.getByText(site+' · 虚构验收地址').waitFor();await admin.getByLabel('显示验收测试数据').uncheck();await admin.getByText(site+' · 虚构验收地址').waitFor({state:'hidden'});await admin.getByLabel('显示验收测试数据').check();await admin.getByText(site+' · 虚构验收地址').waitFor();
 await btn(admin,'体检项目').click();
 await label(admin,'项目名称').fill(item);await label(admin,'服务说明').fill('虚构测试项目');await saved(admin,'保存项目');
 await btn(admin,'套餐促销').click();await label(admin,'套餐名称').fill(pack);await label(admin,'用途说明').fill('浏览器验收');
 await label(admin,'原价（分）').fill('12000');await label(admin,'立减（分）').fill('2000');await label(admin,item).check();await saved(admin,'保存套餐');
 await btn(admin,'发布时段').click();await admin.locator('form select').nth(0).selectOption({label:site});await admin.locator('form select').nth(1).selectOption({label:pack});
 await label(admin,'日期').fill(new Date(Date.now()+12*86400000).toISOString().slice(0,10));await label(admin,'时间').fill('11:00');await label(admin,'总名额').fill('3');await saved(admin,'发布');
 await btn(admin,'知识库').click();await label(admin,'标题').fill(doc);await label(admin,'正文').fill('这是虚构测试规则：到店请带预约凭证。');await saved(admin,'发布新版本');
 const member=await page();await label(member,'用户名').fill(user);await label(member,'密码').fill('demoTest2026');await btn(member,'注册会员').click();await member.getByRole('status').filter({hasText:'会员注册成功'}).waitFor();
 await login(member,user,'demoTest2026');
 const card=member.locator('article').filter({has:member.getByRole('heading',{name:pack,exact:true})});await card.getByText('剩余 3 / 3 个名额').waitFor();await btn(card,'预约此时段').click();await card.getByText('剩余 2 / 3 个名额').waitFor();
 await btn(member,'我的预约').click();let order=member.locator('article').filter({has:member.getByRole('heading',{name:pack,exact:true})});await btn(order,'模拟支付').click();await order.getByText(/已支付/).waitFor();
 await btn(member,'消息中心').click();await label(member,'人工客服').fill(ticket);await btn(member,'提交工单').click();await member.getByText(ticket,{exact:true}).waitFor();
 await admin.reload();await admin.getByLabel('显示验收测试数据').check();await btn(admin,'运营工作台').click();await btn(admin,'客服').click();const row=admin.locator('article').filter({has:admin.getByText(ticket,{exact:true})});await row.getByPlaceholder('客服答复').fill('UI测试回复');await btn(row,'提交回复').click();await row.getByText('UI测试回复',{exact:true}).waitFor();
 await member.reload();await btn(member,'消息中心').click();await member.getByText('UI测试回复',{exact:true}).waitFor();await btn(member,'预约助手').click();await member.getByPlaceholder('怎么取消预约？').fill('我的订单');await btn(member,'查询').click();await member.getByText(/订单 #.*UI套餐/).waitFor();
 // Return the test reservation capacity, without touching any preexisting record.
 await btn(member,'我的预约').click();await btn(order,'取消预约').click();await order.getByText(/已模拟退款/).waitFor();await btn(member,'可约时段').click();await card.getByText('剩余 3 / 3 个名额').waitFor();
 assert.deepEqual(errors,[]);console.log('PASS: admin site, item, package, schedule, document; member sign-up, booking, payment, support, assistant, refund and capacity recovery.');
} finally{await browser.close();}

