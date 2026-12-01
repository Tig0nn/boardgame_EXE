import posthog,{type PostHog,type PostHogConfig,type CaptureResult} from 'posthog-js'
import {sanitizeEvent,type AnalyticsEvent} from './schema.ts'
import type {WebAnalyticsConfig} from './config.ts'

/** EXE owns one durable, cancellable outbox. Public before_send consumes SDK captures;
 * returning null prevents a second SDK retry queue or implicit metadata upload. */
export function createPosthogSender(config:WebAnalyticsConfig,request:typeof fetch=fetch){
  let client:PostHog|undefined,ready:Promise<void>|undefined,expected:AnalyticsEvent|undefined,prepared:CaptureResult|undefined
  const options:Partial<PostHogConfig>={
    api_host:config.host,persistence:'memory',disable_persistence:true,
    autocapture:false,capture_pageview:false,capture_pageleave:false,capture_dead_clicks:false,
    capture_exceptions:false,capture_performance:false,capture_heatmaps:false,
    disable_session_recording:true,disable_surveys:true,disable_conversations:true,
    disable_product_tours:true,disable_web_experiments:true,disable_external_dependency_loading:true,
    advanced_disable_flags:true,advanced_disable_feature_flags:true,opt_in_site_apps:false,
    person_profiles:'never',ip:false,save_referrer:false,save_campaign_params:false,
    request_batching:false,disable_beacon:true,debug:false,
    // Automation may exercise the QA pipeline, but can never become friend-mode traffic.
    opt_out_useragent_filter:config.testMode,
    before_send(event){
      if(expected&&event.uuid===expected.id&&event.event===expected.name){
        prepared={event:expected.name,uuid:expected.id,timestamp:new Date(String(expected.properties.occurred_at)),
          properties:{...expected.properties,test_mode:config.testMode||expected.properties.test_mode,
            distinct_id:expected.anonymousId,$geoip_disable:true,$process_person_profile:false}}
      }
      return null
    },
  }
  return async(events:AnalyticsEvent[],signal:AbortSignal)=>{
    if(signal.aborted)throw Error('Analytics disabled')
    const clean=events.map(sanitizeEvent)
    if(clean.some(e=>!e)||!clean.length||new Set(clean.map(e=>e!.anonymousId)).size!==1)throw Error('Invalid analytics batch')
    if(!ready)ready=new Promise<void>(resolve=>{client=posthog.init(config.projectKey,{...options,loaded:()=>resolve(),bootstrap:{distinctID:clean[0]!.anonymousId,isIdentifiedID:false}},'exe_web_gameplay')})
    await ready
    if(!client)throw Error('SDK unavailable')
    const batch:CaptureResult[]=[]
    for(const event of clean){
      if(signal.aborted)throw Error('Analytics disabled')
      expected=event!;prepared=undefined
      client.capture(event!.name,event!.properties,{uuid:event!.id,timestamp:new Date(String(event!.properties.occurred_at))})
      expected=undefined
      if(!prepared)throw Error('SDK did not accept the whitelisted event')
      batch.push(prepared)
    }
    const controller=new AbortController(),abort=()=>controller.abort(),timer=setTimeout(abort,5000)
    signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort()
    try{
      const response=await request(config.host+'/batch/',{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({api_key:config.projectKey,batch}),signal:controller.signal})
      if(!response.ok||signal.aborted)throw Error('Analytics not acknowledged')
    }finally{clearTimeout(timer);signal.removeEventListener('abort',abort)}
  }
}
