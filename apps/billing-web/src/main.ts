import {createClient, type Session} from '@supabase/supabase-js'
import {createPilotApi, pilotClientConfig, billingProjectRef} from './api.ts'
import {createPilotStore, type PilotStore} from './state.ts'
import './style.css'

const element=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T
const login=element<HTMLFormElement>('login'),purchase=element('purchase'),configMessage=element('config-message')
const config=pilotClientConfig({enabled:import.meta.env.VITE_EXE_BILLING_ENABLED,origin:location.origin,
  project:billingProjectRef,key:import.meta.env.VITE_EXE_BILLING_PUBLIC_KEY})
const labels:Record<string,string>={loading:'Đang kiểm tra quyền…',ready:'Chưa sở hữu Premium',pending:'Đang chờ xác nhận',owned:'Đã sở hữu Premium Lifetime',review:'Cần đối soát',cancelled:'Đơn đã hủy',failed:'Chưa xác nhận được thanh toán',expired:'Đơn đã hết hạn','signed-out':'Đã đăng xuất'}
if(!config){configMessage.textContent='Thanh toán chưa được cấu hình. Gameplay miễn phí không bị ảnh hưởng.'}
else{
  // A separate in-memory Billing session. Reload requires login, then the durable
  // backend restores orders/rights; no Auth token is written into Web storage.
  const auth=createClient(config.authUrl,config.key,{auth:{flowType:'pkce',persistSession:false,detectSessionInUrl:false}})
  let store:PilotStore|undefined,owner:string|undefined,epoch=0,loggingOut=false,unsubscribe:(()=>void)|undefined
  function clear(){epoch++;store?.dispose();store=undefined;unsubscribe?.();unsubscribe=undefined;owner=undefined;purchase.hidden=true;login.hidden=false}
  function render(){
    if(!store)return
    const s=store.getSnapshot();element('status').textContent=labels[s.phase]??'Đang đối soát'
    element('environment').textContent=s.product?.paymentMode==='test'?'TEST PAYMENT · Không chuyển tiền thật':s.product?.paymentMode==='live'?'PILOT NỘI BỘ · Thanh toán thật qua payOS':''
    element('message').textContent=s.message||(s.order?.awaitingBackup?'Đơn đang được giữ để kiểm tra trước checkout.':s.phase==='ready'&&!s.product?.purchasable?'Checkout đang tắt hoặc tài khoản chưa thuộc nhóm nội bộ.':'')
    element('order').textContent=s.order?'Mã đơn: '+s.order.id:''
    element<HTMLButtonElement>('buy').disabled=s.busy||s.phase!=='ready'||!s.product?.purchasable
    element<HTMLButtonElement>('check').disabled=s.busy
    const link=element<HTMLAnchorElement>('checkout');link.hidden=!s.order?.checkoutUrl;if(s.order?.checkoutUrl)link.href=s.order.checkoutUrl;else link.removeAttribute('href')
  }
  function activate(session:Session|null){
    if(loggingOut)return
    if(session?.user.id===owner)return
    clear();if(!session)return
    owner=session.user.id;const current=epoch,expected=owner
    const api=createPilotApi(config!,async()=>{
      const {data,error}=await auth.auth.getSession()
      if(error||!data.session||data.session.user.id!==expected||current!==epoch)throw Error('Billing account changed')
      return data.session.access_token
    })
    const next=createPilotStore(api,()=>crypto.randomUUID());store=next;unsubscribe=next.subscribe(render)
    login.hidden=true;purchase.hidden=false;render();void next.restore().then(()=>{if(current===epoch)next.foreground(document.visibilityState==='visible')})
  }
  // No callback query/redirect can grant entitlement. Server state is always reloaded.
  auth.auth.onAuthStateChange((_event,session)=>{queueMicrotask(()=>activate(session))})
  const initialEpoch=epoch
  void auth.auth.getSession().then(({data,error})=>{if(initialEpoch!==epoch)return;if(error)clear();else activate(data.session)})
  login.hidden=false
  login.addEventListener('submit',event=>{
    event.preventDefault();const button=element<HTMLButtonElement>('signin');button.disabled=true;configMessage.textContent=''
    const email=element<HTMLInputElement>('email').value,password=element<HTMLInputElement>('password').value
    element<HTMLInputElement>('password').value=''
    void auth.auth.signInWithPassword({email,password}).then(({data,error})=>{if(error)configMessage.textContent='Không thể đăng nhập Billing. Kiểm tra tài khoản đã xác nhận email.';else activate(data.session)}).catch(()=>{configMessage.textContent='Không thể kết nối Billing.'}).finally(()=>{button.disabled=false})
  })
  element('buy').onclick=()=>{void store?.buy()};element('check').onclick=()=>{void store?.check()}
  element('logout').onclick=()=>{
    loggingOut=true;clear();login.hidden=true
    void auth.auth.signOut({scope:'local'}).then(({error})=>{
      if(error)throw error
      loggingOut=false;login.hidden=false
    }).catch(()=>{loggingOut=false;configMessage.textContent='Đã khóa quyền trong phiên này. Tải lại trang trước khi đăng nhập lại.'})
  }
  document.addEventListener('visibilitychange',()=>store?.foreground(document.visibilityState==='visible'))
  window.addEventListener('online',()=>store?.foreground(true))
  window.addEventListener('pagehide',()=>store?.foreground(false))
}
