// Production bundle + real service worker, local browser only, fake key and blocked external DNS.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright')
const base=process.env.WEB_ANALYTICS_QA_URL||'http://127.0.0.1:5179'
assert.equal(new URL(base).hostname,'127.0.0.1')
const output=process.env.WEB_ANALYTICS_QA_OUTPUT
assert.ok(output); await mkdir(output,{recursive:true})
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE,
  args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
const events=[], unexpected=[], errors=[]
try {
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'allow'})
  await context.route('**/*',async route=>{
    const req=route.request(), url=new URL(req.url())
    // Vite preview has no Vercel Insights endpoint (its SPA fallback is HTML).
    // Stub the platform script locally rather than mistaking that for an app error.
    if(url.origin===new URL(base).origin&&url.pathname.startsWith('/_vercel/'))return route.fulfill({status:200,contentType:'application/javascript',body:'/* Local Vercel Analytics mock; no telemetry. */'})
    if(url.origin===new URL(base).origin)return route.continue()
    if(url.hostname==='us.i.posthog.com') {
      if(url.pathname!=='/batch/'||req.method()!=='POST'){unexpected.push(url.pathname);return route.abort()}
      const body=req.postDataJSON();assert.equal(body.api_key,'phc_public_local_test_only')
      events.push(...body.batch)
      return route.fulfill({status:200,contentType:'application/json',body:'{"status":1}',headers:{'Access-Control-Allow-Origin':'*'}})
    }
    return route.abort()
  })
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base)
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('exe:web:analytics:v1'))?.consent==='enabled')
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null)
  await page.waitForTimeout(1500)
  assert.equal(events.filter(e=>e.event==='app_open').length,1)
  assert.ok((await page.evaluate(()=>caches.keys())).includes('playboard-v2'))
  const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('exe:web:analytics:v1')))
  await page.reload();await page.waitForTimeout(1500)
  assert.equal(events.filter(e=>e.event==='app_open').length,1,'PWA cached reload does not duplicate opening')
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('exe:web:analytics:v1')).anonymousId),before.anonymousId)
  await page.getByRole('button',{name:'Mở Cài Đặt',exact:true}).first().click()
  const toggle=page.getByRole('switch',{name:'Thống kê gameplay ẩn danh'})
  assert.equal(await toggle.getAttribute('aria-checked'),'true');await toggle.click()
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('exe:web:analytics:v1')).consent==='disabled')
  const count=events.length;await page.reload()
  await page.getByRole('button',{name:'Mở Cài Đặt',exact:true}).first().click()
  assert.equal(await page.getByRole('switch',{name:'Thống kê gameplay ẩn danh'}).getAttribute('aria-checked'),'false')
  await page.waitForTimeout(16000)
  assert.equal(events.length,count);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[])
  assert.ok(events.every(e=>e.properties.platform==='web'&&e.properties.test_mode===true))
  await page.screenshot({path:output+'/production-pwa-saved-off.png'})
  const result={status:'PASS',productionBundle:true,serviceWorkerControlled:true,cachedReloadDedupe:true,
    savedOff:true,mockIngestionOnly:true,blockedExternalDNS:true,events:events.map(e=>e.event),errors}
  await writeFile(output+'/PWA_QA.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result))
} finally {await browser.close()}
