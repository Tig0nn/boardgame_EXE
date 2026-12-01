// Local-only browser QA. Ingestion is intercepted; no test event reaches PostHog.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdir,writeFile} from 'node:fs/promises'
import {createMvpMobileGame,createMobileSession} from '../mobile_app/src/game/session.ts'
import {analyticsCommand} from '../tests/helpers/web-analytics-game.ts'
import {saveGameLocally} from '../src/game/saved-game.ts'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright')
const base=process.env.WEB_ANALYTICS_QA_URL||'http://127.0.0.1:5178'
assert.equal(new URL(base).hostname,'127.0.0.1','Never run fixtures against a deployed website')
const output=process.env.WEB_ANALYTICS_QA_OUTPUT
const unconfigured=process.argv.includes('--unconfigured')
const chapter2=process.argv.includes('--chapter2')
assert.ok(output,'Choose a private evidence directory outside Git')
await mkdir(output,{recursive:true})
const browser=await chromium.launch({headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],...(process.env.PLAYWRIGHT_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE}:{})})
const results=[]
let lastPage
try{
  for(const mobile of [false,true]){
    const name=mobile?'iphone-viewport-chromium':'desktop-chromium',events=[],unexpected=[],errors=[]
    let failNetwork=false
    const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,
      userAgent:mobile?'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1':'Mozilla/5.0 Chrome/146.0.0.0 Safari/537.36'})
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url())
      if(url.origin===new URL(base).origin)return route.continue()
      if(url.hostname==='us.i.posthog.com'){
        if(url.pathname!=='/batch/'||req.method()!=='POST'){unexpected.push(url.pathname);return route.abort()}
        if(failNetwork)return route.abort()
        const body=req.postDataJSON();assert.equal(body.api_key,'phc_public_local_test_only')
        events.push(...body.batch)
        return route.fulfill({status:200,contentType:'application/json',body:'{"status":1}',headers:{'Access-Control-Allow-Origin':'*'}})
      }
      return route.abort() // also blocks Vercel, fonts/CDN and all unrelated external egress
    })
    const page=await context.newPage();lastPage=page;page.on('pageerror',error=>errors.push(error.message))
    let runtimeUrl
    page.on('request',request=>{if(new URL(request.url()).pathname==='/src/analytics/runtime.ts')runtimeUrl=request.url()})
    // Use the exact app module URL including Vite's HMR revision, not a second module instance.
    const flush=()=>page.evaluate(async url=>{const {webAnalytics}=await import(url);await webAnalytics.flush();await webAnalytics.flush()},runtimeUrl)
    const activate=async locator=>{
      await locator.waitFor({state:'visible'});await locator.evaluate(e=>e.scrollIntoView({behavior:'instant',block:'nearest'}))
      // Floating controls intentionally never become geometrically stable. Wait
      // for real hit-testing/closing backdrops rather than force-clicking overlays.
      let point,hit=false
      for(let attempt=0;attempt<100;attempt++){
        const box=await locator.boundingBox();assert.ok(box)
        point={x:box.x+box.width/2,y:box.y+box.height/2}
        hit=await locator.evaluate((e,p)=>{const target=document.elementFromPoint(p.x,p.y);return target===e||e.contains(target)},point)
        if(hit)break
        await page.waitForTimeout(50)
      }
      assert.ok(hit,'Physical input target must be unobscured')
      if(mobile)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y)
    }
    const settings=async()=>activate(page.getByRole('button',{name:'Mở Cài Đặt',exact:true}).first())
    const enter=async()=>{
      await activate(page.getByRole('button',{name:'Bắt đầu phiêu lưu',exact:true}))
      await page.getByTestId('map-node-1.1').waitFor();await page.waitForTimeout(800)
      await activate(page.getByTestId('map-node-1.1'));await page.waitForTimeout(450);const skip=page.getByRole('button',{name:'Bỏ qua',exact:true})
      if(await skip.isVisible().catch(()=>false))await activate(skip)
    }
    if(chapter2){
      // Existing DEV-only shortcut creates a disposable local fixture. It is
      // intentionally a resume baseline, never a real-player game_started.
      await page.goto(base+'/?devChapter=2&cash=90000000&debt=0')
      await activate(page.locator('.cf-modal-choices button').first())
      for(let turn=0;turn<20;turn++){
        const phase=await page.evaluate(()=>JSON.parse(localStorage.getItem('playboard:master-session:v1')).chapters['chapter-2'].checkpoint.phase)
        if(phase==='month_report')break
        assert.equal(phase,'rolling')
        await page.waitForTimeout(350)
        await activate(page.getByRole('button',{name:'Lắc Xúc Xắc',exact:true}))
        await page.waitForTimeout(2700)
        const choices=page.locator('.cf-modal-choices button:enabled')
        if(await choices.count())await activate(choices.last())
      }
      await page.getByRole('dialog',{name:'Sổ Thu Chi Cuối Tháng',exact:true}).waitFor()
      await flush()
      const laps=events.filter(e=>e.event==='lap_completed')
      assert.equal(laps.length,1);assert.equal(laps[0].properties.lap,1)
      assert.equal(laps[0].properties.chapter_id,'chapter-2');assert.equal(laps[0].properties.total_laps,6)
      assert.equal(events.filter(e=>e.event==='game_started').length,0,'dev fixture/resume is not an explicit fresh start')
      assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[])
      await page.screenshot({path:output+'/'+name+'-chapter2-report.png'})
      results.push({name,status:'PASS',chapter2:true,canonicalFirstReport:true,totalLaps:6,noExternalIngestion:true,errors})
      await context.close();continue
    }
    await page.goto(base);await settings()
    const toggle=page.getByRole('switch',{name:'Thống kê gameplay ẩn danh'})
    if(unconfigured){
      assert.equal(await toggle.getAttribute('aria-checked'),'false');assert.equal(await toggle.isDisabled(),true)
      await activate(page.getByRole('button',{name:'Đóng Cài Đặt',exact:true}));await enter()
      await activate(page.getByRole('button',{name:/BẮT ĐẦU VÒNG 1/}));await page.waitForTimeout(350)
      await activate(page.getByRole('button',{name:'Lắc Xúc Xắc',exact:true}));await page.waitForTimeout(5000)
      const save=await page.evaluate(()=>localStorage.getItem('xvtl:mobile:game:v1'));assert.ok(save)
      await page.reload();await enter();assert.equal(await page.evaluate(()=>localStorage.getItem('xvtl:mobile:game:v1')),save)
      await flush();assert.equal(events.length,0);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[])
      await page.screenshot({path:output+'/'+name+'-unconfigured.png'})
      results.push({name,status:'PASS',unconfigured:true,gameplayAndRestore:true,noExternalIngestion:true,errors});await context.close();continue
    }
    await assert.doesNotReject(()=>toggle.waitFor());assert.equal(await toggle.getAttribute('aria-checked'),'true')
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('exe:web:analytics:v1'))?.consent==='enabled')
    await page.waitForTimeout(1500);await flush()
    assert.equal(events.filter(e=>e.event==='app_open').length,1)
    await page.screenshot({path:output+'/'+name+'-settings.png'})
    await activate(page.getByRole('button',{name:'Đóng Cài Đặt',exact:true}));await enter()
    await activate(page.getByRole('button',{name:/BẮT ĐẦU VÒNG 1/}));await flush()
    await page.waitForTimeout(1500);await flush()
    assert.equal(events.filter(e=>e.event==='game_started').length,1)
    await page.waitForTimeout(350);await activate(page.getByRole('button',{name:'Lắc Xúc Xắc',exact:true}))
    // Some legal landings return directly to rolling, so a modal is not mandatory.
    await page.waitForTimeout(5000)
    await page.screenshot({path:output+'/'+name+'-board.png'})
    const save=await page.evaluate(()=>localStorage.getItem('xvtl:mobile:game:v1'))
    assert.ok(save);await page.reload();await enter();await flush()
    assert.equal(events.filter(e=>e.event==='game_started').length,1,'restore is not a new game')
    assert.equal(await page.evaluate(()=>localStorage.getItem('xvtl:mobile:game:v1')),save)
    // Prepare canonical near-finish state by playing a separate local engine fixture, never editing formulas.
    const game=createMobileSession(createMvpMobileGame('web-analytics-full-1',0,1));let beforeFinish,beforeLap
    for(let i=0;game.getSnapshot().phase!=='finished'&&i<500;i++){
      beforeFinish=game.getSnapshot();game.dispatch(analyticsCommand(beforeFinish),beforeFinish)
      if(!beforeLap&&beforeFinish.summaries.length===0&&game.getSnapshot().summaries.length===1)beforeLap=beforeFinish
    }
    assert.equal(game.getSnapshot().phase,'finished')
    assert.equal(beforeLap.phase,'rolling')
    const lapStored=new Map();saveGameLocally(beforeLap,{setItem:(k,v)=>lapStored.set(k,v)})
    await page.evaluate(items=>{for(const [key,value] of items)localStorage.setItem(key,value)},[...lapStored])
    await page.reload();await enter();await page.waitForTimeout(350)
    await activate(page.getByRole('button',{name:'Lắc Xúc Xắc',exact:true}));await page.locator('.gamified-modal-card').waitFor({state:'visible',timeout:10000});await flush()
    assert.equal(events.filter(e=>e.event==='lap_completed'&&e.properties.lap===1).length,1)
    const stored=new Map();saveGameLocally(beforeFinish,{setItem:(k,v)=>stored.set(k,v)})
    await page.evaluate(items=>{for(const [key,value] of items)localStorage.setItem(key,value)},[...stored])
    await page.reload();await enter()
    // Advance the valid restored last summary through the real UI into Result.
    const advance=page.getByRole('button',{name:/Xem kết quả hành trình|Hoàn Tất|Về Đích|Tiếp Tục|KẾT THÚC|Hoàn tất|Tiếp tục|TỔNG KẾT/i}).last()
    await activate(advance);await flush()
    assert.equal(events.filter(e=>e.event==='game_completed').length,1)
    await page.screenshot({path:output+'/'+name+'-result.png'})
    await activate(page.getByRole('button',{name:/Chơi Ván Mới|Thử Lại Ván Mới/}));await flush()
    assert.equal(events.filter(e=>e.event==='replay_started').length,1)
    // OFF is durable; no upload on reload and no queue retained for later opt-in.
    await page.reload();await settings();await activate(page.getByRole('switch',{name:'Thống kê gameplay ẩn danh'}));await flush()
    const count=events.length;await page.reload();await settings();assert.equal(await page.getByRole('switch').getAttribute('aria-checked'),'false');await flush();assert.equal(events.length,count)
    failNetwork=true;await activate(page.getByRole('switch'));await flush()
    const queued=await page.evaluate(()=>JSON.parse(localStorage.getItem('exe:web:analytics:v1')).outbox)
    assert.ok(queued.length)
    failNetwork=false;await page.waitForTimeout(2200);await flush()
    for(const event of queued)assert.equal(events.filter(e=>e.uuid===event.id).length,1,'Retry retains UUID and sends once after reconnect')
    // Queue another actual opt-in opening offline, then revoke instead of reconnecting it.
    await activate(page.getByRole('switch'));failNetwork=true;await activate(page.getByRole('switch'));await flush()
    // Revoke while offline deletes the pending queue; reconnection cannot send it.
    const countAfterRetry=events.length
    await activate(page.getByRole('switch'));failNetwork=false;await page.reload();await flush();assert.equal(events.length,countAfterRetry)
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('exe:web:analytics:v1')).outbox.length),0)
    assert.ok(events.every(e=>e.properties.platform==='web'&&e.properties.test_mode===true))
    for(const event of events){
      assert.equal(event.properties.$process_person_profile,false);assert.equal(event.properties.$geoip_disable,true)
      assert.ok(!Object.keys(event.properties).some(k=>/email|token|url|referr|cash|portfolio|auth|save|device|browser|screen/i.test(k)))
    }
    assert.equal(new Set(events.map(e=>e.uuid)).size,events.length)
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[])
    results.push({name,status:'PASS',eventNames:events.map(e=>e.event),noExternalIngestion:true,safariActual:false,errors})
    await context.close()
  }
  await writeFile(output+(chapter2?'/BROWSER_CHAPTER2_QA.json':unconfigured?'/BROWSER_UNCONFIGURED_QA.json':'/BROWSER_QA.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results))
}catch(error){
  if(lastPage&&!lastPage.isClosed()){
    await lastPage.screenshot({path:output+'/failure.png'}).catch(()=>{})
    const buttons=await lastPage.locator('button').allTextContents().catch(()=>[])
    await writeFile(output+'/BROWSER_FAILURE.json',JSON.stringify({message:String(error),buttons},null,2))
  }
  throw error
}finally{await browser.close()}
