export type PremiumSession={id:string;token:string;anonymous?:boolean}
export type PremiumAuth={read:()=>Promise<PremiumSession|null>;login:(email:string,password:string)=>Promise<void>;logout:()=>Promise<void>;subscribe:(fn:()=>void)=>()=>void}
export type PremiumOrder={id:string;status:string;checkoutUrl:string|null;environment:string}
export type PremiumSnapshot={owner:string|null;premium:boolean;expiresAt:string|null;remaining:number|null;ready:boolean;busy:boolean;purchasable:boolean;message:string;order:PremiumOrder|null;authConfigured:boolean}
type Access={premium:boolean;expiresAt:string|null;remaining:number|null;serverTime:string}
const record=(raw:unknown):Record<string,unknown>=>{if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('INVALID_RESPONSE');return raw as Record<string,unknown>}
const uuid=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v)
function access(raw:unknown):Access{
 const r=record(raw),end=typeof r.expiresAt==='string'?Date.parse(r.expiresAt):NaN,server=Date.parse(String(r.serverTime))
 if(typeof r.premium!=='boolean'||!Number.isFinite(server)||r.premium&&(!Number.isFinite(end)||end<=server)||!r.premium&&r.expiresAt!==null
  ||r.premium&&r.remaining!==null||!r.premium&&(!Number.isInteger(r.remaining)||Number(r.remaining)<0||Number(r.remaining)>2))throw Error('INVALID_ACCESS')
 return {premium:r.premium,expiresAt:r.expiresAt as string|null,remaining:r.remaining as number|null,serverTime:String(r.serverTime)}
}
function order(raw:unknown):PremiumOrder{
 const r=record(raw)
 if(!uuid(r.id)||r.sku!=='exe_premium_30d'||r.amountVnd!==29000||r.currency!=='VND'||!['creating','pending','paid','review'].includes(String(r.status)))throw Error('INVALID_ORDER')
 if(r.checkoutUrl!=null){const u=new URL(String(r.checkoutUrl));if(u.origin!=='https://pay.payos.vn'||!/^\/web\/[A-Za-z0-9_-]{1,64}$/.test(u.pathname)||u.username||u.password||u.search||u.hash||r.status!=='pending')throw Error('INVALID_CHECKOUT')}
 return {id:String(r.id),status:String(r.status),checkoutUrl:typeof r.checkoutUrl==='string'?r.checkoutUrl:null,environment:String(r.environment)}
}

