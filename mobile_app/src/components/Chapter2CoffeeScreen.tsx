import { useEffect, useRef, useState } from 'react'
import type { ChapterDefinition } from '../../../src/data/chapters.ts'
import {
  COFFEE_INVESTMENTS,
  COFFEE_MODELS,
  COFFEE_RATES,
  COFFEE_SEASONS,
  COFFEE_TILES,
  COFFEE_WIN_GOALS,
  computeCoffeeLiquidationCash,
  computeCoffeeNetWorth,
  computeEquipmentBookValue,
  computeInventoryValue,
  computeProjectedMonthPnl,
  computeRoasteryDepositValue,
  DRINK_GROUPS,
  getIngredientUnitPrice,
  hasEspressoMachine,
  INGREDIENT_CATALOG,
  INGREDIENT_KEYS,
  reduceCoffeeRun,
  type CoffeeAction,
  type CoffeeRunState,
  type CoffeeTileKind,
  type DrinkGroupId,
  type PriceTier,
} from '../../../src/game/chapter2-coffee/index.ts'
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

const PRICE_TIER_LABELS: Record<PriceTier, string> = {
  budget: 'Rẻ',
  standard: 'Chuẩn',
  premium: 'Cao cấp',
}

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

type Ch2BankOpId = 'bank_save' | 'bank_bond' | 'bank_withdraw_savings' | 'bank_loan' | 'bank_repay'

function shouldHideCoffeeBankPresetChoice(kind: CoffeeTileKind, choiceId: string): boolean {
  if (kind !== 'bank') return false
  return (
    choiceId === 'bank_save'
    || choiceId === 'bank_bond'
    || choiceId === 'bank_withdraw_savings'
    || choiceId === 'bank_loan'
    || choiceId === 'bank_repay'
  )
}

