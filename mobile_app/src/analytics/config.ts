export type WebAnalyticsConfig = {projectKey:string;host:string;testMode:boolean}
export function readWebAnalyticsConfig(env:Record<string,unknown>,context:{approvedProduction:boolean;hostname:string;synthetic:boolean}):WebAnalyticsConfig|null {
  if(typeof env.VITE_EXE_POSTHOG_KEY!=='string'||!/^phc_[A-Za-z\d_-]{10,}$/.test(env.VITE_EXE_POSTHOG_KEY)
    ||env.VITE_EXE_POSTHOG_HOST!=='https://us.i.posthog.com')return null
  return{projectKey:env.VITE_EXE_POSTHOG_KEY,host:env.VITE_EXE_POSTHOG_HOST,
    testMode:env.VITE_EXE_ANALYTICS_TEST_MODE!=='0'||!context.approvedProduction||context.hostname!=='boardgame-exe-mobile-preview.vercel.app'||context.synthetic}
}
