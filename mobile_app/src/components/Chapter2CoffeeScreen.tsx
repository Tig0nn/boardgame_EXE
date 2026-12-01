import { useEffect, useRef, useState } from 'react'
import type { ChapterDefinition } from '../../../src/data/chapters.ts'
import {
  COFFEE_MODELS,
  COFFEE_SEASONS,
  COFFEE_TILES,
  COFFEE_WIN_GOALS,
  computeNetCash,
  computeProjectedMonthPnl,
  reduceCoffeeRun,
  type CoffeeAction,
  type CoffeeRunState,
  type CoffeeTileKind,
} from '../../../src/game/chapter2-coffee/index.ts'
import tilesB18Data from '../data/tiles-b18.json'
import { sound } from '../utils/audio'
import { BoardView } from './BoardView'
import { BottomControls } from './BottomControls'
import { Dice3D } from './Dice3D'
import { FloatingMoney, type MoneyParticle } from './FloatingMoney'
import { MobileContainer } from './MobileContainer'
import { MonoIcon } from './MonoIcon'
import type { MonoIconName } from './mono-icon-types'
import { TopHud } from './TopHud'
import './chapter2-coffee.css'

const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`
const shortM = (value: number) => `${Math.round(value / 1_000_000).toLocaleString('vi-VN')}M`
const fmtCompactM = (value: number) => {
  const abs = Math.abs(value)
  if (abs === 0) return '0đ'
  if (abs < 1_000_000) return `${Math.round(abs / 1_000).toLocaleString('vi-VN')}k`
  const m = abs / 1_000_000
  const formatted = Number.isInteger(m) ? String(m) : m.toFixed(1).replace(/\.0$/, '').replace('.', ',')
  return `${formatted}M`
}
const fmtSignedM = (value: number) => {
  if (value === 0) return '0đ'
  return `${value > 0 ? '+' : '−'}${fmtCompactM(value)}`
}
const delay = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms))

function tileIconName(kind: CoffeeTileKind): MonoIconName {
  switch (kind) {
    case 'supply': return 'box'
    case 'upgrade': return 'startup'
    case 'marketing': return 'megaphone'
    case 'staff': return 'star'
    case 'bank': return 'bank'
    case 'trend': return 'growth'
    case 'tax': return 'report'
    case 'event': return 'market-shock'
    case 'start':
    default:
      return 'coffee'
  }
}

export function Chapter2CoffeeScreen({
  chapter,
  state,
  isMuted = false,
  onToggleMute,
  onOpenSettings,
  onDispatch,
  onBack,
  onReplay,
  onOpenRules,
}: {
  chapter: ChapterDefinition
  state: CoffeeRunState
  aiCompanionExtended?: boolean
  isMuted?: boolean
  onToggleMute?: () => void
  onOpenSettings?: () => void
  onDispatch: (action: CoffeeAction) => void
  onBack: () => void
  onReplay: () => void
  onOpenInventory?: () => void
  onOpenRules?: () => void
  onOpenPro?: () => void
}) {
  const [animation, setAnimation] = useState<'dice' | 'pause' | 'moving' | null>(null)
  const [animatedTile, setAnimatedTile] = useState(state.position)
  const [diceSealValue, setDiceSealValue] = useState<number | null>(null)
  const [particles, setParticles] = useState<MoneyParticle[]>([])
  const [inspectedTileId, setInspectedTileId] = useState<number | null>(null)
  const [drawerTab, setDrawerTab] = useState<'shop' | 'bank' | 'pnl' | null>(null)

  const latestStateRef = useRef(state)
  const busyRef = useRef(false)
  const generationRef = useRef(0)
  const particleIdRef = useRef(0)

  useEffect(() => {
    latestStateRef.current = state
  }, [state])

  useEffect(() => () => {
    generationRef.current += 1
  }, [])

  const spawnCashParticle = (delta: number) => {
    if (!delta) return
    const id = String(++particleIdRef.current)
    setParticles([
      {
        id,
        text: `${delta > 0 ? '+' : ''}${shortM(delta)}`,
        type: delta > 0 ? 'gain' : 'loss',
        x: 470,
        y: 980,
      },
    ])
    if (delta > 0) sound.playCoin()
    else sound.playPay()
  }

  const dispatchWithFx = (action: CoffeeAction) => {
    sound.playClick()
    const preview = reduceCoffeeRun(state, action)
    const cashDelta = preview.cash - state.cash
    if (cashDelta !== 0) spawnCashParticle(cashDelta)
    onDispatch(action)
  }

  const rollDisabled = Boolean(animation) || state.phase !== 'rolling'

  const handleRollClick = async () => {
    if (busyRef.current || rollDisabled) return
    busyRef.current = true
    const token = ++generationRef.current
    const prevPos = state.position
    const prevCash = state.cash

    sound.unlockAudio()
    sound.playDiceRoll()
    sound.triggerHaptic('medium')

    setInspectedTileId(null)
    setDrawerTab(null)
    setAnimatedTile(prevPos)
    setAnimation('dice')
    onDispatch({ type: 'roll_dice' })

    await delay(650)
    if (token !== generationRef.current) return

    const rolled = latestStateRef.current
    const diceVal = rolled.lastDice ?? 1
    const cashDelta = rolled.cash - prevCash
    if (cashDelta !== 0) spawnCashParticle(cashDelta)

    setAnimation('pause')
    setDiceSealValue(diceVal)
    sound.playCoin()
    await delay(500)
    if (token !== generationRef.current) return
    setDiceSealValue(null)

    setAnimation('moving')
    for (let step = 1; step <= diceVal; step++) {
      const nextTile = (prevPos + step) % COFFEE_TILES.length
      sound.playHop()
      sound.triggerHaptic('light')
      setAnimatedTile(nextTile)
      await delay(220)
      if (token !== generationRef.current) return
    }

    busyRef.current = false
    setAnimation(null)
    const settled = latestStateRef.current
    if (settled.phase === 'month_report') sound.playCoin()
    else if (settled.phase === 'encounter') sound.playEventShow()
  }

  const handleReplayClick = () => {
    generationRef.current += 1
    busyRef.current = false
    setAnimation(null)
    setDiceSealValue(null)
    setParticles([])
    setInspectedTileId(null)
    setDrawerTab(null)
    onReplay()
  }

  const boardCoordinates = tilesB18Data.map((tile, i) => {
    const cfTile = COFFEE_TILES[i]
    return {
      ...tile,
      index: i,
      type: cfTile?.kind ?? tile.type,
      label: cfTile?.shortName ?? tile.label,
      category: cfTile?.kind === 'event' || cfTile?.kind === 'tax'
        ? 'shock'
        : cfTile?.kind === 'supply' || cfTile?.kind === 'upgrade' || cfTile?.kind === 'marketing' || cfTile?.kind === 'staff'
          ? 'investment'
          : 'income',
    }
  })

  const netCash = computeNetCash(state)
  const projected = computeProjectedMonthPnl(state)
  const lowStock = state.stockCups < projected.demandCups
  const season = COFFEE_SEASONS[state.month - 1] ?? COFFEE_SEASONS[0]
  const displayTileIndex = animation ? animatedTile : state.position
  const inspectedTile = inspectedTileId !== null ? COFFEE_TILES[inspectedTileId] ?? null : null

  const overlay = (
    <>
      <TopHud
        cash={state.cash}
        debt={state.debt}
        lawfulProceeds={netCash}
        targetGoal={COFFEE_WIN_GOALS.minNetCash}
        lap={state.month}
        totalLaps={state.totalMonths}
        isMuted={isMuted}
        onToggleMute={onToggleMute}
        onHome={onBack}
        onOpenSettings={onOpenSettings}
      />

      {/* DẢI CHỈ SỐ QUÁN ĐƠN SẮC NGAY DƯỚI TOP HUD */}
      {state.modelId && (
        <button
          type="button"
          className={`cf-status-ribbon ${lowStock || projected.projectedProfit < 0 ? 'is-warning' : ''}`}
          onClick={() => {
            sound.playClick()
            setDrawerTab('shop')
          }}
          title="Chạm để mở Quán & Kho nguyên liệu"
        >
          <span className="cf-ribbon-chips">
            <span className="cf-chip cf-chip--amber">
              <MonoIcon name="coffee" size={13} />
              <span>{projected.demandCups} ly</span>
            </span>
            <span className="cf-chip cf-chip--cyan">
              <MonoIcon name="star" size={13} />
              <span>{state.rating.toFixed(1)}</span>
            </span>
            <span className={`cf-chip ${lowStock ? 'cf-chip--rose' : 'cf-chip--mint'}`}>
              <MonoIcon name="box" size={13} />
              <span>Kho {state.stockCups}</span>
            </span>
            <span className={`cf-chip ${projected.projectedProfit < 0 ? 'cf-chip--rose' : 'cf-chip--mint'}`}>
              <MonoIcon name="growth" size={13} />
              <span>{projected.projectedProfit >= 0 ? '+' : ''}{shortM(projected.projectedProfit)}</span>
            </span>
          </span>
          <span className="cf-ribbon-cta">
            <span>Quán</span>
            <MonoIcon name="arrow" size={12} />
          </span>
        </button>
      )}

      <BottomControls
        onRollDice={handleRollClick}
        canRoll={!rollDisabled}
        isRolling={animation === 'dice'}
        lastDiceValue={state.lastDice ?? undefined}
        onOpenBag={() => {
          sound.playClick()
          setDrawerTab('shop')
        }}
        onOpenGuide={onOpenRules}
      />

      {/* MODAL SETUP MÔ HÌNH QUÁN ĐẦU THÁNG 1 */}
      {state.phase === 'setup' && (
        <div className="cf-modal-backdrop">
          <section className="cf-modal-card" role="dialog" aria-modal="true" aria-label="Chọn mô hình quán cà phê">
            <p className="cf-eyebrow">
              <MonoIcon name="coffee" size={13} />
              <span>KHỞI NGHIỆP THÁNG 1/6 · VỐN MANG SANG: {vnd(state.cash)}</span>
            </p>
            <h2>Chọn Mô Hình Quán Cà Phê</h2>
            <p className="cf-modal-quote">
              Mỗi <strong>1 vòng bàn cờ (qua ô Xuất Phát) = 1 Tháng kinh doanh</strong>. Vượt Tháng 6 với <strong>Lãi ròng dương</strong> và <strong>Tiền mặt ròng ≥ 120M</strong> để qua màn!
            </p>
            <div className="cf-modal-choices">
              {COFFEE_MODELS.map(model => {
                const blocked = state.cash < model.setupCost && model.id !== 'cart'
                return (
                  <button
                    key={model.id}
                    type="button"
                    className="cf-choice-btn"
                    disabled={blocked}
                    onClick={() => dispatchWithFx({ type: 'select_model', modelId: model.id })}
                  >
                    <strong>
                      <MonoIcon name="operations" size={14} />
                      <span>{model.name} · Mở quán {shortM(model.setupCost)}</span>
                    </strong>
                    <small>{model.tagline}</small>
                    <small>Định phí {shortM(model.fixedCost)}/tháng · Giá {Math.round(model.avgTicket / 1000)}k/ly · Kho đầu {model.startingStockCups} ly</small>
                  </button>
                )
              })}
            </div>
          </section>
        </div>
      )}

      {/* MODAL TÌNH HUỐNG KHI DỪNG Ô TRONG THÁNG */}
      {state.phase === 'encounter' && state.pendingEncounter && !animation && (
        <div className="cf-modal-backdrop">
          <section className="cf-modal-card" role="dialog" aria-modal="true" aria-label={state.pendingEncounter.title}>
            <p className="cf-eyebrow">
              <MonoIcon name={tileIconName(state.pendingEncounter.kind)} size={13} />
              <span>{season.label} · Ô {state.position + 1}/18</span>
            </p>
            <h2>{state.pendingEncounter.title}</h2>
            <p className="cf-modal-quote">{state.pendingEncounter.description}</p>
            {state.pendingEncounter.facts && state.pendingEncounter.facts.length > 0 && (
              <div className="cf-facts-bar" aria-label="Thông số tính nhanh trước quyết định">
                {state.pendingEncounter.facts.map(fact => (
                  <div
                    key={fact.label}
                    className={`cf-fact-chip ${fact.tone === 'positive' ? 'is-positive' : fact.tone === 'negative' ? 'is-negative' : ''}`}
                  >
                    <small>{fact.label}</small>
                    <strong>{fact.value}</strong>
                  </div>
                ))}
              </div>
            )}
            <div className="cf-modal-choices">
              {state.pendingEncounter.choices.map(ch => {
                const notEnoughCash = (ch.cost ?? 0) > state.cash && ch.id !== 'pay_tax'
                const needCups = ch.id === 'accept_group' ? 120 : ch.id === 'small_group' ? 50 : 0
                const notEnoughStock = needCups > state.stockCups
                return (
                  <button
                    key={ch.id}
                    type="button"
                    className="cf-choice-btn"
                    disabled={notEnoughCash || notEnoughStock}
                    onClick={() => dispatchWithFx({ type: 'resolve_encounter', choiceId: ch.id })}
                  >
                    <strong>{ch.label}</strong>
                    <small>{ch.detail}</small>
                    {ch.impactChips && ch.impactChips.length > 0 && (
                      <span className="cf-impact-chips">
                        {ch.impactChips.map(chip => (
                          <span key={chip} className="cf-impact-chip">{chip}</span>
                        ))}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </section>
        </div>
      )}

      {/* MODAL XEM CHI TIẾT Ô KHI CHẠM TRÊN BÀN CỜ */}
      {inspectedTile && !animation && (
        <div className="cf-modal-backdrop">
          <section className="cf-modal-card" role="dialog" aria-modal="true">
            <div className="cf-sheet-header">
              <span className="cf-tag">
                <MonoIcon name={tileIconName(inspectedTile.kind)} size={12} />
                <span>Ô {inspectedTile.id + 1}/18</span>
              </span>
              <button type="button" className="cf-close-btn" onClick={() => setInspectedTileId(null)}>Đóng</button>
            </div>
            <h2>{inspectedTile.name}</h2>
            <p className="cf-modal-quote">{inspectedTile.note}</p>
            <button type="button" className="cf-btn-secondary" onClick={() => setInspectedTileId(null)}>
              Trở về bàn cờ
            </button>
          </section>
        </div>
      )}

      {/* SHEET QUẢN LÝ TÚI ĐỒ (ICON ĐƠN SẮC MONOICON Ở TẤT CẢ TAB HUB) */}
      {drawerTab && (
        <div className="cf-sheet-backdrop">
          <section className="cf-sheet-card" role="dialog" aria-modal="true" aria-label={`Quản lý ${chapter.title}`}>
            <div className="cf-sheet-header">
              <div>
                <p className="cf-eyebrow">
                  <MonoIcon name="coffee" size={12} />
                  <span>{state.modelName || chapter.title} · {season.label}</span>
                </p>
                <h2>Túi Đồ Quán Cà Phê</h2>
              </div>
              <div className="cf-sheet-header__actions">
                <button type="button" className="cf-close-btn" aria-label="Đóng túi đồ" onClick={() => setDrawerTab(null)}>✕</button>
              </div>
            </div>

            <nav className="cf-tabs" aria-label="Tab Hub Quán Cà Phê">
              <button type="button" className={drawerTab === 'shop' ? 'is-active' : ''} onClick={() => setDrawerTab('shop')}>
                <MonoIcon name="coffee" size={15} />
                <span>Quán &amp; Kho</span>
              </button>
              <button type="button" className={drawerTab === 'bank' ? 'is-active' : ''} onClick={() => setDrawerTab('bank')}>
                <MonoIcon name="bank" size={15} />
                <span>Ngân hàng</span>
              </button>
              <button type="button" className={drawerTab === 'pnl' ? 'is-active' : ''} onClick={() => setDrawerTab('pnl')}>
                <MonoIcon name="report" size={15} />
                <span>Sổ Thu–Chi</span>
              </button>
            </nav>

            {drawerTab === 'shop' && (
              <div className="cf-list-stack">
                <article className="cf-card">
                  <header>
                    <strong>Vận hành hiện tại</strong>
                    <span className="cf-tag">
                      <MonoIcon name="star" size={11} />
                      <span>{state.rating.toFixed(1)} · Cấp {state.upgradeLevel}</span>
                    </span>
                  </header>
                  <div className="cf-stats-grid">
                    <span>Giá bán TB<strong>{Math.round(state.avgTicket / 1000)}k/ly</strong></span>
                    <span>Định phí / tháng<strong>{shortM(state.fixedCost)}</strong></span>
                    <span>Khách dự kiến<strong>{projected.demandCups} ly</strong></span>
                    <span>Công suất tối đa<strong>{state.maxCapacityCups} ly</strong></span>
                    <span>Kho nguyên liệu<strong>{state.stockCups} ly</strong></span>
                    <span>Điểm hòa vốn<strong>{projected.isBreakEven ? 'ĐÃ VƯỢT' : 'ĐANG LỖ'}</strong></span>
                  </div>
                </article>

                <article className="cf-card">
                  <header>
                    <strong>Nhập bổ sung nguyên liệu</strong>
                    <span className="cf-tag">
                      <MonoIcon name="box" size={11} />
                      <span>Kho còn {state.stockCups} ly</span>
                    </span>
                  </header>
                  <p>Giữ đủ kho để phục vụ trọn {projected.demandCups} ly khách tháng này khi qua ô Xuất Phát.</p>
                  <div className="cf-card-actions">
                    <button
                      type="button"
                      className="cf-btn-emerald"
                      disabled={state.phase !== 'rolling' || state.cash < 3_500_000}
                      onClick={() => dispatchWithFx({ type: 'buy_supply_pack', cups: 500, cost: 3_500_000 })}
                    >
                      +500 ly (−3.5M)
                    </button>
                    <button
                      type="button"
                      className="cf-btn-gold"
                      disabled={state.phase !== 'rolling' || state.cash < 6_000_000}
                      onClick={() => dispatchWithFx({ type: 'buy_supply_pack', cups: 950, cost: 6_000_000 })}
                    >
                      +950 ly (−6M)
                    </button>
                  </div>
                </article>
              </div>
            )}

            {drawerTab === 'bank' && (
              <div className="cf-list-stack">
                <article className="cf-card">
                  <header>
                    <strong>Quỹ dự phòng an toàn</strong>
                    <span>{vnd(state.savings)}</span>
                  </header>
                  <p>Sinh lãi 0,8% mỗi tháng, rút về tiền mặt bất kỳ lúc nào.</p>
                  <div className="cf-card-actions">
                    <button
                      type="button"
                      className="cf-btn-emerald"
                      disabled={state.phase !== 'rolling' || state.cash < 15_000_000}
                      onClick={() => dispatchWithFx({ type: 'deposit_savings', amount: 15_000_000 })}
                    >
                      Gửi +15M
                    </button>
                    <button
                      type="button"
                      className="cf-btn-secondary"
                      disabled={state.phase !== 'rolling' || state.savings <= 0}
                      onClick={() => dispatchWithFx({ type: 'withdraw_savings', amount: state.savings })}
                    >
                      Rút hết
                    </button>
                  </div>
                </article>

                <article className="cf-card">
                  <header>
                    <strong>Vốn vay kinh doanh (2%/tháng)</strong>
                    <span>{vnd(state.debt)}</span>
                  </header>
                  <p>Vay khi cần xoay vòng nhập hàng; nhớ trả bớt trước Tháng 6 để giữ Tiền mặt ròng ≥ 120M.</p>
                  <div className="cf-card-actions">
                    <button
                      type="button"
                      className="cf-btn-azure"
                      disabled={state.phase !== 'rolling' || state.debt + 20_000_000 > 120_000_000}
                      onClick={() => dispatchWithFx({ type: 'take_loan', amount: 20_000_000 })}
                    >
                      Vay +20M
                    </button>
                    <button
                      type="button"
                      className="cf-btn-gold"
                      disabled={state.phase !== 'rolling' || state.debt <= 0 || state.cash < Math.min(state.debt, 20_000_000)}
                      onClick={() => dispatchWithFx({ type: 'repay_loan', amount: Math.min(state.debt, 20_000_000) })}
                    >
                      Trả 20M
                    </button>
                  </div>
                </article>
              </div>
            )}

            {drawerTab === 'pnl' && (
              <div className="cf-list-stack">
                <article className="cf-card">
                  <header>
                    <strong>Dự kiến Tháng {state.month}/{state.totalMonths}</strong>
                    <span className="cf-tag">{season.label}</span>
                  </header>
                  <p>{season.headline}</p>
                  <div className="cf-stats-grid">
                    <span>Doanh thu dự kiến<strong>+{shortM(projected.revenue)}</strong></span>
                    <span>Định phí + biến phí<strong>−{shortM(projected.fixedCost + projected.variableCost)}</strong></span>
                    <span>Lãi dự kiến<strong className={projected.projectedProfit < 0 ? 'cf-red' : 'cf-green'}>{projected.projectedProfit >= 0 ? '+' : ''}{vnd(projected.projectedProfit)}</strong></span>
                    <span>Tiền mặt ròng<strong>{vnd(netCash)}</strong></span>
                  </div>
                </article>

                {(state.pendingObligations ?? 0) > 0 && (
                  <div className="cf-obligation-banner" role="status">
                    <MonoIcon name="report" size={16} />
                    <div>
                      <strong>Nghĩa vụ hoãn trả qua Xuất Phát: −{vnd(state.pendingObligations ?? 0)}</strong>
                      <span>Khoản thuế, hóa đơn hoặc thuê thiết bị hoãn trả sẽ tự động khấu trừ khi chốt tháng này.</span>
                    </div>
                  </div>
                )}

                {state.reports.length > 0 && (
                  <article className="cf-card">
                    <header>
                      <strong>Tổng hợp các Tháng đã chốt</strong>
                      <span className="cf-tag">{state.reports.length} tháng</span>
                    </header>
                    <div className="cf-summary-table-wrap">
                      <table className="cf-summary-table">
                        <thead>
                          <tr>
                            <th>Tháng</th>
                            <th>Đã bán</th>
                            <th>Doanh thu</th>
                            <th>Lãi ròng</th>
                          </tr>
                        </thead>
                        <tbody>
                          {state.reports.map(r => (
                            <tr key={r.month}>
                              <td>
                                T{r.month}
                                {(r.obligationsPaid ?? 0) > 0 && (
                                  <small className="cf-red">−{fmtCompactM(r.obligationsPaid)} hoãn</small>
                                )}
                              </td>
                              <td>{r.cupsSold}/{r.demandCups}</td>
                              <td className="cf-green">+{fmtCompactM(r.revenue)}</td>
                              <td className={r.netProfit < 0 ? 'cf-red' : 'cf-green'}>
                                {fmtSignedM(r.netProfit)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </article>
                )}

                <article className="cf-card">
                  <header>
                    <strong>Sổ Ghi Chép Kế Toán</strong>
                    <span className="cf-tag">{(state.ledger ?? []).length} bút toán</span>
                  </header>
                  {(state.ledger ?? []).length > 0 ? (
                    <div className="cf-ledger-list">
                      {(state.ledger ?? []).slice(0, 18).map(entry => (
                        <details key={entry.seq} className="cf-ledger-item">
                          <summary className="cf-ledger-summary">
                            <span className="cf-ledger-summary__main">
                              <small>#{entry.seq} · Tháng {entry.month} · {entry.tileName}</small>
                              <strong>{entry.title} — {entry.decision}</strong>
                            </span>
                            <span className={`cf-ledger-delta ${entry.cashDelta > 0 ? 'cf-green' : entry.cashDelta < 0 ? 'cf-red' : ''}`}>
                              {fmtSignedM(entry.cashDelta)}
                            </span>
                          </summary>
                          <div className="cf-ledger-body">
                            <div className="cf-ledger-grid">
                              <div className="cf-ledger-kv">
                                <span>Tiền trước</span>
                                <strong>{vnd(entry.cashBefore)}</strong>
                              </div>
                              <div className="cf-ledger-kv">
                                <span>Tiền sau</span>
                                <strong>{vnd(entry.cashAfter)}</strong>
                              </div>
                              <div className="cf-ledger-kv">
                                <span>Tiền mặt ròng</span>
                                <strong>{vnd(entry.netCashAfter)}</strong>
                              </div>
                              <div className="cf-ledger-kv">
                                <span>Nợ / Hoãn START</span>
                                <strong>{fmtCompactM(entry.debtAfter)} / {fmtCompactM(entry.obligationAfter)}</strong>
                              </div>
                            </div>
                            <p className="cf-ledger-note">{entry.note}</p>
                          </div>
                        </details>
                      ))}
                    </div>
                  ) : (
                    <ul className="cf-feed-list">
                      {state.feed.slice(0, 6).map((item, idx) => <li key={`${idx}-${item}`}>{item}</li>)}
                    </ul>
                  )}
                </article>
              </div>
            )}
          </section>
        </div>
      )}

      {/* HÓA ĐƠN THU–CHI KHI ĐI QUA Ô XUẤT PHÁT (CHỐT 1 THÁNG) */}
      {state.phase === 'month_report' && state.lastMonthReport && !animation && (
        <div className="cf-modal-backdrop">
          <section className="cf-modal-card cf-modal-card--pnl" role="dialog" aria-modal="true" aria-label="Sổ Thu Chi Cuối Tháng">
            <p className="cf-eyebrow">
              <MonoIcon name="report" size={13} />
              <span>QUA Ô XUẤT PHÁT · SỔ THU–CHI THÁNG {state.lastMonthReport.month}/{state.totalMonths}</span>
            </p>
            <h2>{state.lastMonthReport.seasonLabel}</h2>
            <dl className="cf-report-dl">
              <div>
                <dt>Khách hỏi / Đã bán</dt>
                <dd>{state.lastMonthReport.demandCups} / {state.lastMonthReport.cupsSold} ly</dd>
              </div>
              {state.lastMonthReport.missedCups > 0 && (
                <div>
                  <dt>Khách lỡ vì thiếu kho</dt>
                  <dd className="cf-red">−{state.lastMonthReport.missedCups} ly (−0,25★)</dd>
                </div>
              )}
              <div><dt>Doanh thu bán nước</dt><dd className="cf-green">+{vnd(state.lastMonthReport.revenue)}</dd></div>
              <div><dt>Định phí (Mặt bằng &amp; Nhân viên)</dt><dd>−{vnd(state.lastMonthReport.fixedCost)}</dd></div>
              <div><dt>Chi phí phục vụ &amp; bao bì</dt><dd>−{vnd(state.lastMonthReport.variableCost)}</dd></div>
              <div><dt>Lãi vay / Quỹ dự phòng</dt><dd>{vnd(state.lastMonthReport.savingsInterest - state.lastMonthReport.loanInterest)}</dd></div>
              {(state.lastMonthReport.obligationsPaid ?? 0) > 0 && (
                <div>
                  <dt>Nghĩa vụ hoãn trả đã trừ</dt>
                  <dd className="cf-red">−{vnd(state.lastMonthReport.obligationsPaid)}</dd>
                </div>
              )}
              <div>
                <dt>Lãi / Lỗ ròng tháng</dt>
                <dd className={state.lastMonthReport.netProfit < 0 ? 'cf-red' : 'cf-green'}>
                  {state.lastMonthReport.netProfit >= 0 ? '+' : ''}{vnd(state.lastMonthReport.netProfit)}
                </dd>
              </div>
              <div><dt>Kho còn / Tiền mặt ròng</dt><dd>{state.lastMonthReport.stockAfter} ly · {shortM(netCash)}</dd></div>
            </dl>
            <p className="cf-advisor-note">{state.lastMonthReport.advisorNote}</p>
            <button type="button" className="cf-btn-gold" onClick={() => dispatchWithFx({ type: 'continue_month' })}>
              {state.month >= state.totalMonths || state.outcome === 'bankrupt'
                ? 'Xem Tổng Kết 6 Tháng →'
                : `Sang Tháng ${state.month + 1}/6 →`}
            </button>
          </section>
        </div>
      )}

      {/* TỔNG KẾT CHƯƠNG 2 */}
      {state.phase === 'finished' && (
        <div className="cf-modal-backdrop">
          <section className="cf-modal-card" role="dialog" aria-modal="true" aria-label="Tổng kết Chương 2">
            <div className="cf-sheet-header">
              <p className="cf-eyebrow">KẾT QUẢ CHƯƠNG 2 · 6 THÁNG F&amp;B</p>
              <span className="cf-stars-row" aria-label={`${state.stars} sao`}>
                {[1, 2, 3].map(idx => (
                  <MonoIcon
                    key={idx}
                    name="star"
                    size={16}
                    style={{ opacity: idx <= state.stars ? 1 : 0.28 }}
                  />
                ))}
              </span>
            </div>
            <h2>{state.rankTitle}</h2>
            <div className="cf-goals-checklist">
              <div className={state.outcome !== 'bankrupt' ? 'is-ok' : 'is-miss'}>
                <span>1. Không phá sản suốt 6 tháng</span>
                <MonoIcon name="check" size={14} />
              </div>
              <div className={(state.lastMonthReport?.netProfit ?? 0) > 0 ? 'is-ok' : 'is-miss'}>
                <span>2. Tháng 6 có Lãi ròng dương</span>
                <strong>{vnd(state.lastMonthReport?.netProfit ?? 0)}</strong>
              </div>
              <div className={netCash >= COFFEE_WIN_GOALS.minNetCash ? 'is-ok' : 'is-miss'}>
                <span>3. Tiền mặt ròng ≥ 120M VND</span>
                <strong>{vnd(netCash)}</strong>
              </div>
            </div>
            <p className="cf-advisor-note">
              Mang 100% sang Chương 3: <strong>{vnd(state.cash)}</strong> tiền mặt · <strong>{vnd(state.debt)}</strong> nợ · Quán đạt <strong>{state.rating.toFixed(1)}★</strong>.
            </p>
            <button type="button" className="cf-btn-gold" onClick={handleReplayClick}>Chơi lại Chương 2</button>
            <button type="button" className="cf-btn-secondary" onClick={onBack}>Về bản đồ chương</button>
          </section>
        </div>
      )}
    </>
  )

  return (
    <MobileContainer overlay={overlay}>
      <BoardView
        currentTileIndex={displayTileIndex}
        tileCoordinates={boardCoordinates}
        lap={state.month}
        totalLaps={state.totalMonths}
        isPawnMoving={animation === 'moving'}
        isDancing={!animation && state.phase === 'finished' && state.outcome === 'won'}
        shakeScreen={state.outcome === 'bankrupt' || state.debt > 40_000_000}
        onSelectTile={index => {
          sound.playClick()
          setInspectedTileId(index)
        }}
      >
        <Dice3D
          value={state.lastDice ?? 1}
          isRolling={animation === 'dice'}
          isPawnMoving={animation === 'moving'}
          onRollClick={handleRollClick}
          disabled={rollDisabled}
          isUpOnLawn={Boolean(animation) || state.lastDice !== null}
        />
        <FloatingMoney particles={particles} />
        {diceSealValue !== null && (
          <div className="dice-toss-burst-container">
            <div className="dice-toss-burst-number">
              <span>+{diceSealValue}</span>
            </div>
          </div>
        )}
      </BoardView>
    </MobileContainer>
  )
}