/** Rights live only in memory, obtained from the backend. No localStorage tier/license is read. */
export function createPremiumStore(auth:PremiumAuth|null,send:typeof fetch=fetch,monotonic=()=>performance.now()){
 let state:PremiumSnapshot={owner:null,premium:false,expiresAt:null,remaining:null,ready:false,busy:false,purchasable:false,message:'',order:null,authConfigured:!!auth}
 let revision=0,refreshVersion=0,blocked=false,expiresAtMonotonic=0,pendingKey:string|undefined,stopAuth:(()=>void)|undefined
 const listeners=new Set<()=>void>(),emit=(patch:Partial<PremiumSnapshot>)=>{state={...state,...patch};listeners.forEach(fn=>fn())}
 const reset=(owner:string|null)=>{revision++;expiresAtMonotonic=0;pendingKey=undefined;emit({owner,premium:false,expiresAt:null,remaining:null,ready:false,busy:false,purchasable:false,order:null,message:''})}
 async function request(path:string,body?:object,key?:string){
  const rev=revision,owner=state.owner,session=await auth?.read()
  if(blocked||(session&&!session.anonymous?session.id:null)!==owner)throw Error('ACCOUNT_CHANGED')
  const deadline=new AbortController(),timer=setTimeout(()=>deadline.abort(),15000)
  try{
   const response=await send('/api/premium30/'+path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:deadline.signal,
    headers:{...(session&&!session.anonymous?{Authorization:'Bearer '+session.token}:{}),...(body?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{})})
   if(!response.ok){const r=await response.json().catch(()=>null);throw Error(r?.error?.code??'PREMIUM30_UNAVAILABLE')}
   const result=await response.json()
   if(rev!==revision||owner!==state.owner)throw Error('ACCOUNT_CHANGED')
   return record(result)
  }finally{clearTimeout(timer)}
 }
 function failure(error:unknown){
  const code=error instanceof Error?error.message:''
  return code==='WHATIF_DAILY_LIMIT'?'Bạn đã dùng hết 2 lượt What-if hôm nay.':code==='ACCOUNT_CHANGED'?'Tài khoản đã thay đổi. Hãy kiểm tra lại quyền.':code==='PURCHASES_PAUSED'?'Thanh toán đang tắt.': 'Chưa kết nối được Premium. Chơi miễn phí vẫn hoạt động.'
 }
 async function refresh(){
  if(blocked)return
  const ticket=++refreshVersion
  let session:PremiumSession|null|undefined
  try{session=await auth?.read()}catch{reset(null);emit({message:'Không thể xác minh phiên Billing.'});return}
  if(ticket!==refreshVersion)return
  const owner=session&&!session.anonymous?session.id:null
  if(owner!==state.owner)reset(owner)
  const rev=revision
  try{
   const rights=access(await request('access'))
   let purchasable=false,nextOrder:PremiumOrder|null=null
   if(owner){
    const [catalog,orders]=await Promise.all([request('products'),request('orders')])
    if(!Array.isArray(catalog.products)||catalog.products.length!==1||!Array.isArray(orders.orders))throw Error('INVALID_CATALOG')
    const product=record(catalog.products[0])
    if(product.sku!=='exe_premium_30d'||product.amountVnd!==29000||product.currency!=='VND'||product.durationDays!==30||product.autoRenew!==false||typeof product.purchasable!=='boolean')throw Error('INVALID_CATALOG')
    purchasable=product.purchasable
    const known=orders.orders.map(order);nextOrder=known.find(o=>['creating','pending','review'].includes(o.status))??known[0]??null
   }
   if(rev!==revision||ticket!==refreshVersion)return
   expiresAtMonotonic=rights.premium?monotonic()+Date.parse(rights.expiresAt!)-Date.parse(rights.serverTime):0
   emit({...rights,purchasable,order:nextOrder,ready:true,message:''})
  }catch(e){if(rev===revision&&ticket===refreshVersion)emit({premium:false,expiresAt:null,remaining:null,purchasable:false,ready:false,message:failure(e)})}
 }
 return {
  subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn)}},getSnapshot:()=>state,
  start(){stopAuth=auth?.subscribe(()=>{void refresh()});void refresh();return()=>{stopAuth?.();revision++}},refresh,
  tick(){if(state.premium&&monotonic()>=expiresAtMonotonic)emit({premium:false,expiresAt:null,remaining:null,purchasable:false,message:'Premium đã hết hạn. Kiểm tra lại quyền để tiếp tục.'})},
  async login(email:string,password:string){
   if(!auth){emit({message:'Billing Auth chưa được cấu hình.'});return}
   emit({busy:true,message:''});try{await auth.login(email,password);blocked=false;await refresh()}catch{reset(null);emit({message:'Không thể đăng nhập Billing. Kiểm tra tài khoản đã xác nhận email.'})}finally{emit({busy:false})}
  },
  async logout(){blocked=true;reset(null);emit({busy:true});try{await auth?.logout();blocked=false;await refresh()}catch{emit({message:'Phiên đã khóa. Tải lại trang trước khi đăng nhập lại.'})}finally{emit({busy:false})}},
  async buy(){
   if(state.busy||!state.owner||!state.ready||!state.purchasable||state.premium||state.order&&['creating','pending','review'].includes(state.order.status))return
   const rev=revision;emit({busy:true,message:''});pendingKey??=crypto.randomUUID()
   try{const result=order(await request('orders',{sku:'exe_premium_30d'},pendingKey));if(rev===revision)emit({order:result,purchasable:false});await refresh()}catch(e){if(rev===revision){await refresh();if(rev===revision)emit({message:failure(e)})}}finally{if(rev===revision)emit({busy:false})}
  },
  async authorizeChapter(chapter:'chapter-4'|'chapter-5'){
   if(!state.owner)throw Error('Đăng nhập Billing và kiểm tra Premium trước khi mở chương.')
   const r=await request('chapters/authorize',{chapter});if(r.authorized!==true||r.chapter!==chapter)throw Error('PREMIUM_REQUIRED')
   return true
  },
  async previewWhatIf(requestId:string,log:string,optionId:string){
   if(!uuid(requestId))throw Error('INVALID_REQUEST')
   try{const r=await request('what-if/preview',{requestId,log,optionId});if(r.authorized!==true||r.requestId!==requestId||typeof r.premium!=='boolean'||!(r.remaining===null||Number.isInteger(r.remaining)&&Number(r.remaining)>=0&&Number(r.remaining)<=2))throw Error('INVALID_ACCESS');const result=record(r.result);for(const k of ['cashDelta','debtDelta','obligationsDelta','pendingFunding'])if(!Number.isSafeInteger(result[k]))throw Error('INVALID_PREVIEW');emit({remaining:r.remaining as number|null});return result as Record<'cashDelta'|'debtDelta'|'obligationsDelta'|'pendingFunding',number>}
   catch(e){emit({message:failure(e)});throw e}
  },
 }
}
