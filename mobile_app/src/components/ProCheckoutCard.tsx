import {useState,useSyncExternalStore} from 'react'
import {premium} from '../premium/runtime'
import './premium-card.css'

export function ProCheckoutCard(){
 const state=useSyncExternalStore(premium.subscribe,premium.getSnapshot,premium.getSnapshot)
 const [email,setEmail]=useState(''),[password,setPassword]=useState('')
 const pending=state.order&&['creating','pending','review'].includes(state.order.status)
 return <section className="premium-card" aria-label="EXE Premium 30 ngày">
  <header><h3>EXE Premium · 29.000đ / 30 ngày</h3><strong>{state.premium?'PREMIUM':'FREE'}</strong></header>
  <p>Mua một lần cho 720 giờ. Không tự động gia hạn.</p>
  <ul><li>What-if không giới hạn trong thời hạn Premium.</li><li>Mở Chương 4–5 sau khi hoàn thành chương liền trước.</li><li>Free: 2 lượt What-if/ngày. Chơi miễn phí không cần đăng nhập.</li></ul>
  <p aria-live="polite">What-if còn lại: <strong>{state.ready?(state.premium?'Không giới hạn':state.remaining??'Chưa xác minh'):'Chưa xác minh'}</strong></p>
  {state.premium&&state.expiresAt&&<p>Hết hạn: <time dateTime={state.expiresAt}>{new Date(state.expiresAt).toLocaleString('vi-VN')}</time></p>}
  {!state.owner?<form onSubmit={event=>{event.preventDefault();const value=password;setPassword('');void premium.login(email,value)}}>
   <p>Đăng nhập tài khoản Billing trước khi mua Premium. Google Login chưa sẵn sàng.</p>
   <label>Email<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} disabled={state.busy||!state.authConfigured}/></label>
   <label>Mật khẩu<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} disabled={state.busy||!state.authConfigured}/></label>
   <button type="submit" disabled={state.busy||!state.authConfigured}>Đăng nhập Billing</button>
   {!state.authConfigured&&<p>Đăng nhập Billing chưa được cấu hình trên bản Web này.</p>}
  </form>:<><p>Đã đăng nhập Billing.</p><button type="button" onClick={()=>{void premium.logout()}} disabled={state.busy}>Đăng xuất Billing</button></>}
  {pending&&<p role="status">Thanh toán đang chờ xác nhận. Giữ nguyên đơn hiện có, không tạo đơn hoặc trả tiền lần nữa.</p>}
  {pending&&state.order?.checkoutUrl&&state.order.environment==='production'&&<a href={state.order.checkoutUrl} target="_blank" rel="noopener noreferrer">Mở checkout payOS của đơn hiện có</a>}
  <div className="premium-card__actions"><button type="button" onClick={()=>{void premium.buy()}} disabled={state.busy||!state.owner||!state.ready||!state.purchasable||state.premium||!!pending}>{state.premium?'Đang có Premium':'Mua Premium · 29.000đ / 30 ngày'}</button><button type="button" onClick={()=>{void premium.refresh()}} disabled={state.busy}>Kiểm tra quyền / thanh toán</button></div>
  {!state.purchasable&&!state.premium&&<p>Chưa mở thanh toán cho tài khoản hoặc môi trường này.</p>}
  {state.message&&<p role="status" aria-live="polite">{state.message}</p>}
 </section>
}
