import { useEffect, useRef, useState } from 'react'
import type { ChapterDefinition } from '../../../src/data/chapters.ts'
import {
  computeAngelDilutionPct,
  computeAngelMaxRaiseVnd,
  computeAngelPreMoneyVnd,
  computeGrowthValuation,
  GROWTH_ECONOMICS,
  GROWTH_FOCUSES,
  GROWTH_ROUND_SCRIPTS,
  GROWTH_TILES,
  GROWTH_WIN_GOALS,
  reduceGrowthRun,
  type GrowthAction,
  type GrowthRunState,
  type GrowthTileKind,
} from '../../../src/game/chapter5-growth/index.ts'
import tilesB18Data from '../data/tiles-b18.json'
import { sound } from '../utils/audio'
import {
  computeRatioVnd,
  formatMillionsDraft,
  parseMillionsVnd,
  sanitizeMillionsInput,
  suggestInitialMillions,
} from '../utils/numericInput'
import { BoardView } from './BoardView'
import { BottomControls } from './BottomControls'
import { Dice3D } from './Dice3D'
import { FloatingMoney, type MoneyParticle } from './FloatingMoney'
import { MobileContainer } from './MobileContainer'
import { MonoIcon } from './MonoIcon'
import type { MonoIconName } from './mono-icon-types'
import { TopHud } from './TopHud'
import './chapter5-growth.css'

