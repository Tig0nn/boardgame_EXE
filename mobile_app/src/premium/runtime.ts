import {createClient} from '@supabase/supabase-js'
import {createPremiumStore,type PremiumAuth} from './client.ts'
const key=import.meta.env.VITE_EXE_BILLING_PUBLIC_KEY as string|undefined
let port:PremiumAuth|null=null
if(key?.startsWith('sb_publishable_')){
 const auth=createClient('https://whafkpoyjevhicmsfwtr.supabase.co',key,{auth:{flowType:'pkce',persistSession:true,storageKey:'exe:billing:premium30:auth',autoRefreshToken:true,detectSessionInUrl:false}}).auth
 port={
  async read(){const {data,error}=await auth.getSession();if(error||!data.session)return null;return {id:data.session.user.id,token:data.session.access_token,anonymous:data.session.user.is_anonymous}},
  async login(email,password){const {error}=await auth.signInWithPassword({email,password});if(error)throw Error('BILLING_LOGIN_FAILED')},
  async logout(){const {error}=await auth.signOut({scope:'local'});if(error)throw Error('BILLING_LOGOUT_FAILED')},
  subscribe(fn){const {data}=auth.onAuthStateChange(()=>{queueMicrotask(fn)});return()=>data.subscription.unsubscribe()},
 }
}
export const premium=createPremiumStore(port)