function CoffeeBankEncounterForm({
  state,
  onSubmit,
}: {
  state: CoffeeRunState
  onSubmit: (action: CoffeeAction) => void
}) {
  const loanRoom = Math.max(0, 120_000_000 - state.debt)
  const ops: Array<{
    id: Ch2BankOpId
    shortLabel: string
    actionVerb: string
    maxVnd: number
    rateNote: string
    targetLabel: string
    afterValue: (amt: number) => number
    show: boolean
  }> = [
    {
      id: 'bank_save',
      shortLabel: 'Gửi TK',
      actionVerb: 'Gửi Tiết Kiệm',
      maxVnd: state.cash,
      rateNote: 'Lãi +0,45%/tháng (~5,4%/năm) · Rút bất cứ lúc nào',
      targetLabel: 'Quỹ Tiết Kiệm sau GD',
      afterValue: amt => state.savings + amt,
      show: true,
    },
    {
      id: 'bank_bond',
      shortLabel: 'Mua CCQ',
      actionVerb: 'Mua CCQ Trái Phiếu',
      maxVnd: state.cash,
      rateNote: 'Lãi +0,7%/tháng (~8,4%/năm) cho vốn nhàn rỗi',
      targetLabel: 'Quỹ Trái Phiếu sau GD',
      afterValue: amt => state.bondFund + amt,
      show: true,
    },
    {
      id: 'bank_withdraw_savings',
      shortLabel: 'Rút TK',
      actionVerb: 'Rút Tiết Kiệm',
      maxVnd: state.savings,
      rateNote: `Đang có ${vnd(state.savings)} trong Quỹ Tiết Kiệm`,
      targetLabel: 'Quỹ Tiết Kiệm còn',
      afterValue: amt => Math.max(0, state.savings - amt),
      show: state.savings > 0,
    },
    {
      id: 'bank_loan',
      shortLabel: 'Vay SME',
      actionVerb: 'Vay Vốn SME',
      maxVnd: loanRoom,
      rateNote: `Lãi 1%/tháng (12%/năm) · Trần nợ SME 120M (còn ${vnd(loanRoom)})`,
      targetLabel: 'Tổng dư nợ SME sau vay',
      afterValue: amt => state.debt + amt,
      show: loanRoom > 0,
    },
    {
      id: 'bank_repay',
      shortLabel: 'Trả Nợ',
      actionVerb: 'Trả Nợ Vay',
      maxVnd: Math.min(state.cash, state.debt),
      rateNote: `Dư nợ hiện tại: ${vnd(state.debt)}`,
      targetLabel: 'Dư nợ SME còn',
      afterValue: amt => Math.max(0, state.debt - amt),
      show: state.debt > 0,
    },
  ]

  const visibleOps = ops.filter(op => op.show)
  const initialOp = visibleOps.find(op => op.maxVnd > 0) ?? visibleOps[0]
  const [activeOpId, setActiveOpId] = useState<Ch2BankOpId>(initialOp.id)
  const activeOp = visibleOps.find(op => op.id === activeOpId) ?? initialOp
  const initialDraft = suggestInitialMillions(activeOp.maxVnd)
  const [millionsText, setMillionsText] = useState(initialDraft.text)
  const [useExactMax, setUseExactMax] = useState(initialDraft.exactMax)

  const parsedVnd = useExactMax ? activeOp.maxVnd : parseMillionsVnd(millionsText)
  const isExceeding = parsedVnd > activeOp.maxVnd
  const canConfirm = parsedVnd > 0 && !isExceeding
  const isInflow = activeOp.id === 'bank_withdraw_savings' || activeOp.id === 'bank_loan'
  const cashAfter = canConfirm ? (isInflow ? state.cash + parsedVnd : state.cash - parsedVnd) : state.cash

  const handleSelectOp = (nextOpId: Ch2BankOpId) => {
    setActiveOpId(nextOpId)
    const nextOp = visibleOps.find(op => op.id === nextOpId)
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
    <div className="cf-trade-box">
      <div className="cf-trade-box__head">
        <span>Giao dịch Ngân hàng tự nhập</span>
        <span>Tối đa: {vnd(activeOp.maxVnd)}</span>
      </div>

      <div className="cf-trade-tabs">
        {visibleOps.map(op => (
          <button
            key={op.id}
            type="button"
            className={`cf-trade-tab ${activeOp.id === op.id ? 'is-active' : ''}`}
            disabled={op.maxVnd <= 0}
            onClick={() => handleSelectOp(op.id)}
          >
            {op.shortLabel}
          </button>
        ))}
      </div>

      <p className="cf-trade-note">{activeOp.rateNote}</p>

      <div className="cf-trade-input-row">
        <input
          type="text"
          inputMode="decimal"
          className="cf-trade-input"
          aria-label="Nhập số tiền theo Triệu VND"
          value={millionsText}
          onChange={e => {
            setUseExactMax(false)
            setMillionsText(sanitizeMillionsInput(e.target.value))
          }}
          placeholder="Ví dụ: 12 hoặc 12,5"
        />
        <span className="cf-trade-unit">Triệu VND</span>
      </div>

      <div className="cf-trade-ratios">
        <button type="button" className="cf-trade-ratio-btn" disabled={activeOp.maxVnd <= 0} onClick={() => applyRatio(0.25)}>
          25%
        </button>
        <button type="button" className="cf-trade-ratio-btn" disabled={activeOp.maxVnd <= 0} onClick={() => applyRatio(0.5)}>
          50%
        </button>
        <button type="button" className="cf-trade-ratio-btn" disabled={activeOp.maxVnd <= 0} onClick={() => applyRatio(1)}>
          Tối đa
        </button>
      </div>

      <div className="cf-trade-preview">
        <div className={`cf-trade-preview__row ${isExceeding ? 'is-warn' : ''}`}>
          <span>Số tiền thực hiện</span>
          <strong>{isExceeding ? `Vượt tối đa (${vnd(parsedVnd)})` : vnd(parsedVnd)}</strong>
        </div>
        <div className="cf-trade-preview__row">
          <span>Tiền mặt sau GD</span>
          <strong>{vnd(cashAfter)}</strong>
        </div>
        <div className="cf-trade-preview__row">
          <span>{activeOp.targetLabel}</span>
          <strong>{canConfirm ? vnd(activeOp.afterValue(parsedVnd)) : vnd(activeOp.afterValue(0))}</strong>
        </div>
      </div>

      <button
        type="button"
        className={activeOp.id === 'bank_loan' ? 'cf-btn-gold' : 'cf-btn-emerald'}
        disabled={!canConfirm}
        onClick={() => onSubmit({ type: 'resolve_encounter', choiceId: activeOp.id, amountVnd: parsedVnd })}
      >
        <MonoIcon name="bank" size={14} />
        <span>Xác nhận {activeOp.actionVerb} {parsedVnd > 0 ? vnd(parsedVnd) : ''}</span>
      </button>
    </div>
  )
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
  const [drawerTab, setDrawerTab] = useState<'overview' | 'pnl' | null>(null)
  const [selectedPriceTier, setSelectedPriceTier] = useState<PriceTier>('standard')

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
    setSelectedPriceTier('standard')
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

  const netWorth = computeCoffeeNetWorth(state)
  const liquidationCarryover = computeCoffeeLiquidationCash(state)
  const inventoryVal = computeInventoryValue(state)
  const equipmentVal = computeEquipmentBookValue(state)
  const roasteryDepositVal = computeRoasteryDepositValue(state)
  const projected = computeProjectedMonthPnl(state)
  const espressoUnlocked = hasEspressoMachine(state)
  const liquidReserve = state.cash + state.savings
  const ownedInvestments = COFFEE_INVESTMENTS.filter(item => state.investments[item.id])
  const season = COFFEE_SEASONS[state.month - 1] ?? COFFEE_SEASONS[0]
  const displayTileIndex = animation ? animatedTile : state.position
  const inspectedTile = inspectedTileId !== null ? COFFEE_TILES[inspectedTileId] ?? null : null

  const overlay = (
    <>
      <TopHud
        cash={state.cash}
        debt={state.debt}
        lawfulProceeds={netWorth}
        targetGoal={COFFEE_WIN_GOALS.minNetWorth}
        lap={state.month}
        totalLaps={state.totalMonths}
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
          setDrawerTab('overview')
        }}
        onOpenGuide={onOpenRules}
      />

      {/* MODAL SETUP MÔ HÌNH QUÁN & GIÁ BÁN ĐẦU THÁNG 1 */}
      {state.phase === 'setup' && (
        <div className="cf-modal-backdrop">
          <section className="cf-modal-card" role="dialog" aria-modal="true" aria-label="Chọn mô hình quán cà phê">
            <p className="cf-eyebrow">
              <MonoIcon name="coffee" size={13} />
              <span>KHỞI NGHIỆP THÁNG 1/6 · VỐN MANG SANG: {vnd(state.cash)}</span>
            </p>
            <h2>Chọn Mô Hình &amp; Giá Bán Khởi Điểm</h2>
            <p className="cf-modal-quote">
              Chọn định vị giá bán rồi chọn mô hình quán. Khi tung xúc xắc dừng ở ô nào, bạn xử lý nhập nguyên liệu, nâng cấp thiết bị hay tài chính trực tiếp ngay tại ô đó.
            </p>
            <div className="cf-setup-pricing" aria-label="Chọn mức giá bán khởi điểm">
              <span className="cf-section-label">Mức giá bán khởi điểm (Phin / Máy / Matcha)</span>
              <div className="cf-tier-group">
                {(['budget', 'standard', 'premium'] as PriceTier[]).map(tier => {
                  const tierSub = tier === 'budget' ? '+18% khách' : tier === 'premium' ? 'Biên lãi cao' : 'Cân bằng'
                  return (
                    <button
                      key={tier}
                      type="button"
                      className={`cf-tier-btn ${selectedPriceTier === tier ? 'is-active' : ''}`}
                      onClick={() => {
                        sound.playClick()
                        setSelectedPriceTier(tier)
                      }}
                    >
                      <small>{PRICE_TIER_LABELS[tier]}</small>
                      <strong>{(DRINK_GROUPS.phin.prices[tier] / 1000).toFixed(0)}k–{(DRINK_GROUPS.trend.prices[tier] / 1000).toFixed(0)}k</strong>
                      <small>{tierSub}</small>
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="cf-modal-choices">
              {COFFEE_MODELS.map(model => {
                const blocked = state.cash < model.setupCost && model.id !== 'cart'
                const dailyEstimate = Math.round(model.baseDemandCups / 30)
                return (
                  <button
                    key={model.id}
                    type="button"
                    className="cf-choice-btn"
                    disabled={blocked}
                    onClick={() => dispatchWithFx({ type: 'select_model', modelId: model.id, priceTier: selectedPriceTier })}
                  >
                    <strong>{model.name} · Mở {shortM(model.setupCost)}</strong>
                    <small>{model.tagline}</small>
                    <span className="cf-impact-chips">
                      <span className="cf-impact-chip">~{dailyEstimate} ly/ngày</span>
                      <span className="cf-impact-chip">Định phí {shortM(model.fixedCost)}/th</span>
                      <span className="cf-impact-chip">Kèm {model.startingInventory.phinPowderKg}kg Phin · {model.startingInventory.cupsAndLidsPacks} lốc Ly</span>
                    </span>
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
            {(() => {
              const enc = state.pendingEncounter
              const visibleChoices = enc.choices.filter(ch => !shouldHideCoffeeBankPresetChoice(enc.kind, ch.id))
              return (
                <>
                  {enc.kind === 'bank' && (
                    <CoffeeBankEncounterForm
                      key={enc.id}
                      state={state}
                      onSubmit={dispatchWithFx}
                    />
                  )}
                  <div className="cf-modal-choices">
                    {visibleChoices.map(ch => {
                      const notEnoughCash = (ch.cost ?? 0) > state.cash && ch.id !== 'pay_tax'
                      const notEnoughStock = ch.id === 'accept_group'
                        ? state.inventory.phinPowderKg < 3 || state.inventory.condensedMilkCans < 10 || state.inventory.cupsAndLidsPacks < 1.2
                        : ch.id === 'small_group'
                          ? state.inventory.phinPowderKg < 1.25 || state.inventory.condensedMilkCans < 4 || state.inventory.cupsAndLidsPacks < 0.5
                          : false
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
                </>
              )
            })()}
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

      {/* TÚI ĐỒ QUÁN CÀ PHÊ (100% CHỈ XEM GIỐNG CHƯƠNG 1) */}
      {drawerTab && (
        <div className="cf-sheet-backdrop">
          <section className="cf-sheet-card" role="dialog" aria-modal="true" aria-label={`Túi đồ ${chapter.title}`}>
            <div className="cf-sheet-header">
              <div>
                <p className="cf-eyebrow">
                  <MonoIcon name="coffee" size={12} />
                  <span>{state.modelName || chapter.title} · TS RÒNG {fmtCompactM(netWorth)}</span>
                </p>
                <h2>Túi Đồ Quán Cà Phê</h2>
              </div>
              <div className="cf-sheet-header__actions">
                <button type="button" className="cf-close-btn" aria-label="Đóng túi đồ quán cà phê" onClick={() => setDrawerTab(null)}>✕</button>
              </div>
            </div>

            <nav className="cf-tabs" aria-label="Tab Túi đồ Quán Cà Phê">
              <button type="button" className={drawerTab === 'overview' ? 'is-active' : ''} onClick={() => setDrawerTab('overview')}>
                <MonoIcon name="box" size={13} />
                <span>Tài sản &amp; Kho</span>
              </button>
              <button type="button" className={drawerTab === 'pnl' ? 'is-active' : ''} onClick={() => setDrawerTab('pnl')}>
                <MonoIcon name="report" size={13} />
                <span>Sổ Thu–Chi</span>
              </button>
            </nav>

            {/* TAB 1: TÀI SẢN & KHO NGUYÊN LIỆU (CHỈ XEM) */}
            {drawerTab === 'overview' && (
              <div className="cf-list-stack">
                <article className="cf-card">
                  <header>
                    <strong>Tổng Quan Tài Chính &amp; Công Suất</strong>
                    <span className="cf-tag">{state.rating.toFixed(1)}★ · {state.maxCapacityCups} ly/th</span>
                  </header>
                  <div className="cf-stats-grid">
                    <span>Tiền mặt<strong>{vnd(state.cash)}</strong></span>
                    <span>Quỹ Tiết Kiệm (0,45%/th)<strong>{vnd(state.savings)}</strong></span>
                    <span>CCQ + Góp Vốn Xưởng Rang<strong>{vnd(state.bondFund + state.roasteryEquity)}</strong></span>
                    <span>Nợ vay SME (1%/th)<strong className={state.debt > 0 ? 'cf-red' : ''}>{vnd(state.debt)}</strong></span>
                    <span>Thiết bị (sau khấu hao)<strong>{vnd(equipmentVal)}</strong></span>
                    <span>Cọc Xưởng Rang (hoàn 100%)<strong>{vnd(roasteryDepositVal)}</strong></span>
                    <span>Giá trị tồn kho<strong>{vnd(inventoryVal)}</strong></span>
                    <span>Tổng Tài Sản Ròng<strong>{vnd(netWorth)}</strong></span>
                  </div>
                </article>

                <article className="cf-card">
                  <header>
                    <strong>Menu Đang Bán &amp; Thiết Bị</strong>
                    <span className="cf-tag">TB {Math.round(state.avgTicket / 1000)}k/ly</span>
                  </header>
                  <div className="cf-stats-grid">
                    {(['phin', 'espresso', 'trend'] as DrinkGroupId[]).map(g => {
                      const spec = DRINK_GROUPS[g]
                      const locked = Boolean(spec.requiresEspressoMachine && !espressoUnlocked)
                      const off = g === 'trend' && !state.menu.trendEnabled
                      const tier = state.menu.pricing[g]
                      const price = spec.prices[tier]
                      const line = projected.drinkBreakdown[g]
                      return (
                        <span key={g}>
                          {spec.name}
                          <strong>
                            {locked ? 'Cần Máy Pha' : off ? 'Đang tắt' : `${PRICE_TIER_LABELS[tier]} (${(price / 1000).toFixed(0)}k · ${line.sold} ly)`}
                          </strong>
                        </span>
                      )
                    })}
                    <span>
                      Đầu tư đã mở ({ownedInvestments.length})
                      <strong>{ownedInvestments.length > 0 ? `${ownedInvestments.length} hạng mục` : 'Chưa mua thêm'}</strong>
                    </span>
                  </div>
                  {ownedInvestments.length > 0 && (
                    <div className="cf-impact-chips">
                      {ownedInvestments.map(item => (
                        <span key={item.id} className="cf-impact-chip">{item.name}</span>
                      ))}
                    </div>
                  )}
                </article>

                <article className="cf-card">
                  <header>
                    <strong>Kho 6 Nhóm Nguyên Liệu Vật Lý</strong>
                    <span className={`cf-tag ${projected.missedCups > 0 ? 'cf-tag--warn' : 'cf-tag--ok'}`}>
                      <span>{projected.missedCups > 0 ? `Thiếu ~${projected.missedCups} ly` : `Đủ pha ~${state.stockCups} ly`}</span>
                    </span>
                  </header>
                  <p>Mọi giao dịch nhập hàng, nâng cấp thiết bị hay gửi tiết kiệm được thực hiện trực tiếp khi dừng tại ô tương ứng trên bàn cờ.</p>
                  <div className="cf-sku-list">
                    {INGREDIENT_KEYS.map(key => {
                      const spec = INGREDIENT_CATALOG[key]
                      const qty = state.inventory[key] ?? 0
                      const unitPrice = getIngredientUnitPrice(state, key)
                      const spoilPct = state.investments.industrialFridge
                        ? Math.round(COFFEE_RATES.milkSpoilageFridge * 100)
                        : Math.round(COFFEE_RATES.milkSpoilageBase * 100)
                      return (
                        <div key={key} className="cf-sku-row">
                          <div className="cf-sku-row__info">
                            <div className="cf-sku-row__head">
                              <strong>{spec.name}</strong>
                              {spec.perishable && (
                                <span className="cf-tag cf-tag--warn">Hỏng {spoilPct}%/th</span>
                              )}
                            </div>
                            <small>{spec.usageNote} · {(unitPrice / 1000).toFixed(1).replace(/\.0$/, '')}k/{spec.unit}</small>
                          </div>
                          <span className="cf-sku-row__qty">{qty} {spec.unit}</span>
                        </div>
                      )
                    })}
                  </div>
                </article>
              </div>
            )}

            {/* TAB 2: SỔ THU-CHI & KẾ TOÁN (CHỈ XEM) */}
            {drawerTab === 'pnl' && (
              <div className="cf-list-stack">
                <article className="cf-card">
                  <header>
                    <strong>Dự kiến P&amp;L Tháng {state.month}/{state.totalMonths}</strong>
                    <span className="cf-tag">{season.label}</span>
                  </header>
                  <p>{season.headline}</p>
                  <div className="cf-stats-grid">
                    <span>Doanh thu (nước + phụ)<strong>+{fmtCompactM(projected.revenue)}</strong></span>
                    <span>Định phí + Giá vốn<strong>−{fmtCompactM(projected.fixedCost + projected.variableCost)}</strong></span>
                    <span>App 22% + Hỏng sữa<strong>−{fmtCompactM(projected.appCommission + projected.milkSpoilageLoss)}</strong></span>
                    <span>Lãi dự kiến<strong className={projected.projectedProfit < 0 ? 'cf-red' : 'cf-green'}>{projected.projectedProfit >= 0 ? '+' : ''}{vnd(projected.projectedProfit)}</strong></span>
                    <span>Đệm tiền (Mặt+TK)<strong>{vnd(liquidReserve)}</strong></span>
                    <span>Tổng Tài Sản Ròng<strong>{vnd(netWorth)}</strong></span>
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
                                <span>Tài sản ròng</span>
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
                <dt>Khách gọi / Đã pha bán</dt>
                <dd>{state.lastMonthReport.demandCups} / {state.lastMonthReport.cupsSold} ly</dd>
              </div>
              <div>
                <dt>Phin · Máy · Matcha/Trend</dt>
                <dd>
                  {state.lastMonthReport.drinkBreakdown.phin.sold} · {state.lastMonthReport.drinkBreakdown.espresso.sold} · {state.lastMonthReport.drinkBreakdown.trend.sold} ly
                </dd>
              </div>
              {state.lastMonthReport.missedCups > 0 && (
                <div>
                  <dt>Khách bỏ về vì thiếu nguyên liệu</dt>
                  <dd className="cf-red">−{state.lastMonthReport.missedCups} ly (−0,25★)</dd>
                </div>
              )}
              <div><dt>Doanh thu bán ly{state.lastMonthReport.sideRevenue > 0 ? ' + Bánh/Hạt' : ''}</dt><dd className="cf-green">+{vnd(state.lastMonthReport.revenue)}</dd></div>
              <div><dt>Định phí (Mặt bằng &amp; Nhân viên)</dt><dd>−{vnd(state.lastMonthReport.fixedCost)}</dd></div>
              <div><dt>Giá vốn nguyên liệu &amp; phụ phẩm</dt><dd>−{vnd(state.lastMonthReport.variableCost)}</dd></div>
              {state.lastMonthReport.appCommission > 0 && (
                <div><dt>Hoa hồng App giao đồ (22%)</dt><dd className="cf-red">−{vnd(state.lastMonthReport.appCommission)}</dd></div>
              )}
              {state.lastMonthReport.milkSpoiledLiters > 0 && (
                <div>
                  <dt>Hao hụt Sữa tươi ({state.lastMonthReport.milkSpoiledLiters.toFixed(1)}L)</dt>
                  <dd className="cf-red">−{vnd(state.lastMonthReport.milkSpoilageLoss)}</dd>
                </div>
              )}
              <div>
                <dt>Thu nhập đầu tư − Lãi vay</dt>
                <dd>{vnd(state.lastMonthReport.investmentIncome - state.lastMonthReport.loanInterest)}</dd>
              </div>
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
              <div><dt>Còn pha / Tổng Tài Sản Ròng</dt><dd>~{state.lastMonthReport.stockAfter} ly · {fmtCompactM(state.lastMonthReport.netWorthAfter)}</dd></div>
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
              <div className={liquidReserve >= COFFEE_WIN_GOALS.minLiquidCash ? 'is-ok' : 'is-miss'}>
                <span>3. Đệm Tiền mặt + Tiết kiệm ≥ 15M</span>
                <strong>{vnd(liquidReserve)}</strong>
              </div>
              <div className={netWorth >= COFFEE_WIN_GOALS.minNetWorth ? 'is-ok' : 'is-miss'}>
                <span>4. Tổng Tài sản ròng ≥ 120M VND</span>
                <strong>{vnd(netWorth)}</strong>
              </div>
            </div>
            <p className="cf-advisor-note">
              Thanh khoản chuyển sang Chương 3: <strong>{vnd(liquidationCarryover)}</strong> · Nợ: <strong>{vnd(state.debt)}</strong> · Uy tín <strong>{state.rating.toFixed(1)}★</strong>.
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
