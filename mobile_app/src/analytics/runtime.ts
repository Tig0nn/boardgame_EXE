import {createGameplayAnalytics,ANALYTICS_KEY} from './core.ts'
import {readWebAnalyticsConfig} from './config.ts'

declare const __EXE_WEB_RELEASE__:string
declare const __EXE_WEB_PRODUCTION__:boolean
const config=readWebAnalyticsConfig(import.meta.env,{
  approvedProduction:typeof __EXE_WEB_PRODUCTION__!=='undefined'&&__EXE_WEB_PRODUCTION__,hostname:typeof window==='undefined'?'':window.location.hostname,
  synthetic:typeof navigator==='undefined'||navigator.webdriver||/bot|crawler|spider|headless/i.test(navigator.userAgent),
})
let sender:ReturnType<typeof import('./posthog.ts')['createPosthogSender']>|undefined
export const webAnalytics=createGameplayAnalytics({
  configured:!!config,testMode:config?.testMode??true,build:typeof __EXE_WEB_RELEASE__==='undefined'?'local':__EXE_WEB_RELEASE__,now:Date.now,
  uuid:()=>crypto.randomUUID(),hash:async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join(''),
  storage:{getItem:async key=>localStorage.getItem(key),setItem:async(key,value)=>{localStorage.setItem(key,value)}},
  send:async(events,signal)=>{
    if(!config||signal.aborted)throw Error('Analytics disabled')
    sender??=(await import('./posthog.ts')).createPosthogSender(config)
    if(signal.aborted)throw Error('Analytics disabled')
    await sender(events,signal)
  },
})
let started=false
export function startWebAnalytics(){
  if(started)return
  started=true
  void webAnalytics.activate().then(()=>webAnalytics.flush())
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='hidden')webAnalytics.background()
    else void webAnalytics.activate().then(()=>webAnalytics.flush())
  })
  window.addEventListener('online',()=>{void webAnalytics.flush()})
  window.addEventListener('pagehide',()=>webAnalytics.background())
  window.addEventListener('pageshow',()=>{void webAnalytics.activate().then(()=>webAnalytics.flush())})
  window.addEventListener('storage',event=>{
    if(event.key===ANALYTICS_KEY){
      try{if(!event.newValue||JSON.parse(event.newValue).consent!=='enabled')void webAnalytics.setConsent(false)}catch{void webAnalytics.setConsent(false)}
    }
  })
  window.setInterval(()=>{if(document.visibilityState==='visible')void webAnalytics.flush()},15000)
}
