import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:18735');await page.locator('input[type=password]').fill('demo2026');await page.getByRole('button',{name:'登录',exact:true}).click();
 const card=page.locator('article').filter({has:page.getByRole('button',{name:'预约此时段'})}).first();
 await card.getByRole('button').click();await page.getByText('预约成功，可在「我的预约」查看').waitFor();
 await page.getByRole('button',{name:'我的预约',exact:true}).click();await page.getByRole('button',{name:'取消预约'}).first().click();await page.getByText('预约已取消，名额已释放').waitFor();
 await page.reload();await page.getByRole('button',{name:'我的预约',exact:true}).click();await page.getByText(/已取消/).first().waitFor();
 await page.getByRole('button',{name:'预约助手',exact:true}).click();await page.getByPlaceholder('怎么取消预约？').fill('我的预约');await page.getByRole('button',{name:'查询',exact:true}).click();await page.getByText('业务工具').waitFor();
 assert.deepEqual(errors,[]);console.log('PASS: Edge login, booking, cancellation, reload and assistant');
}finally{await browser.close()}

