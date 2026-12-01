import type { Feature } from './features.ts'
import type { PilotApi, PilotOrder, PilotProduct } from './api.ts'
type State = { phase: 'loading'|'ready'|'pending'|'owned'|'review'|'failed'|'cancelled'|'expired'|'signed-out'; busy: boolean;
  rights: Feature[]; product?: PilotProduct; order?: PilotOrder; message: string }
type Scheduler = { set: (fn: () => void, ms: number) => unknown; clear: (id: unknown) => void }
const clock: Scheduler = { set: (fn, ms) => setTimeout(fn, ms), clear: id => clearTimeout(id as ReturnType<typeof setTimeout>) }
export function createPilotStore(api: PilotApi, uuid: () => string, scheduler: Scheduler = clock) {
  let state: State = { phase: 'loading', busy: false, rights: [], message: '' }, dead = false, active = false
  let generation = 0, attempts = 0, key: string | undefined, timer: unknown
  const listeners = new Set<() => void>()
  const publish = (patch: Partial<State>) => { state = { ...state, ...patch }; for (const l of listeners) l() }
  const stop = () => { if (timer !== undefined) scheduler.clear(timer); timer = undefined }
  const schedule = () => {
    stop()
    if (!dead && active && attempts < 5 && state.order && ['pending','creating'].includes(state.order.status) && state.phase !== 'owned') {
      timer = scheduler.set(() => { timer = undefined; void store.check() }, Math.max(5000, state.order.retryAfterMs) + Math.floor(Math.random() * 500))
    }
  }
  async function load(epoch: number) {
    const [products, rights, orders] = await Promise.all([api.products(), api.entitlements(), api.orders()])
    if (dead || epoch !== generation) return
    const order = orders.find(o => ['pending','creating','review'].includes(o.status)) ?? orders[0]
    const phase=rights.length?'owned':!order?'ready':order.status==='cancelled'||order.status==='failed'||order.status==='expired'?order.status:order.status==='review'||order.status==='refunded'||order.status==='paid'?'review':'pending'
    publish({ product: products[0], rights, order, phase, message: '' })
  }
  async function run(work: (epoch: number) => Promise<void>) {
    if (dead || state.busy) return
    stop(); const epoch = generation; publish({ busy: true, message: '' })
    try { await work(epoch) }
    catch { if (!dead && epoch === generation) publish({ rights: [], phase: state.order ? 'pending' : 'failed', message: 'Chưa xác nhận được billing. Không tạo đơn khác; kiểm tra lại khi có mạng.' }) }
    finally { if (!dead && epoch === generation) { publish({ busy: false }); schedule() } }
  }
  const store = {
    getSnapshot: () => state,
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },
    restore: () => run(load),
    buy: () => run(async epoch => {
      if (state.order) { await load(epoch); return }
      key ??= uuid()
      const r = await api.buy(key)
      if (dead || epoch !== generation) return
      if (r.kind === 'order') publish({ order: r.order, phase: 'pending', rights: [] })
      else await load(epoch)
    }),
    check: () => run(async epoch => {
      attempts++
      if (state.order && !['paid','refunded'].includes(state.order.status)) await api.reconcile(state.order.id)
      await load(epoch)
    }),
    foreground(value: boolean) {
      active = value; stop()
      if (active) { attempts = 0; void store.check() }
    },
    async require(feature: Feature) {
      const epoch = generation
      try { await api.authorize(feature); return !dead && epoch === generation }
      catch { if (!dead && epoch === generation) publish({ rights: [], phase: 'failed', message: 'Chưa xác minh được quyền Premium.' }); return false }
    },
    dispose() { dead = true; generation++; active = false; stop(); api.close(); publish({ phase: 'signed-out', busy: false, rights: [], order: undefined, product: undefined }); listeners.clear() },
  }
  return store
}
export type PilotStore = ReturnType<typeof createPilotStore>
