import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'

// Mock-only browser acceptance. Every browser request is intercepted before navigation.
const origin=new URL(process.env.EXE_LOCAL_BILLING_ORIGIN??'')
assert.equal(origin.hostname,'127.0.0.1');assert.equal(origin.protocol,'http:')
assert.equal(process.env.NODE_ENV,'test');assert.equal(process.env.EXE_ENV,'local-billing-test')
const {chromium}=await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE??'node_modules/playwright/index.mjs')).href)
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
const phase=process.argv[2]??'owned',errors=[],blocked=[]
const evidence=process.env.EXE_PAYMENT_EVIDENCE
if(evidence)await mkdir(evidence,{recursive:true})
try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844},{width:320,height:740}]){
    const context=await browser.newContext({viewport,serviceWorkers:'block',isMobile:viewport.width<600,hasTouch:viewport.width<600})
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url())
      if(url.origin==='https://billing.example.test'){
        const headers={...req.headers()};delete headers.host;delete headers['content-length']
        const response=await fetch(origin.origin+url.pathname+url.search,{method:req.method(),headers,...(req.postData()?{body:req.postData()}:{}),redirect:'manual'})
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})
      }
      if(url.origin==='https://whafkpoyjevhicmsfwtr.supabase.co'&&url.pathname==='/auth/v1/token'&&req.method()==='POST'){
        const response=await fetch(origin.origin+'/qa/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:req.postData()})
        return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()})
      }
      if(url.origin==='https://whafkpoyjevhicmsfwtr.supabase.co'&&url.pathname==='/auth/v1/logout')return route.fulfill({status:204,body:''})
      blocked.push(url.origin+url.pathname);return route.abort('blockedbyclient')
    })
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.name+': '+e.message))
    const login=async(email='buyer@example.test')=>{
      await page.locator('#email').fill(email);await page.locator('#password').fill('synthetic-only-no-real-password');await page.locator('#signin').click()
      await page.locator('#purchase').waitFor({state:'visible'})
      await page.waitForFunction(()=>!document.querySelector('#check').disabled)
    }
    await page.goto('https://billing.example.test/billing/');await login()
    if(phase==='create'){
      await page.waitForFunction(()=>['Chưa sở hữu Premium','Đang chờ xác nhận'].includes(document.querySelector('#status').textContent))
      if(await page.locator('#status').textContent()==='Chưa sở hữu Premium')await page.locator('#buy').dblclick()
    }
    const expected=phase==='owned'?'Đã sở hữu Premium Lifetime':'Đang chờ xác nhận'
    await page.waitForFunction(value=>document.querySelector('#status').textContent===value,expected)
    assert.match(await page.locator('#environment').textContent(),/TEST PAYMENT/)
    assert.equal(await page.locator('#buy').isDisabled(),true)
    if(phase!=='owned'){
      assert.match(await page.locator('#checkout').getAttribute('href'),/^https:\/\/pay.payos.vn\/web\//)
      await page.locator('#check').click();await page.waitForFunction(()=>!document.querySelector('#check').disabled)
      assert.equal(await page.locator('#status').textContent(),expected)
    }else assert.equal(await page.locator('#checkout').isVisible(),false)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
    for(const id of ['buy','check','logout'])assert.ok((await page.locator('#'+id).boundingBox()).height>=48)
    if(evidence)await page.screenshot({path:join(evidence,`checkout-${phase}-${viewport.width}.png`),fullPage:true})
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>/billing|auth/i.test(k))),false,'no Billing tokens persisted in Web storage')
    await page.reload();await page.locator('#login').waitFor({state:'visible'});await login()
    await page.waitForFunction(value=>document.querySelector('#status').textContent===value,expected)
    await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'})
    await login('outside@example.test')
    try{await page.waitForFunction(()=>document.querySelector('#status').textContent==='Chưa sở hữu Premium',undefined,{timeout:10000})}
    catch{throw Error('ACCOUNT_SWITCH_UI_FAILED '+JSON.stringify({phase:await page.locator('#status').textContent(),message:await page.locator('#message').textContent(),errors,blocked}))}
    assert.equal(await page.locator('#buy').isDisabled(),true);assert.equal(await page.locator('#checkout').isVisible(),false)
    await context.close()
  }
  assert.deepEqual(errors,[])
  // The Supabase logout endpoint may be blocked after local sign-out; never allow egress.
  assert.ok(blocked.every(x=>x==='https://whafkpoyjevhicmsfwtr.supabase.co/auth/v1/logout'))
  console.log('PAYMENT_BROWSER_PASS '+JSON.stringify({phase,viewports:3,externalEgress:0,runtimeErrors:errors.length}))
}finally{await browser.close()}