const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`
const shortM = (value: number) => {
  const m = value / 1_000_000
  return `${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '').replace('.', ',')}M`
}
const fmtB = (value: number) => `${(value / 1_000_000_000).toFixed(2).replace('.', ',')} Tỷ`
const delay = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms))

function tileIconName(kind: GrowthTileKind): MonoIconName {
  switch (kind) {
    case 'store_expand': return 'startup'
    case 'central_kitchen': return 'operations'
    case 'franchise_deal': return 'chapter'
    case 'angel_pitch': return 'growth'
    case 'bank': return 'bank'
    case 'qa_audit': return 'report'
    case 'brand_boost': return 'star'
    case 'supply_event': return 'box'
    case 'start':
    default:
      return 'star'
  }
}

function shouldHideGrowthPresetChoice(kind: GrowthTileKind, choiceId: string): boolean {
  if (kind === 'angel_pitch') return choiceId === 'angel_raise_250m'
  if (kind === 'bank') return choiceId === 'bank_loan' || choiceId === 'bank_repay'
  return false
}

function GrowthFundraiseForm({
  state,
  onSubmit,
}: {
  state: GrowthRunState
  onSubmit: (action: GrowthAction) => void
}) {
  const preMoney = computeAngelPreMoneyVnd(state)
  const maxRaise = computeAngelMaxRaiseVnd(state)
  const defaultDraft = formatMillionsDraft(Math.min(maxRaise, 300_000_000))
  const [millionsText, setMillionsText] = useState(defaultDraft)
  const [useExactMax, setUseExactMax] = useState(false)

  const parsedVnd = useExactMax ? maxRaise : parseMillionsVnd(millionsText)
  const isExceeding = parsedVnd > maxRaise
  const canConfirm = parsedVnd > 0 && !isExceeding
  const dilutionPct = canConfirm ? computeAngelDilutionPct(preMoney, parsedVnd) : 0
  const founderAfter = Math.max(0, Number((state.founderOwnershipPct - dilutionPct).toFixed(1)))
  const warnsFloor = founderAfter < GROWTH_WIN_GOALS.minFounderOwnershipPct

  const applyRatio = (ratio: number) => {
    const nextAmt = computeRatioVnd(maxRaise, ratio)
    if (nextAmt <= 0) return
    setUseExactMax(ratio >= 1)
    setMillionsText(formatMillionsDraft(nextAmt))
  }

  return (
    <div className="gr-trade-box">
      <div className="gr-trade-box__head">
        <span>Đàm phán Gọi Vốn Thiên Thần</span>
        <span>Hạn mức: {shortM(maxRaise)}</span>
      </div>
      <p className="gr-trade-note">
        Pre-money: <strong>{fmtB(preMoney)}</strong> · Founder hiện giữ <strong>{state.founderOwnershipPct.toFixed(1)}%</strong> (cần ≥ 65% khi chốt Quý 6).
      </p>

      <div className="gr-trade-input-row">
        <input
          type="text"
          inputMode="decimal"
          className="gr-trade-input"
          aria-label="Nhập số vốn muốn gọi theo Triệu VND"
          value={millionsText}
          onChange={e => {
            setUseExactMax(false)
            setMillionsText(sanitizeMillionsInput(e.target.value))
          }}
          placeholder="Ví dụ: 300 hoặc 450"
        />
        <span className="gr-trade-unit">Triệu VND</span>
      </div>

      <div className="gr-trade-ratios">
        <button type="button" className="gr-trade-ratio-btn" onClick={() => applyRatio(0.25)}>25%</button>
        <button type="button" className="gr-trade-ratio-btn" onClick={() => applyRatio(0.5)}>50%</button>
        <button type="button" className="gr-trade-ratio-btn" onClick={() => applyRatio(1)}>Tối đa</button>
      </div>

      <div className="gr-trade-preview">
        <div className={`gr-trade-preview__row ${isExceeding ? 'is-warn' : ''}`}>
          <span>Số vốn gọi thêm</span>
          <strong>{isExceeding ? `Vượt hạn mức (${vnd(parsedVnd)})` : `+${vnd(parsedVnd)}`}</strong>
        </div>
        <div className="gr-trade-preview__row">
          <span>Định giá Post-money</span>
          <strong>{fmtB(preMoney + (canConfirm ? parsedVnd : 0))}</strong>
        </div>
        <div className={`gr-trade-preview__row ${warnsFloor ? 'is-warn' : 'is-ok'}`}>
          <span>Pha loãng / Founder còn lại</span>
          <strong>−{dilutionPct}% → {founderAfter.toFixed(1)}%</strong>
        </div>
      </div>

      <button
        type="button"
        className={warnsFloor ? 'gr-btn-warn' : 'gr-btn-gold'}
        disabled={!canConfirm}
        onClick={() => onSubmit({ type: 'resolve_encounter', choiceId: 'angel_custom_raise', amountVnd: parsedVnd })}
      >
        <MonoIcon name="growth" size={14} />
        <span>Chốt gọi vốn +{parsedVnd > 0 ? shortM(parsedVnd) : '0M'} (còn {founderAfter.toFixed(1)}%)</span>
      </button>
    </div>
  )
}

function GrowthBankForm({
  state,
  onSubmit,
}: {
  state: GrowthRunState
  onSubmit: (action: GrowthAction) => void
}) {
  const loanRoom = Math.max(0, GROWTH_ECONOMICS.maxCreditLineVnd - state.debt)
  const ops: Array<{
    id: 'bank_loan' | 'bank_repay'
    label: string
    verb: string
    maxVnd: number
    note: string
    show: boolean
  }> = [
    {
      id: 'bank_loan',
      label: 'Vay Mở Chuỗi',
      verb: 'Vay tín dụng',
      maxVnd: loanRoom,
      note: `Hạn mức còn lại ${shortM(loanRoom)} · Lãi 2,4%/quý (không mất cổ phần).`,
      show: loanRoom > 0,
    },
    {
      id: 'bank_repay',
      label: 'Trả Nợ Gốc',
      verb: 'Trả nợ',
      maxVnd: Math.min(state.cash, state.debt),
      note: `Dư nợ hiện tại ${vnd(state.debt)} · Trả bớt giúp tăng định giá vốn chủ.`,
      show: state.debt > 0,
    },
  ]

  const visibleOps = ops.filter(o => o.show)
  const initialOp = visibleOps.find(o => o.maxVnd > 0) ?? visibleOps[0] ?? ops[0]
  const [activeId, setActiveId] = useState<'bank_loan' | 'bank_repay'>(initialOp.id)
  const activeOp = visibleOps.find(o => o.id === activeId) ?? initialOp
  const initDraft = suggestInitialMillions(activeOp.maxVnd)
  const [millionsText, setMillionsText] = useState(initDraft.text)
  const [useExactMax, setUseExactMax] = useState(initDraft.exactMax)

  const parsedVnd = useExactMax ? activeOp.maxVnd : parseMillionsVnd(millionsText)
  const isExceeding = parsedVnd > activeOp.maxVnd
  const canConfirm = parsedVnd > 0 && !isExceeding
  const debtAfter = canConfirm
    ? activeOp.id === 'bank_loan'
      ? state.debt + parsedVnd
      : Math.max(0, state.debt - parsedVnd)
    : state.debt
  const cashAfter = canConfirm
    ? activeOp.id === 'bank_loan'
      ? state.cash + parsedVnd
      : state.cash - parsedVnd
    : state.cash

  const handleSelectOp = (nextId: 'bank_loan' | 'bank_repay') => {
    setActiveId(nextId)
    const nextOp = visibleOps.find(o => o.id === nextId)
    const draft = suggestInitialMillions(nextOp?.maxVnd ?? 0)
    setMillionsText(draft.text)
    setUseExactMax(draft.exactMax)
  }

  const applyRatio = (ratio: number) => {
    const nextAmt = computeRatioVnd(activeOp.maxVnd, ratio)
    if (nextAmt <= 0) return
    setUseExactMax(ratio >= 1)
    setMillionsText(formatMillionsDraft(nextAmt))
  }

  return (
    <div className="gr-trade-box">
      <div className="gr-trade-box__head">
        <span>Tín dụng Chuỗi Doanh Nghiệp</span>
        <span>Tối đa: {vnd(activeOp.maxVnd)}</span>
      </div>

      <div className="gr-trade-tabs">
        {visibleOps.map(op => (
          <button
            key={op.id}
            type="button"
            className={`gr-trade-tab ${activeOp.id === op.id ? 'is-active' : ''}`}
            disabled={op.maxVnd <= 0}
            onClick={() => handleSelectOp(op.id)}
          >
            {op.label}
          </button>
        ))}
      </div>

      <p className="gr-trade-note">{activeOp.note}</p>

      <div className="gr-trade-input-row">
        <input
          type="text"
          inputMode="decimal"
          className="gr-trade-input"
          aria-label="Nhập số tiền theo Triệu VND"
          value={millionsText}
          onChange={e => {
            setUseExactMax(false)
            setMillionsText(sanitizeMillionsInput(e.target.value))
          }}
          placeholder="Ví dụ: 80 hoặc 45,5"
        />
        <span className="gr-trade-unit">Triệu VND</span>
      </div>

      <div className="gr-trade-ratios">
        <button type="button" className="gr-trade-ratio-btn" disabled={activeOp.maxVnd <= 0} onClick={() => applyRatio(0.25)}>25%</button>
        <button type="button" className="gr-trade-ratio-btn" disabled={activeOp.maxVnd <= 0} onClick={() => applyRatio(0.5)}>50%</button>
        <button type="button" className="gr-trade-ratio-btn" disabled={activeOp.maxVnd <= 0} onClick={() => applyRatio(1)}>Tối đa</button>
      </div>

      <div className="gr-trade-preview">
        <div className={`gr-trade-preview__row ${isExceeding ? 'is-warn' : ''}`}>
          <span>Số tiền thực hiện</span>
          <strong>{isExceeding ? `Vượt tối đa (${vnd(parsedVnd)})` : vnd(parsedVnd)}</strong>
        </div>
        <div className="gr-trade-preview__row">
          <span>Tiền mặt sau GD</span>
          <strong>{vnd(cashAfter)}</strong>
        </div>
        <div className="gr-trade-preview__row">
          <span>Dư nợ sau GD</span>
          <strong>{vnd(debtAfter)}</strong>
        </div>
      </div>

      <button
        type="button"
        className={activeOp.id === 'bank_loan' ? 'gr-btn-gold' : 'gr-btn-emerald'}
        disabled={!canConfirm}
        onClick={() => onSubmit({ type: 'resolve_encounter', choiceId: activeOp.id, amountVnd: parsedVnd })}
      >
        <MonoIcon name="bank" size={14} />
        <span>Xác nhận {activeOp.verb} {parsedVnd > 0 ? vnd(parsedVnd) : ''}</span>
      </button>
    </div>
  )
}

export function Chapter5GrowthScreen({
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
  state: GrowthRunState
  isMuted?: boolean
  onToggleMute?: () => void
  onOpenSettings?: () => void
  onDispatch: (action: GrowthAction) => void
  onBack: () => void
  onReplay: () => void
  onOpenRules?: () => void
}) {
  const [animation, setAnimation] = useState<'dice' | 'pause' | 'moving' | null>(null)
  const [animatedTile, setAnimatedTile] = useState(state.position)
  const [diceSealValue, setDiceSealValue] = useState<number | null>(null)
  const [particles, setParticles] = useState<MoneyParticle[]>([])
  const [inspectedTileId, setInspectedTileId] = useState<number | null>(null)
  const [drawerTab, setDrawerTab] = useState<'portfolio' | 'journal' | null>(null)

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

  const dispatchWithFx = (action: GrowthAction) => {
    sound.playClick()
    const beforeCash = latestStateRef.current.cash
    const predicted = reduceGrowthRun(latestStateRef.current, action)
    latestStateRef.current = predicted
    const delta = predicted.cash - beforeCash
    if (delta !== 0) spawnCashParticle(delta)
    onDispatch(action)
  }

  const rollDisabled = Boolean(animation) || state.phase !== 'rolling'

  const handleRollClick = async () => {
    if (busyRef.current || state.phase !== 'rolling') return
    busyRef.current = true
    const token = ++generationRef.current
    const prevPos = state.position
    const nextState = reduceGrowthRun(state, { type: 'roll_dice' })
    const diceVal = nextState.lastDice ?? 1

    sound.unlockAudio()
    sound.playDiceRoll()
    sound.triggerHaptic('medium')
    setAnimation('dice')
    await delay(520)
    if (token !== generationRef.current) return

    setDiceSealValue(diceVal)
    setAnimation('pause')
    onDispatch({ type: 'roll_dice' })
    latestStateRef.current = nextState
    await delay(360)
    if (token !== generationRef.current) return
    setDiceSealValue(null)

    setAnimation('moving')
    for (let step = 1; step <= diceVal; step++) {
      const nextTile = (prevPos + step) % GROWTH_TILES.length
      sound.playHop()
      sound.triggerHaptic('light')
      setAnimatedTile(nextTile)
      await delay(220)
      if (token !== generationRef.current) return
    }

    busyRef.current = false
    setAnimation(null)
    const settled = latestStateRef.current
    if (settled.phase === 'round_report') sound.playCoin()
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
    const grTile = GROWTH_TILES[i]
    return {
      ...tile,
      index: i,
      type: grTile?.kind ?? tile.type,
      label: grTile?.shortName ?? tile.label,
      category: grTile?.kind === 'supply_event' || grTile?.kind === 'qa_audit'
        ? 'shock'
        : grTile?.kind === 'store_expand' || grTile?.kind === 'central_kitchen' || grTile?.kind === 'angel_pitch'
          ? 'investment'
          : 'income',
    }
  })

  const valuation = computeGrowthValuation(state)
  const totalStores = state.ownedStores + state.franchiseStores
  const script = GROWTH_ROUND_SCRIPTS[state.round - 1] ?? GROWTH_ROUND_SCRIPTS[0]
  const displayTileIndex = animation ? animatedTile : state.position
  const inspectedTile = inspectedTileId !== null ? GROWTH_TILES[inspectedTileId] ?? null : null
  const lowEquity = state.founderOwnershipPct < GROWTH_WIN_GOALS.minFounderOwnershipPct

  const overlay = (
    <>
      <TopHud
        cash={state.cash}
        debt={state.debt}
        lawfulProceeds={valuation}
        targetGoal={GROWTH_WIN_GOALS.minValuationVnd}
        lap={state.round}
        totalLaps={state.totalRounds}
        isMuted={isMuted}
        onToggleMute={onToggleMute}
        onHome={onBack}
        onOpenSettings={onOpenSettings}
      />

      <BottomControls
        onRollDice={handleRollClick}
        canRoll={!rollDisabled}
        isRolling={animation === 'dice'}
        lastDiceValue={state.lastDice ?? undefined}
        onOpenBag={() => {
          sound.playClick()
          setDrawerTab('portfolio')
        }}
        onOpenGuide={onOpenRules}
      />

      {/* MODAL SETUP LỘ TRÌNH CHUỖI */}
      {state.phase === 'setup' && (
        <div className="gr-modal-backdrop">
          <section className="gr-modal-card" role="dialog" aria-modal="true" aria-label="Chọn lộ trình Chương 5">
            <p className="gr-eyebrow">
              <MonoIcon name="startup" size={13} />
              <span>KHỞI TẠO CHUỖI · VỐN MANG SANG: {vnd(state.cash)}</span>
            </p>
            <h2>Chọn Chiến Lược Nhân Chuỗi 5 Tỷ</h2>
            <p className="gr-modal-quote">
              Mở <strong>≥ 3 cửa hàng</strong>, cân nhắc đầu tư <strong>Bếp Trung Tâm</strong> hạ giá vốn `30% → 20%`, gọi vốn Thiên thần giữ <strong>Founder ≥ 65%</strong> và chạm mốc <strong>Định giá ≥ 5 Tỷ VND</strong>!
            </p>
            <div className="gr-modal-choices">
              {GROWTH_FOCUSES.map(focus => (
                <button
                  key={focus.id}
                  type="button"
                  className="gr-choice-btn"
                  onClick={() => dispatchWithFx({ type: 'select_focus', focusId: focus.id })}
                >
                  <strong>{focus.name}</strong>
                  <small>{focus.tagline}</small>
                  <span className="gr-impact-chips">
                    <span className="gr-impact-chip">{focus.allocationSummary}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* MODAL TÌNH HUỐNG Ô BÀN CỜ */}
      {state.phase === 'encounter' && state.pendingEncounter && !animation && (
        <div className="gr-modal-backdrop">
          <section className="gr-modal-card" role="dialog" aria-modal="true" aria-label={state.pendingEncounter.title}>
            <p className="gr-eyebrow">
              <MonoIcon name={tileIconName(state.pendingEncounter.kind)} size={13} />
              <span>{script.label} · Ô {state.position + 1}/18</span>
            </p>
            <h2>{state.pendingEncounter.title}</h2>
            <p className="gr-modal-quote">{state.pendingEncounter.description}</p>
            {state.pendingEncounter.facts && state.pendingEncounter.facts.length > 0 && (
              <div className="gr-facts-bar">
                {state.pendingEncounter.facts.map(fact => (
                  <div
                    key={fact.label}
                    className={`gr-fact-chip ${fact.tone === 'positive' ? 'is-positive' : fact.tone === 'negative' ? 'is-negative' : ''}`}
                  >
                    <small>{fact.label}</small>
                    <strong>{fact.value}</strong>
                  </div>
                ))}
              </div>
            )}
            {(() => {
              const enc = state.pendingEncounter
              const visibleChoices = enc.choices.filter(ch => !shouldHideGrowthPresetChoice(enc.kind, ch.id))
              return (
                <>
                  {enc.kind === 'angel_pitch' && (
                    <GrowthFundraiseForm key={enc.id} state={state} onSubmit={dispatchWithFx} />
                  )}
                  {enc.kind === 'bank' && (
                    <GrowthBankForm key={enc.id} state={state} onSubmit={dispatchWithFx} />
                  )}
                  <div className="gr-modal-choices">
                    {visibleChoices.map(ch => {
                      const notEnoughCash = (ch.cost ?? 0) > state.cash
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          className="gr-choice-btn"
                          disabled={notEnoughCash}
                          onClick={() => dispatchWithFx({ type: 'resolve_encounter', choiceId: ch.id })}
                        >
                          <strong>{ch.label}</strong>
                          <small>{ch.detail}</small>
                          {ch.impactChips && ch.impactChips.length > 0 && (
                            <span className="gr-impact-chips">
                              {ch.impactChips.map(chip => (
                                <span key={chip} className="gr-impact-chip">{chip}</span>
                              ))}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </>
              )
            })()}
          </section>
        </div>
      )}

      {/* MODAL XEM Ô BÀN CỜ */}
      {inspectedTile && !animation && (
        <div className="gr-modal-backdrop">
          <section className="gr-modal-card" role="dialog" aria-modal="true">
            <div className="gr-sheet-header">
              <span className="gr-tag">
                <MonoIcon name={tileIconName(inspectedTile.kind)} size={12} />
                <span>Ô {inspectedTile.id + 1}/18</span>
              </span>
              <button type="button" className="gr-close-btn" onClick={() => setInspectedTileId(null)}>Đóng</button>
            </div>
            <h2>{inspectedTile.name}</h2>
            <p className="gr-modal-quote">{inspectedTile.note}</p>
            <button type="button" className="gr-btn-secondary" onClick={() => setInspectedTileId(null)}>
              Trở về bàn cờ
            </button>
          </section>
        </div>
      )}

      {/* DRAWER CHUỖI & CAP TABLE (100% CHỈ XEM) */}
      {drawerTab && (
        <div className="gr-sheet-backdrop">
          <section className="gr-sheet-card" role="dialog" aria-modal="true" aria-label={`Túi đồ ${chapter.title}`}>
            <header className="gr-sheet-header">
              <div>
                <p className="gr-eyebrow">{script.label}</p>
                <h2>{drawerTab === 'portfolio' ? 'Tài Sản & Chuỗi Đang Giữ' : 'Nhật Ký Sổ Cái'}</h2>
              </div>
              <button type="button" className="gr-close-btn" onClick={() => setDrawerTab(null)}>Đóng</button>
            </header>

            <div className="gr-sheet-tabs">
              <button
                type="button"
                className={`gr-sheet-tab ${drawerTab === 'portfolio' ? 'is-active' : ''}`}
                onClick={() => setDrawerTab('portfolio')}
              >
                Tài sản &amp; Chuỗi
              </button>
              <button
                type="button"
                className={`gr-sheet-tab ${drawerTab === 'journal' ? 'is-active' : ''}`}
                onClick={() => setDrawerTab('journal')}
              >
                Sổ cái ({state.ledger.length})
              </button>
            </div>

            {drawerTab === 'portfolio' ? (
              <div className="gr-list-stack">
                <div className="gr-stats-grid">
                  <span>Tiền mặt VND<strong>{vnd(state.cash)}</strong></span>
                  <span>Cửa hàng tự mở<strong>{state.ownedStores} quán</strong></span>
                  <span>Điểm Nhượng quyền<strong>{state.franchiseStores} quán</strong></span>
                  <span>Bếp Trung Tâm<strong>{state.centralKitchen ? 'Đã đầu tư' : 'Chưa đầu tư'}</strong></span>
                  <span>Cổ phần Founder<strong>{state.founderOwnershipPct.toFixed(1)}%</strong></span>
                  {state.debt > 0 && (
                    <span>Dư nợ tín dụng<strong>{vnd(state.debt)}</strong></span>
                  )}
                </div>
              </div>
            ) : (
              <div className="gr-list-stack">
                {state.ledger.length === 0 ? (
                  <p className="gr-advisor-note">Chưa có bút toán nào trong hành trình mở chuỗi.</p>
                ) : (
                  state.ledger.map(entry => (
                    <article key={entry.seq} className="gr-journal-item">
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                        <strong>Q{entry.round} · {entry.tileName}</strong>
                        <span style={{ color: entry.cashDelta >= 0 ? '#6ee7b7' : '#fda4af', fontWeight: 700 }}>
                          {entry.cashDelta >= 0 ? `+${shortM(entry.cashDelta)}` : `−${shortM(Math.abs(entry.cashDelta))}`}
                        </span>
                      </div>
                      <span style={{ color: '#fef08a' }}>{entry.decision}</span>
                      <small style={{ color: '#cbd5e1' }}>{entry.note}</small>
                    </article>
                  ))
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* BÁO CÁO KIỂM TOÁN CUỐI QUÝ */}
      {state.phase === 'round_report' && state.lastRoundReport && !animation && (
        <div className="gr-modal-backdrop">
          <section className="gr-modal-card" role="dialog" aria-modal="true" aria-label="Báo cáo quý Chương 5">
            <p className="gr-eyebrow">
              <MonoIcon name="report" size={13} />
              <span>CHỐT {state.lastRoundReport.label}</span>
            </p>
            <h2>Kiểm Toán Chuỗi &amp; Định Giá Quý</h2>
            <dl className="gr-report-dl">
              <div><dt>Doanh thu cửa hàng tự mở</dt><dd>{vnd(state.lastRoundReport.chainRevenue)}</dd></div>
              <div><dt>Giá vốn COGS ({state.lastRoundReport.cogsRatioPct}%)</dt><dd>−{vnd(state.lastRoundReport.chainCogs)}</dd></div>
              <div><dt>Thu nhập Franchise &amp; hạt</dt><dd>+{vnd(state.lastRoundReport.franchiseIncome)}</dd></div>
              <div><dt>EBITDA quý</dt><dd>+{vnd(state.lastRoundReport.quarterlyEbitda)}</dd></div>
              <div><dt>Định giá chuỗi chốt quý</dt><dd>{fmtB(state.lastRoundReport.valuationAfter)}</dd></div>
            </dl>
            <p className="gr-advisor-note">{state.lastRoundReport.advisorSummary}</p>
            <button type="button" className="gr-btn-gold" onClick={() => dispatchWithFx({ type: 'continue_round' })}>
              <span>Bước vào Quý {state.round + 1}/{state.totalRounds}</span>
              <MonoIcon name="arrow" size={14} />
            </button>
          </section>
        </div>
      )}

      {/* TỔNG KẾT GRAND FINALE CHƯƠNG 5 */}
      {state.phase === 'finished' && !animation && (
        <div className="gr-modal-backdrop">
          <section className="gr-modal-card" role="dialog" aria-modal="true" aria-label="Kết quả Chương 5">
            <p className="gr-eyebrow">
              <MonoIcon name="star" size={13} />
              <span>TỔNG KẾT CHƯƠNG 5 · {state.outcome === 'won' ? 'HOÀN TẤT 5 CHƯƠNG' : 'KẾT THÚC HÀNH TRÌNH'}</span>
            </p>
            <h2>{state.rankTitle}</h2>
            <div className="gr-goals-checklist">
              <div className={valuation >= GROWTH_WIN_GOALS.minValuationVnd ? 'is-ok' : 'is-miss'}>
                <span>1. Định giá chuỗi ≥ 5 Tỷ VND</span>
                <strong>{fmtB(valuation)}</strong>
              </div>
              <div className={totalStores >= GROWTH_WIN_GOALS.minTotalStores ? 'is-ok' : 'is-miss'}>
                <span>2. Tổng quy mô chuỗi ≥ 3 quán</span>
                <strong>{totalStores} quán</strong>
              </div>
              <div className={state.founderOwnershipPct >= GROWTH_WIN_GOALS.minFounderOwnershipPct ? 'is-ok' : 'is-miss'}>
                <span>3. Cổ phần Founder ≥ 65%</span>
                <strong>{state.founderOwnershipPct.toFixed(1)}%</strong>
              </div>
              <div className={state.cash >= 0 ? 'is-ok' : 'is-miss'}>
                <span>4. Thanh khoản tiền mặt ≥ 0</span>
                <strong>{vnd(state.cash)}</strong>
              </div>
            </div>
            <p className="gr-advisor-note">
              Kết quả cuối: <strong>{state.ownedStores} quán tự mở + {state.franchiseStores} nhượng quyền</strong> · {state.centralKitchen ? 'Đã có Bếp Trung Tâm (20% COGS)' : 'Chưa có Bếp Trung Tâm'} · Định giá <strong>{fmtB(valuation)}</strong>.
            </p>
            <button type="button" className="gr-btn-gold" onClick={handleReplayClick}>Chơi lại Chương 5</button>
            <button type="button" className="gr-btn-secondary" onClick={onBack}>Về bản đồ 5 chương</button>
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
        shakeScreen={state.outcome === 'bankrupt' || lowEquity}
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
