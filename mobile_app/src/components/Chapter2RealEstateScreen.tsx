import { useEffect, useRef, useState } from 'react'
import type { ChapterDefinition } from '../../../src/data/chapters.ts'
import {
  canRenovateProperty,
  computeCreditGrade,
  computeDebtRatio,
  computeEffectiveRoundRent,
  computeNetWorth,
  computePropertyLtv,
  computeRenovationCost,
  computeTotalDebt,
  getRealEstateCoachBrief,
  maxAllowedLtv,
  REAL_ESTATE_TILES,
  reduceRealEstateRun,
  WIN_GOALS,
  ZONE_LABELS,
  type LegalGrade,
  type RealEstateAction,
  type RealEstateRunState,
} from '../../../src/game/chapter2-realestate/index.ts'
import tilesB18Data from '../data/tiles-b18.json'
import { sound } from '../utils/audio'
import { BoardView } from './BoardView'
import { BottomControls } from './BottomControls'
import { Dice3D } from './Dice3D'
import { FloatingMoney, type MoneyParticle } from './FloatingMoney'
import { MobileContainer } from './MobileContainer'
import { TopHud } from './TopHud'
import './chapter2-realestate.css'

const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`
const shortM = (value: number) => `${Math.round(value / 1_000_000).toLocaleString('vi-VN')}M`
const delay = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms))

const LEGAL_LABELS: Record<LegalGrade, string> = {
  pink_book: 'Sổ hồng',
  red_book: 'Sổ đỏ',
  shared_book: 'Sổ chung',
  handwritten: 'Giấy tay',
  planning_hold: 'Quy hoạch treo',
}

function HpiSparkline({ values }: { values: readonly number[] }) {
  const min = Math.min(...values, 85)
  const max = Math.max(...values, 165)
  const span = Math.max(1, max - min)
  const w = 260
  const pts = values.map((v, idx) => {
    const x = values.length <= 1 ? w / 2 : 14 + (idx / (values.length - 1)) * (w - 28)
    const y = 52 - ((v - min) / span) * 38
    return { x, y, v, idx }
  })
  const line = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  return (
    <figure className="re-hpi-chart" aria-label="Biểu đồ chỉ số giá bất động sản qua các vòng">
      <figcaption>
        <span>Chỉ số giá BĐS (HPI)</span>
        <small>Hiện tại: {values.at(-1) ?? 100}</small>
      </figcaption>
      <svg viewBox={`0 0 ${w} 68`} role="img" aria-label="Đường biến động HPI">
        <polyline fill="none" stroke="#fde047" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" points={line} />
        {pts.map(p => (
          <g key={p.idx}>
            <circle cx={p.x} cy={p.y} r="3.4" fill="#fef08a" stroke="#1b5e55" strokeWidth="1.4" />
            <text x={p.x} y="64" textAnchor="middle" fill="#bae6fd" fontSize="8.5">V{p.idx + 1}</text>
          </g>
        ))}
      </svg>
    </figure>
  )
}

export function Chapter2RealEstateScreen({
  chapter,
  state,
  aiCompanionExtended = false,
  isMuted = false,
  onToggleMute,
  onOpenSettings,
  onDispatch,
  onBack,
  onReplay,
  onOpenInventory,
  onOpenRules,
  onOpenPro,
}: {
  chapter: ChapterDefinition
  state: RealEstateRunState
  aiCompanionExtended?: boolean
  isMuted?: boolean
  onToggleMute?: () => void
  onOpenSettings?: () => void
  onDispatch: (action: RealEstateAction) => void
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
  const [landedModalOpen, setLandedModalOpen] = useState(false)
  const [inspectedTileId, setInspectedTileId] = useState<number | null>(null)
  const [drawerTab, setDrawerTab] = useState<'assets' | 'loans' | 'news' | null>(null)
  const [loanPct, setLoanPct] = useState<number>(60)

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

  const dispatchWithFx = (action: RealEstateAction) => {
    sound.playClick()
    const preview = reduceRealEstateRun(state, action)
    const cashDelta = preview.cash - state.cash
    if (cashDelta !== 0) spawnCashParticle(cashDelta)
    onDispatch(action)
  }

  const rollDisabled = Boolean(animation) || state.phase !== 'playing' || state.rolledThisRound

  const handleRollClick = async () => {
    if (busyRef.current || rollDisabled) return
    busyRef.current = true
    const token = ++generationRef.current
    const prevPos = state.position
    const prevCash = state.cash

    sound.unlockAudio()
    sound.playDiceRoll()
    sound.triggerHaptic('medium')

    setLandedModalOpen(false)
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
      const nextTile = (prevPos + step) % REAL_ESTATE_TILES.length
      sound.playHop()
      sound.triggerHaptic('light')
      setAnimatedTile(nextTile)
      await delay(220)
      if (token !== generationRef.current) return
    }

    busyRef.current = false
    setAnimation(null)
    const settled = latestStateRef.current
    if (settled.phase === 'playing') {
      sound.playEventShow()
      setLandedModalOpen(true)
    } else if (settled.phase === 'event') {
      sound.playAlert()
    }
  }

  const handleReplayClick = () => {
    generationRef.current += 1
    busyRef.current = false
    setAnimation(null)
    setDiceSealValue(null)
    setParticles([])
    setLandedModalOpen(false)
    setInspectedTileId(null)
    setDrawerTab(null)
    onReplay()
  }

  const boardCoordinates = tilesB18Data.map((tile, i) => {
    const reTile = REAL_ESTATE_TILES[i]
    return {
      ...tile,
      index: i,
      type: reTile?.kind ?? tile.type,
      label: reTile?.shortName ?? tile.label,
      category: reTile?.kind === 'risk' || reTile?.kind === 'tax_property'
        ? 'shock'
        : reTile?.kind === 'property'
          ? 'investment'
          : 'income',
    }
  })

  const ownerPinMap = new Map<number, { tileId: number; count: number; danger: boolean; x: number; y: number }>()
  for (const prop of state.properties) {
    const coord = tilesB18Data[prop.tileId]
    if (!coord) continue
    const danger = computePropertyLtv(state, prop) >= 0.85
    const existing = ownerPinMap.get(prop.tileId)
    if (existing) {
      existing.count += 1
      existing.danger = existing.danger || danger
    } else {
      ownerPinMap.set(prop.tileId, { tileId: prop.tileId, count: 1, danger, x: coord.x, y: coord.y })
    }
  }

  const netWorth = computeNetWorth(state)
  const totalDebt = computeTotalDebt(state)
  const debtRatio = computeDebtRatio(state)
  const creditGrade = computeCreditGrade(state.creditScore)
  const landed = REAL_ESTATE_TILES[state.position] ?? REAL_ESTATE_TILES[0]
  const landedOwned = state.properties.some(p => p.tileId === landed.id)
  const landedPrice = state.tilePrices[landed.id] ?? landed.basePrice ?? 0
  const maxLtv = landed.legal ? maxAllowedLtv(state, landed.legal) : 0
  const effectiveLoanPct = Math.min(loanPct, maxLtv)
  const downNeeded = landedPrice > 0
    ? landedPrice - Math.round((landedPrice * effectiveLoanPct) / 100) + Math.round(landedPrice * 0.018) + (effectiveLoanPct > 0 ? Math.round((landedPrice * effectiveLoanPct / 100) * 0.005) : 0)
    : 0
  const coach = aiCompanionExtended ? getRealEstateCoachBrief(state) : null
  const displayTileIndex = animation ? animatedTile : state.position
  const inspectedTile = inspectedTileId !== null ? REAL_ESTATE_TILES[inspectedTileId] ?? null : null
  const inspectedPrice = inspectedTile ? (state.tilePrices[inspectedTile.id] ?? inspectedTile.basePrice ?? 0) : 0

  const overlay = (
    <>
      <TopHud
        cash={state.cash}
        debt={totalDebt}
        lawfulProceeds={netWorth}
        targetGoal={WIN_GOALS.minNetWorth}
        lap={state.round}
        totalLaps={state.totalRounds}
        isMuted={isMuted}
        onToggleMute={onToggleMute}
        onHome={onBack}
        onOpenSettings={onOpenSettings}
      />

      {/* DẢI VĨ MÔ GỌN NGAY DƯỚI TOP HUD */}
      <button
        type="button"
        className={`re-macro-ribbon ${state.marginCall ? 'is-danger' : ''}`}
        onClick={() => {
          sound.playClick()
          setDrawerTab('news')
        }}
        title="Chạm để mở Bản tin thị trường & Cố vấn"
      >
        <span className="re-macro-ribbon__chips">
          <span className="re-chip re-chip--amber">HPI {state.macro.hpi}</span>
          <span className="re-chip re-chip--cyan">Lãi {(state.macro.baseRateBps / 100).toFixed(1)}%</span>
          <span className="re-chip re-chip--mint">TK {state.macro.marketLiquidityPct}%</span>
          <span className={`re-chip ${state.macro.fomo >= 75 || state.marginCall ? 're-chip--rose' : ''}`}>
            {state.marginCall ? '⚠️ GỌI NỢ' : `FOMO ${state.macro.fomo} · TD ${creditGrade}`}
          </span>
        </span>
        <span className="re-macro-ribbon__cta">HĐ ({state.actionsLeft}) ▸</span>
      </button>

      {/* NÚT CHỐT VÒNG NỔI PHÍA TRÊN BOTTOM CONTROLS */}
      {state.rolledThisRound && state.phase === 'playing' && !animation && (
        <button
          type="button"
          className="re-end-round-cta"
          onClick={() => {
            setLandedModalOpen(false)
            dispatchWithFx({ type: 'end_round' })
          }}
        >
          Chốt Vòng {state.round}/{state.totalRounds} (Thu thuê &amp; Trả lãi) →
        </button>
      )}

      <BottomControls
        onRollDice={handleRollClick}
        canRoll={!rollDisabled}
        isRolling={animation === 'dice'}
        lastDiceValue={state.lastDice ?? undefined}
        onOpenBag={() => {
          setLandedModalOpen(false)
          setDrawerTab('assets')
        }}
        onOpenGuide={onOpenRules}
      />

      {/* MODAL HÀNH ĐỘNG Ô VỪA DỪNG */}
      {landedModalOpen && state.phase === 'playing' && !animation && !drawerTab && inspectedTileId === null && (
        <div className="re-modal-backdrop">
          <section className="re-modal-card" role="dialog" aria-modal="true" aria-label={landed.name}>
            <div className="re-sheet-header">
              <span className={`re-tag re-tag--${landed.zone}`}>{ZONE_LABELS[landed.zone]}</span>
              <button type="button" className="re-close-btn" onClick={() => setLandedModalOpen(false)}>Đóng</button>
            </div>
            <h2>{landed.name}</h2>
            <p className="re-modal-quote">{landed.note}</p>

            {landed.kind === 'property' && !landedOwned && (
              <div className="re-buy-box">
                <div className="re-buy-stats">
                  <span>Giá thị trường: <strong>{vnd(landedPrice)}</strong></span>
                  <span>Pháp lý: <strong>{landed.legal ? LEGAL_LABELS[landed.legal] : '—'}</strong></span>
                  <span>Thuê/vòng: <strong>{((landed.rentYieldBps ?? 0) / 100).toFixed(1)}%</strong></span>
                  <span>HĐ còn lại: <strong>{state.actionsLeft}</strong></span>
                </div>
                {maxLtv > 0 ? (
                  <div className="re-ltv-picker" aria-label="Chọn mức vay thế chấp">
                    {[0, 50, maxLtv].filter((v, idx, arr) => arr.indexOf(v) === idx).map(pct => (
                      <button
                        key={pct}
                        type="button"
                        className={effectiveLoanPct === pct ? 'is-active' : ''}
                        onClick={() => setLoanPct(pct)}
                      >
                        {pct === 0 ? 'Tiền mặt 100%' : `Vay ${pct}%`}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="re-muted-note">Tài sản chưa đủ điều kiện vay ngân hàng (hoặc tín dụng đang đóng băng).</p>
                )}
                <button
                  type="button"
                  className="re-btn-gold"
                  disabled={state.actionsLeft <= 0 || state.cash < downNeeded}
                  onClick={() => {
                    dispatchWithFx({ type: 'buy_property', tileId: landed.id, loanPercent: effectiveLoanPct })
                    setLandedModalOpen(false)
                  }}
                >
                  Mua ngay · Trả trước {vnd(downNeeded)}
                </button>
              </div>
            )}

            {landed.kind === 'property' && landedOwned && (
              <button
                type="button"
                className="re-btn-emerald"
                onClick={() => {
                  setLandedModalOpen(false)
                  setDrawerTab('assets')
                }}
              >
                Bạn đã sở hữu ô này · Mở Quản lý Cải tạo &amp; Thuê →
              </button>
            )}

            {landed.kind === 'exchange' && (
              <div className="re-exchange-list">
                <strong>Sàn BĐS: Chọn lô đang rao bán trong thành phố</strong>
                {REAL_ESTATE_TILES.filter(t => t.kind === 'property' && !state.properties.some(p => p.tileId === t.id)).slice(0, 5).map(t => {
                  const p = state.tilePrices[t.id] ?? t.basePrice ?? 0
                  const cap = t.legal ? maxAllowedLtv(state, t.legal) : 0
                  const reqCash = p - Math.round((p * Math.min(50, cap)) / 100) + Math.round(p * 0.018)
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className="re-btn-azure"
                      disabled={state.actionsLeft <= 0 || state.cash < reqCash}
                      onClick={() => {
                        dispatchWithFx({ type: 'buy_property', tileId: t.id, loanPercent: Math.min(50, cap) })
                        setLandedModalOpen(false)
                      }}
                    >
                      {t.shortName} ({shortM(p)} · cần {shortM(reqCash)})
                    </button>
                  )
                })}
              </div>
            )}

            {landed.kind === 'bank' && (
              <button
                type="button"
                className="re-btn-azure"
                onClick={() => {
                  setLandedModalOpen(false)
                  setDrawerTab('loans')
                }}
              >
                Mở Quầy Ngân Hàng Cô Lan (Vay / Trả nợ / Tiết kiệm) →
              </button>
            )}

            {landed.kind === 'planning' && (
              <button
                type="button"
                className="re-btn-emerald"
                onClick={() => {
                  setLandedModalOpen(false)
                  setDrawerTab('assets')
                }}
              >
                Mở Tài sản để Thẩm định Pháp lý (−8M) →
              </button>
            )}

            <button type="button" className="re-btn-secondary" onClick={() => setLandedModalOpen(false)}>
              Tiếp tục trên bàn cờ
            </button>
          </section>
        </div>
      )}

      {/* MODAL XEM CHI TIẾT Ô BẤT KỲ TRÊN BÀN CỜ */}
      {inspectedTile && !animation && (
        <div className="re-modal-backdrop">
          <section className="re-modal-card" role="dialog" aria-modal="true">
            <div className="re-sheet-header">
              <span className={`re-tag re-tag--${inspectedTile.zone}`}>
                Ô {inspectedTile.id + 1}/18 · {ZONE_LABELS[inspectedTile.zone]}
              </span>
              <button type="button" className="re-close-btn" onClick={() => setInspectedTileId(null)}>Đóng</button>
            </div>
            <h2>{inspectedTile.name}</h2>
            <p className="re-modal-quote">{inspectedTile.note}</p>
            {inspectedTile.kind === 'property' && (
              <div className="re-buy-stats">
                <span>Giá thị trường: <strong>{vnd(inspectedPrice)}</strong></span>
                <span>Pháp lý: <strong>{inspectedTile.legal ? LEGAL_LABELS[inspectedTile.legal] : '—'}</strong></span>
                <span>Thuê gốc: <strong>{((inspectedTile.rentYieldBps ?? 0) / 100).toFixed(1)}%/vòng</strong></span>
                <span>Trạng thái: <strong>{state.properties.some(p => p.tileId === inspectedTile.id) ? 'Đang sở hữu' : 'Chưa có chủ'}</strong></span>
              </div>
            )}
            {inspectedTile.id === state.position && state.phase === 'playing' && (
              <button
                type="button"
                className="re-btn-gold"
                onClick={() => {
                  setInspectedTileId(null)
                  setLandedModalOpen(true)
                }}
              >
                Mở thao tác tại ô đang đứng →
              </button>
            )}
          </section>
        </div>
      )}

      {/* SHEET TÚI ĐỒ CHƯƠNG 2 (TÀI SẢN / SỔ NỢ / BẢN TIN & PRO COACH) */}
      {drawerTab && (
        <div className="re-sheet-backdrop">
          <section className="re-sheet-card" role="dialog" aria-modal="true" aria-label={`Quản lý ${chapter.title}`}>
            <div className="re-sheet-header">
              <div>
                <p className="re-eyebrow">QUẢN LÝ ĐỊA ỐC · HÀNH ĐỘNG CÒN {state.actionsLeft}</p>
                <h2>Túi Đồ Chương 2</h2>
              </div>
              <div className="re-sheet-header__actions">
                {onOpenInventory && (
                  <button
                    type="button"
                    className="re-mini-link-btn"
                    onClick={() => {
                      setDrawerTab(null)
                      onOpenInventory()
                    }}
                  >
                    Ví xuyên suốt
                  </button>
                )}
                <button type="button" className="re-close-btn" aria-label="Đóng túi đồ" onClick={() => setDrawerTab(null)}>✕</button>
              </div>
            </div>

            {state.marginCall && (
              <aside className="re-alert-banner" role="alert">
                <strong>Cảnh báo GỌI NỢ (Margin Call)!</strong> Tài sản vượt LTV 85%. Hãy trả bớt gốc ở Sổ Nợ hoặc bán tài sản trước hết vòng {state.marginCall.deadlineRound}.
              </aside>
            )}

            <nav className="re-tabs" aria-label="Tab quản lý Chương 2">
              <button type="button" className={drawerTab === 'assets' ? 'is-active' : ''} onClick={() => setDrawerTab('assets')}>
                Tài sản ({state.properties.length})
              </button>
              <button type="button" className={drawerTab === 'loans' ? 'is-active' : ''} onClick={() => setDrawerTab('loans')}>
                Sổ Nợ ({state.loans.length})
              </button>
              <button type="button" className={drawerTab === 'news' ? 'is-active' : ''} onClick={() => setDrawerTab('news')}>
                Bản tin &amp; Pro
              </button>
            </nav>

            {drawerTab === 'assets' && (
              <div className="re-list-stack">
                {state.properties.length === 0 ? (
                  <p className="re-empty">Chưa sở hữu BĐS nào. Tung xúc xắc 3D để ghé các ô đất hoặc Sàn BĐS (ô 11), mục tiêu kết chương ≥ {WIN_GOALS.minProperties} BĐS.</p>
                ) : state.properties.map(prop => {
                  const ltv = computePropertyLtv(state, prop)
                  const pending = state.pendingSales.some(s => s.propertyUid === prop.uid)
                  const estRent = computeEffectiveRoundRent(state, prop)
                  const renoLevel = prop.renovationLevel ?? 0
                  const leaseMode = prop.leaseMode ?? 'short_term'
                  const leaseLockUntil = prop.leaseLockedUntilRound ?? 0
                  const leaseLocked = leaseMode === 'long_term' && state.round < leaseLockUntil
                  const isRentable = prop.propertyClass !== 'land' && prop.rentYieldBps > 0 && !prop.isSunrise
                  const renoCost = computeRenovationCost(prop)
                  const canReno = canRenovateProperty(state, prop)

                  return (
                    <article key={prop.uid} className={`re-card ${ltv >= 0.85 ? 'is-danger-card' : ''}`}>
                      <header>
                        <strong>{prop.name}</strong>
                        <span className={`re-tag re-tag--${prop.zone}`}>{LEGAL_LABELS[prop.legal]}</span>
                      </header>
                      {(renoLevel > 0 || isRentable) && (
                        <div className="re-card-badges">
                          {renoLevel > 0 && <span className="re-tag re-tag--reno">Cải tạo Cấp {renoLevel}</span>}
                          {isRentable && (
                            <span className="re-tag re-tag--lease">
                              {leaseMode === 'long_term'
                                ? (leaseLocked ? `HĐ Dài hạn · khóa đến V${leaseLockUntil}` : 'HĐ Dài hạn · 95%')
                                : 'Thuê Ngắn hạn'}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="re-buy-stats">
                        <span>Giá hiện tại: <strong>{vnd(prop.currentPrice)}</strong></span>
                        <span>Giá mua: <strong>{vnd(prop.purchasePrice)}</strong></span>
                        <span>LTV nợ: <strong className={ltv >= 0.85 ? 'is-red' : ''}>{Math.round(ltv * 100)}%</strong></span>
                        <span>Thuê/vòng: <strong>+{vnd(estRent)}</strong></span>
                      </div>
                      <div className="re-card-actions">
                        {isRentable && (
                          renoLevel >= 2 ? (
                            <button type="button" className="re-btn-emerald" disabled>Tối đa C2</button>
                          ) : (
                            <button
                              type="button"
                              className="re-btn-emerald"
                              disabled={!canReno}
                              onClick={() => dispatchWithFx({ type: 'renovate_property', propertyUid: prop.uid })}
                            >
                              Cải tạo C{renoLevel + 1} (−{shortM(renoCost)})
                            </button>
                          )
                        )}
                        {isRentable && (
                          leaseMode === 'short_term' ? (
                            <button
                              type="button"
                              className="re-btn-azure"
                              disabled={state.phase !== 'playing' || pending || prop.frozenUntilRound >= state.round}
                              onClick={() => dispatchWithFx({ type: 'set_lease_mode', propertyUid: prop.uid, leaseMode: 'long_term' })}
                            >
                              Chuyển HĐ Dài hạn (95% · khóa 2V)
                            </button>
                          ) : leaseLocked ? (
                            <button type="button" className="re-btn-azure" disabled>
                              HĐ Dài hạn (khóa đến V{leaseLockUntil})
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="re-btn-azure"
                              disabled={state.phase !== 'playing' || pending || prop.frozenUntilRound >= state.round}
                              onClick={() => dispatchWithFx({ type: 'set_lease_mode', propertyUid: prop.uid, leaseMode: 'short_term' })}
                            >
                              Chuyển Ngắn hạn
                            </button>
                          )
                        )}
                        {!prop.legalInspected && (
                          <button
                            type="button"
                            className="re-btn-secondary"
                            disabled={state.actionsLeft <= 0 || state.cash < 8_000_000}
                            onClick={() => dispatchWithFx({ type: 'inspect_legal', propertyUid: prop.uid })}
                          >
                            Thẩm định (−8M)
                          </button>
                        )}
                        <button
                          type="button"
                          className="re-btn-secondary"
                          disabled={pending || state.actionsLeft <= 0 || prop.frozenUntilRound >= state.round}
                          onClick={() => dispatchWithFx({ type: 'sell_property', propertyUid: prop.uid, fireSale: false })}
                        >
                          {pending ? 'Đang chờ bán' : `Bán thường (${state.macro.marketLiquidityPct}%)`}
                        </button>
                        <button
                          type="button"
                          className="re-btn-warn"
                          disabled={pending || state.actionsLeft <= 0 || prop.frozenUntilRound >= state.round}
                          onClick={() => dispatchWithFx({ type: 'sell_property', propertyUid: prop.uid, fireSale: true, fireDiscountPct: 20 })}
                        >
                          Bán gấp (-20%)
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}

            {drawerTab === 'loans' && (
              <div className="re-list-stack">
                <article className="re-card">
                  <header><strong>Tiết kiệm an toàn</strong><span>{vnd(state.savings)}</span></header>
                  <p>Sinh lãi ~{((state.macro.baseRateBps * 0.6) / 400).toFixed(2)}%/vòng, rút tức thì.</p>
                  <div className="re-card-actions">
                    <button type="button" className="re-btn-emerald" disabled={state.cash < 20_000_000} onClick={() => dispatchWithFx({ type: 'deposit_savings', amount: 20_000_000 })}>Gửi +20M</button>
                    <button type="button" className="re-btn-secondary" disabled={state.savings <= 0} onClick={() => dispatchWithFx({ type: 'withdraw_savings', amount: state.savings })}>Rút hết</button>
                  </div>
                </article>

                {!state.promoClaimed && state.round <= 2 && (
                  <button type="button" className="re-btn-gold" onClick={() => dispatchWithFx({ type: 'take_promo_loan' })}>
                    Nhận gói ưu đãi 150.000.000 VND (5% cố định 3V)
                  </button>
                )}

                <div className="re-card-actions">
                  <button
                    type="button"
                    className="re-btn-azure"
                    disabled={state.actionsLeft <= 0 || state.creditScore < 450 || state.macro.systemCredit === 'frozen'}
                    onClick={() => dispatchWithFx({ type: 'take_unsecured_loan', amount: 30_000_000 })}
                  >
                    Vay tín chấp +30M
                  </button>
                  {state.round >= 6 && (
                    <button type="button" className="re-btn-warn" onClick={() => dispatchWithFx({ type: 'take_black_loan', amount: 50_000_000 })}>
                      Vay nóng +50M (6%/V, −50 TD)
                    </button>
                  )}
                </div>

                {state.loans.length === 0 ? (
                  <p className="re-empty">Đang sạch nợ ngân hàng.</p>
                ) : state.loans.map(loan => (
                  <article key={loan.id} className="re-card">
                    <header>
                      <strong>{loan.label}</strong>
                      <span>{vnd(loan.balance)}</span>
                    </header>
                    <p>
                      {loan.fixedRateBps !== undefined
                        ? `Cố định ${(loan.fixedRateBps / 100).toFixed(1)}%/năm`
                        : `Thả nổi ${((state.macro.baseRateBps + loan.marginBps) / 100).toFixed(1)}%/năm`}
                      {loan.graceRoundsLeft > 0 ? ` · Còn ${loan.graceRoundsLeft} vòng ân hạn gốc` : ' · Đang trả 2% gốc/vòng'}
                    </p>
                    <div className="re-card-actions">
                      <button
                        type="button"
                        className="re-btn-secondary"
                        disabled={state.cash < Math.min(loan.balance, 20_000_000)}
                        onClick={() => dispatchWithFx({ type: 'repay_loan', loanId: loan.id, amount: Math.min(loan.balance, 20_000_000) })}
                      >
                        Trả 20M
                      </button>
                      <button
                        type="button"
                        className="re-btn-gold"
                        disabled={state.cash < loan.balance}
                        onClick={() => dispatchWithFx({ type: 'repay_loan', loanId: loan.id, amount: loan.balance })}
                      >
                        Tất toán ({shortM(loan.balance)})
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {drawerTab === 'news' && (
              <div className="re-list-stack">
                <article className="re-card">
                  <header><strong>Bản tin Vòng {state.round}/8</strong><span className="re-tag">{state.macro.phaseLabel}</span></header>
                  <p>{state.macro.headline}</p>
                  <div className="re-buy-stats">
                    <span>Điểm tín dụng: <strong>{state.creditScore} ({creditGrade})</strong></span>
                    <span>Tỷ lệ nợ: <strong>{Math.round(debtRatio * 100)}% (&lt; 60%)</strong></span>
                  </div>
                </article>

                <HpiSparkline values={state.hpiHistory} />

                {coach ? (
                  <aside className={`chapter-run__coach chapter-run__coach--${coach.severity}`}>
                    <span className="re-eyebrow">CỐ VẤN AI · PRO</span>
                    <strong>{coach.headline}</strong>
                    <p>{coach.detail}</p>
                    <ul className="re-coach-bullets">
                      {coach.bullets.map(b => <li key={b}>{b}</li>)}
                    </ul>
                  </aside>
                ) : (
                  <aside className="chapter-run__coach-teaser">
                    <span>Cố vấn AI phân tích LTV, FOMO &amp; thanh khoản · PRO</span>
                    {onOpenPro && <button type="button" onClick={onOpenPro}>Xem quyền lợi Pro</button>}
                  </aside>
                )}

                <article className="re-card">
                  <strong>Nhật ký gần đây</strong>
                  <ul className="re-feed-list">
                    {state.feed.slice(0, 6).map((item, idx) => <li key={`${idx}-${item}`}>{item}</li>)}
                  </ul>
                </article>
              </div>
            )}
          </section>
        </div>
      )}

      {/* OVERLAY: NPC DIALOGUE / MINI-BOSS SUNRISE V4 */}
      {(state.phase === 'intro_npc' || state.phase === 'sunrise_miniboss') && state.pendingNpc && (
        <div className="re-modal-backdrop">
          <section
            className={`re-modal-card ${state.phase === 'sunrise_miniboss' ? 're-modal-card--sunrise' : ''}`}
            role="dialog"
            aria-modal="true"
          >
            <p className="re-eyebrow">{state.pendingNpc.speaker}</p>
            <h2>{state.pendingNpc.title}</h2>
            <p className="re-modal-quote">{state.pendingNpc.dialogue}</p>
            <div className="re-modal-choices">
              {state.pendingNpc.choices.map(ch => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => dispatchWithFx(state.phase === 'sunrise_miniboss'
                    ? { type: 'resolve_sunrise', choiceId: ch.id as 'skip' | 'buy_1' | 'buy_2' | 'inspect_then_buy' }
                    : { type: 'resolve_npc', choiceId: ch.id })}
                >
                  <strong>{ch.label}</strong>
                  <small>{ch.detail}</small>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* OVERLAY: THẺ SỰ KIỆN */}
      {state.phase === 'event' && state.pendingEvent && (
        <div className="re-modal-backdrop">
          <section className="re-modal-card" role="dialog" aria-modal="true">
            <p className="re-eyebrow">THẺ SỰ KIỆN · {state.pendingEvent.category.toUpperCase()}</p>
            <h2>{state.pendingEvent.title}</h2>
            <p className="re-modal-quote">{state.pendingEvent.description}</p>
            <button type="button" className="re-btn-primary" onClick={() => dispatchWithFx({ type: 'resolve_event' })}>
              Xác nhận sự kiện →
            </button>
          </section>
        </div>
      )}

      {/* OVERLAY: BOSS 4 SÓNG (V8) */}
      {state.phase === 'boss_wave' && state.bossWave && (
        <div className="re-modal-backdrop">
          <section className="re-modal-card re-modal-card--boss" role="dialog" aria-modal="true">
            <p className="re-eyebrow">BOSS VÒNG 8 · VỠ BONG BÓNG</p>
            <h2>{state.bossWave.title}</h2>
            <p className="re-modal-quote">{state.bossWave.description}</p>
            <p className="re-boss-wallet">Tiền mặt hiện có: <strong>{vnd(state.cash)}</strong> · Nợ: <strong>{vnd(totalDebt)}</strong></p>

            {state.bossWave.wave === 1 && (
              <div className="re-modal-choices">
                <button type="button" onClick={() => dispatchWithFx({ type: 'resolve_boss_wave', choiceId: 'repay_half' })}>
                  <strong>Trả bớt 50% khoản nợ đầu tiên</strong><small>Giảm áp lực lãi suất thả nổi 12%.</small>
                </button>
                <button type="button" disabled={state.cash < 10_000_000} onClick={() => dispatchWithFx({ type: 'resolve_boss_wave', choiceId: 'fix_rate' })}>
                  <strong>Chốt lãi cố định 11% (Phí 10M)</strong><small>Khóa trần lãi cho toàn bộ dư nợ.</small>
                </button>
                <button type="button" onClick={() => dispatchWithFx({ type: 'resolve_boss_wave', choiceId: 'endure' })}>
                  <strong>Giữ nguyên tiền mặt vượt sóng</strong><small>Dành tiền cho Phiên Săn Đáy Sóng 4.</small>
                </button>
              </div>
            )}

            {state.bossWave.wave === 2 && (
              <div className="re-modal-choices">
                <button type="button" disabled={state.loans.length === 0} onClick={() => dispatchWithFx({ type: 'resolve_boss_wave', choiceId: 'pay_debt' })}>
                  <strong>Tất toán khoản nợ ưu tiên</strong><small>Ngăn bị gọi nợ phát mại khi giá rơi tiếp.</small>
                </button>
                <button type="button" disabled={state.properties.length === 0} onClick={() => dispatchWithFx({ type: 'resolve_boss_wave', choiceId: 'fire_sell' })}>
                  <strong>Bán tháo 1 tài sản giảm nợ</strong><small>Thoát hàng chiết khấu sâu để cắt lỗ.</small>
                </button>
                <button type="button" onClick={() => dispatchWithFx({ type: 'resolve_boss_wave', choiceId: 'endure' })}>
                  <strong>Cân đối bằng dòng tiền sẵn có</strong><small>Bước sang Sóng 3: Thanh khoản đóng băng.</small>
                </button>
              </div>
            )}

            {state.bossWave.wave === 3 && (
              <div className="re-modal-choices">
                <button type="button" onClick={() => dispatchWithFx({ type: 'resolve_boss_wave', choiceId: 'hold_steady' })}>
                  <strong>Kiên định giữ tiền qua đáy thanh khoản</strong><small>An toàn bước vào Sóng 4: Đấu giá phát mại.</small>
                </button>
                <button type="button" onClick={() => dispatchWithFx({ type: 'resolve_boss_wave', choiceId: 'black_loan_100' })}>
                  <strong>Vay nóng Anh Hai Cầm (+97M, −50 Điểm TD)</strong><small>Cảnh báo rủi ro: lãi cao kỷ lục nếu không trả.</small>
                </button>
              </div>
            )}

            {state.bossWave.wave === 4 && (
              <div className="re-modal-choices">
                {state.bossWave.foreclosureLots?.map(lot => (
                  <button
                    key={lot.id}
                    type="button"
                    disabled={state.cash < lot.auctionPrice}
                    onClick={() => dispatchWithFx({ type: 'resolve_boss_wave', choiceId: 'buy_lot', lotId: lot.id })}
                  >
                    <strong>Săn đáy: {lot.name}</strong>
                    <small>Giá phát mại: {vnd(lot.auctionPrice)} (Giá trị thị trường: {vnd(lot.marketValue)})</small>
                  </button>
                ))}
                <button type="button" className="re-btn-gold" onClick={() => dispatchWithFx({ type: 'resolve_boss_wave', choiceId: 'finish_boss' })}>
                  Tổng kết Chiến Dịch Chương 2 →
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* OVERLAY: BÁO CÁO DÒNG TIỀN CUỐI VÒNG */}
      {state.phase === 'round_report' && state.lastRoundReport && (
        <div className="re-modal-backdrop">
          <section className="re-modal-card" role="dialog" aria-modal="true">
            <p className="re-eyebrow">BÁO CÁO DÒNG TIỀN · VÒNG {state.lastRoundReport.round}/8</p>
            <h2>Kết Quả Vận Hành</h2>
            <dl className="re-report-dl">
              <div><dt>Tiền thuê &amp; tiết kiệm</dt><dd>+{vnd(state.lastRoundReport.rentIncome + state.lastRoundReport.savingsInterest)}</dd></div>
              <div><dt>Tiền bán BĐS thực thu</dt><dd>+{vnd(state.lastRoundReport.salesProceeds)}</dd></div>
              <div><dt>Lãi + gốc vay phải trả</dt><dd>−{vnd(state.lastRoundReport.interestPaid + state.lastRoundReport.principalPaid)}</dd></div>
              <div><dt>Bảo trì &amp; thuế</dt><dd>−{vnd(state.lastRoundReport.maintenanceAndTax)}</dd></div>
              <div><dt>Dòng tiền ròng</dt><dd className={state.lastRoundReport.netCashflow < 0 ? 'is-red' : 'is-green'}>{vnd(state.lastRoundReport.netCashflow)}</dd></div>
              <div><dt>Tài sản ròng sau vòng</dt><dd>{vnd(state.lastRoundReport.netWorthAfter)}</dd></div>
            </dl>
            <p className="re-advisor-note">{state.lastRoundReport.advisorNote}</p>
            <button type="button" className="re-btn-primary" onClick={() => dispatchWithFx({ type: 'next_round' })}>
              {state.round >= state.totalRounds ? 'Chốt Chương 2 →' : `Sang Vòng ${state.round + 1}/8 →`}
            </button>
          </section>
        </div>
      )}

      {/* OVERLAY: TỔNG KẾT CHƯƠNG 2 */}
      {state.phase === 'finished' && (
        <div className="re-modal-backdrop">
          <section className="re-modal-card" role="dialog" aria-modal="true">
            <p className="re-eyebrow">KẾT QUẢ CHƯƠNG 2 · {state.stars}★</p>
            <h2>{state.rankTitle}</h2>
            <div className="re-goals-checklist">
              <div className={netWorth >= WIN_GOALS.minNetWorth ? 'is-ok' : 'is-miss'}>
                <span>M1 · Tài sản ròng ≥ 260M</span>
                <strong>{vnd(netWorth)}</strong>
              </div>
              <div className={debtRatio < WIN_GOALS.maxDebtRatio ? 'is-ok' : 'is-miss'}>
                <span>M2 · Nợ/Tổng tài sản &lt; 60%</span>
                <strong>{Math.round(debtRatio * 100)}%</strong>
              </div>
              <div className={state.properties.length >= WIN_GOALS.minProperties ? 'is-ok' : 'is-miss'}>
                <span>M3 · Sở hữu ≥ 2 BĐS</span>
                <strong>{state.properties.length} BĐS</strong>
              </div>
            </div>
            <p className="re-advisor-note">
              Mang 100% sang Chương 3: <strong>{vnd(state.cash)}</strong> tiền mặt · <strong>{vnd(totalDebt)}</strong> nợ · Điểm tín dụng {state.creditScore}.
            </p>
            <div className="re-secondary-goals">
              {state.secondaryGoals.map(g => (
                <span key={g.id} className={g.achieved ? 'is-ok' : ''}>{g.achieved ? '✓ ' : '· '}{g.label}</span>
              ))}
            </div>
            <button type="button" className="re-btn-primary" onClick={handleReplayClick}>Chơi lượt mới</button>
            <button type="button" className="re-btn-secondary" onClick={onBack}>Về bản đồ chương</button>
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
        lap={state.round}
        totalLaps={state.totalRounds}
        isPawnMoving={animation === 'moving'}
        isDancing={!animation && state.phase === 'finished' && state.outcome === 'won'}
        shakeScreen={Boolean(state.marginCall) || state.phase === 'boss_wave'}
        onSelectTile={index => {
          sound.playClick()
          setInspectedTileId(index)
        }}
      >
        {[...ownerPinMap.values()].map(pin => (
          <div
            key={pin.tileId}
            className={`re-board-owner-pin ${pin.danger ? 'is-danger' : ''}`}
            style={{ left: `${pin.x}px`, top: `${pin.y - 24}px` }}
            aria-label={`Đang sở hữu ô ${pin.tileId + 1}`}
          >
            🏠{pin.count > 1 ? `×${pin.count}` : ''}
          </div>
        ))}
        <Dice3D
          value={state.lastDice ?? 1}
          isRolling={animation === 'dice'}
          isPawnMoving={animation === 'moving'}
          onRollClick={handleRollClick}
          disabled={rollDisabled}
          isUpOnLawn={Boolean(animation) || state.rolledThisRound}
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
