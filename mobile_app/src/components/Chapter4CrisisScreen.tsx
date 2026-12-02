import { useEffect, useRef, useState } from 'react'
import type { ChapterDefinition } from '../../../src/data/chapters.ts'
import {
  computeCrisisBridgeLoanLimit,
  computeCrisisDebtRatio,
  computeCrisisGoalNetWorth,
  computeCrisisLiquidationCash,
  computeCrisisNetWorth,
  CRISIS_RATES,
  CRISIS_ROUND_SCRIPTS,
  CRISIS_STANCES,
  CRISIS_TILES,
  CRISIS_WIN_GOALS,
  reduceCrisisRun,
  type CrisisAction,
  type CrisisEncounter,
  type CrisisRunState,
  type CrisisTileKind,
} from '../../../src/game/chapter4-crisis/index.ts'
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
import './chapter4-crisis.css'

const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`
const shortM = (value: number) => {
  const m = value / 1_000_000
  return `${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '').replace('.', ',')}M`
}
const delay = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms))

function tileIconName(kind: CrisisTileKind): MonoIconName {
  switch (kind) {
    case 'gold': return 'cash'
    case 'usd': return 'growth'
    case 'treasury': return 'personal-finance'
    case 'bank': return 'bank'
    case 'illiquid': return 'box'
    case 'obligation': return 'report'
    case 'stress_test': return 'star'
    case 'macro_shock': return 'market-shock'
    case 'start':
    default:
      return 'chapter'
  }
}

function shouldHideCrisisPresetChoice(kind: CrisisTileKind, choiceId: string): boolean {
  if (kind === 'gold') return choiceId === 'buy_2chi' || choiceId === 'sell_half'
  if (kind === 'usd') return choiceId === 'buy_500usd' || choiceId === 'sell_half'
  if (kind === 'treasury') return choiceId === 'buy_20m' || choiceId === 'sell_all'
  if (kind === 'illiquid') return choiceId === 'buy_20m_disc' || choiceId === 'sell_half_illiquid'
  if (kind === 'bank') {
    return (
      choiceId === 'bank_deposit'
      || choiceId === 'bank_withdraw'
      || choiceId === 'bank_repay'
      || choiceId === 'bank_bridge_loan'
    )
  }
  return false
}

function CrisisUnitTradePanel({
  enc,
  state,
  onSubmit,
}: {
  enc: CrisisEncounter
  state: CrisisRunState
  onSubmit: (action: CrisisAction) => void
}) {
  const isGold = enc.kind === 'gold'
  const unitPrice = isGold ? state.goldPriceVnd : state.usdRateVnd
  const heldUnits = isGold ? state.goldChi : state.usdReserve
  const spread = isGold ? CRISIS_RATES.goldSellSpreadPct : CRISIS_RATES.usdSellSpreadPct
  const unitLabel = isGold ? 'chỉ' : 'USD'
  const stepUnit = isGold ? 1 : 100

  const [mode, setMode] = useState<'buy' | 'sell'>('buy')
  const maxBuyUnits = unitPrice > 0 ? Math.floor(state.cash / unitPrice) : 0
  const maxUnits = mode === 'buy' ? maxBuyUnits : heldUnits

  const suggestUnits = (maxVal: number) => {
    if (maxVal < 1) return ''
    const defaultTarget = isGold ? 2 : 500
    const clamped = Math.min(maxVal, defaultTarget)
    return String(Math.max(1, clamped))
  }

  const [unitsText, setUnitsText] = useState(() => suggestUnits(maxBuyUnits))
  const parsedUnits = Math.max(0, Math.floor(Number(unitsText || '0')))
  const grossVnd = parsedUnits * unitPrice
  const spreadDeduction = Math.round(grossVnd * spread)
  const netProceeds = Math.max(0, grossVnd - spreadDeduction)
  const isExceeding = parsedUnits > maxUnits
  const canConfirm = parsedUnits >= 1 && !isExceeding

  const handleModeChange = (nextMode: 'buy' | 'sell') => {
    setMode(nextMode)
    const nextMax = nextMode === 'buy' ? maxBuyUnits : heldUnits
    setUnitsText(suggestUnits(nextMax))
  }

  const applyRatio = (ratio: number) => {
    if (maxUnits < 1) return
    if (ratio >= 1) {
      setUnitsText(String(maxUnits))
      return
    }
    const raw = Math.floor((maxUnits * ratio) / stepUnit) * stepUnit
    const safeVal = Math.min(maxUnits, Math.max(stepUnit <= maxUnits ? stepUnit : 1, raw))
    setUnitsText(String(safeVal))
  }

  return (
    <div className="cr-trade-box">
      <div className="cr-trade-box__head">
        <span>{isGold ? 'Mua / Bán Vàng SJC' : 'Mua / Bán Ngoại tệ USD'}</span>
        <span>Tối đa: {maxUnits.toLocaleString('vi-VN')} {unitLabel}</span>
      </div>

      <div className="cr-trade-tabs">
        <button
          type="button"
          className={`cr-trade-tab ${mode === 'buy' ? 'is-active' : ''}`}
          onClick={() => handleModeChange('buy')}
        >
          Mua phòng thủ
        </button>
        <button
          type="button"
          className={`cr-trade-tab ${mode === 'sell' ? 'is-active' : ''}`}
          disabled={heldUnits < 1}
          onClick={() => handleModeChange('sell')}
        >
          Bán lấy VND ({heldUnits.toLocaleString('vi-VN')})
        </button>
      </div>

      <div className="cr-trade-input-row">
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          className="cr-trade-input"
          aria-label={`Nhập số ${unitLabel}`}
          value={unitsText}
          onChange={e => setUnitsText(e.target.value.replace(/\D/g, ''))}
          placeholder={`Nhập số ${unitLabel}...`}
        />
        <span className="cr-trade-unit">{unitLabel}</span>
      </div>

      <div className="cr-trade-ratios">
        <button type="button" className="cr-trade-ratio-btn" disabled={maxUnits < 1} onClick={() => applyRatio(0.25)}>25%</button>
        <button type="button" className="cr-trade-ratio-btn" disabled={maxUnits < 1} onClick={() => applyRatio(0.5)}>50%</button>
        <button type="button" className="cr-trade-ratio-btn" disabled={maxUnits < 1} onClick={() => applyRatio(1)}>
          Tối đa ({maxUnits.toLocaleString('vi-VN')})
        </button>
      </div>

      <div className="cr-trade-preview">
        <div className="cr-trade-preview__row">
          <span>Đơn giá hiện tại</span>
          <strong>{vnd(unitPrice)} / {unitLabel}</strong>
        </div>
        {mode === 'buy' ? (
          <>
            <div className={`cr-trade-preview__row ${isExceeding ? 'is-warn' : ''}`}>
              <span>Tổng tiền chi (0% phí)</span>
              <strong>{isExceeding ? `Vượt tiền mặt (${vnd(grossVnd)})` : vnd(grossVnd)}</strong>
            </div>
            <div className="cr-trade-preview__row">
              <span>Tiền mặt sau giao dịch</span>
              <strong>{state.cash >= grossVnd ? vnd(state.cash - grossVnd) : 'Không đủ tiền'}</strong>
            </div>
          </>
        ) : (
          <>
            <div className="cr-trade-preview__row">
              <span>Spread thu mua ({(spread * 100).toFixed(1)}%)</span>
              <strong>−{vnd(spreadDeduction)}</strong>
            </div>
            <div className={`cr-trade-preview__row ${isExceeding ? 'is-warn' : 'is-ok'}`}>
              <span>Thực nhận về VND</span>
              <strong>{isExceeding ? 'Vượt lượng đang giữ' : `+${vnd(netProceeds)}`}</strong>
            </div>
          </>
        )}
      </div>

      <button
        type="button"
        className={mode === 'sell' ? 'cr-btn-warn' : 'cr-btn-emerald'}
        disabled={!canConfirm}
        onClick={() => onSubmit({
          type: 'resolve_encounter',
          choiceId: mode === 'buy' ? 'custom_buy' : 'custom_sell',
          units: parsedUnits,
        })}
      >
        <MonoIcon name="cash" size={14} />
        <span>
          {mode === 'buy'
            ? `Xác nhận Mua ${parsedUnits.toLocaleString('vi-VN')} ${unitLabel}`
            : `Xác nhận Bán ${parsedUnits.toLocaleString('vi-VN')} ${unitLabel}`}
        </span>
      </button>
    </div>
  )
}

type CrisisVndOp =
  | 'treasury_buy'
  | 'treasury_sell'
  | 'illiquid_buy'
  | 'illiquid_sell'
  | 'bank_repay'
  | 'bank_deposit'
  | 'bank_withdraw'
  | 'bank_bridge_loan'

function CrisisVndAmountPanel({
  enc,
  state,
  onSubmit,
}: {
  enc: CrisisEncounter
  state: CrisisRunState
  onSubmit: (action: CrisisAction) => void
}) {
  const loanRoom = Math.max(0, computeCrisisBridgeLoanLimit(state) - state.debt)
  const ops: Array<{
    id: CrisisVndOp
    choiceId: string
    shortLabel: string
    actionVerb: string
    maxVnd: number
    note: string
    cashDelta: (amt: number) => number
    targetLabel: string
    targetAfter: (amt: number) => number
    show: boolean
  }> = enc.kind === 'treasury'
    ? [
        {
          id: 'treasury_buy',
          choiceId: 'custom_buy',
          shortLabel: 'Mua Kho Bạc',
          actionVerb: 'Mua Kho Bạc',
          maxVnd: state.cash,
          note: 'Lãi +2,1%/quý · Thanh khoản rút 0% phí.',
          cashDelta: amt => -amt,
          targetLabel: 'Kho Bạc sau GD',
          targetAfter: amt => state.treasuryBond + amt,
          show: true,
        },
        {
          id: 'treasury_sell',
          choiceId: 'custom_sell',
          shortLabel: 'Thanh khoản',
          actionVerb: 'Rút Kho Bạc',
          maxVnd: state.treasuryBond,
          note: `Đang nắm ${vnd(state.treasuryBond)} Trái phiếu Kho bạc.`,
          cashDelta: amt => amt,
          targetLabel: 'Kho Bạc còn lại',
          targetAfter: amt => Math.max(0, state.treasuryBond - amt),
          show: state.treasuryBond > 0,
        },
      ]
    : enc.kind === 'illiquid'
      ? [
          {
            id: 'illiquid_buy',
            choiceId: 'custom_buy',
            shortLabel: 'Mua chiết khấu',
            actionVerb: 'Mua chiết khấu',
            maxVnd: state.cash,
            note: `Chiết khấu ${state.illiquidDiscountPct}% · Giá trị sổ sách tăng cao nhưng kẹt vốn.`,
            cashDelta: amt => -amt,
            targetLabel: 'Giá trị sổ sách mới',
            targetAfter: amt => state.illiquidAsset + Math.round(amt / (1 - state.illiquidDiscountPct / 100)),
            show: true,
          },
          {
            id: 'illiquid_sell',
            choiceId: 'custom_sell',
            shortLabel: 'Bán giải phóng',
            actionVerb: 'Bán tài sản kẹt vốn',
            maxVnd: state.illiquidAsset,
            note: `Bán gấp chịu chiết khấu ${state.illiquidDiscountPct}% để thu tiền mặt ngay.`,
            cashDelta: amt => Math.round(amt * (1 - state.illiquidDiscountPct / 100)),
            targetLabel: 'Kẹt vốn còn lại',
            targetAfter: amt => Math.max(0, state.illiquidAsset - amt),
            show: state.illiquidAsset > 0,
          },
        ]
      : [
          {
            id: 'bank_repay',
            choiceId: 'bank_repay',
            shortLabel: 'Trả Nợ Gốc',
            actionVerb: 'Trả Nợ',
            maxVnd: Math.min(state.cash, state.debt),
            note: `Dư nợ hiện tại ${vnd(state.debt)} · Lãi ${state.debtFixedRate ? '1,9%' : `${state.floatingRatePct.toFixed(1)}%`}/quý.`,
            cashDelta: amt => -amt,
            targetLabel: 'Dư nợ còn lại',
            targetAfter: amt => Math.max(0, state.debt - amt),
            show: state.debt > 0,
          },
          {
            id: 'bank_deposit',
            choiceId: 'bank_deposit',
            shortLabel: 'Gửi Kỳ Hạn',
            actionVerb: 'Gửi Kỳ Hạn',
            maxVnd: state.cash,
            note: 'Sinh lãi +1,8%/quý · Rút trước hạn chịu phí 2%.',
            cashDelta: amt => -amt,
            targetLabel: 'Kỳ hạn sau GD',
            targetAfter: amt => state.termDeposit + amt,
            show: true,
          },
          {
            id: 'bank_withdraw',
            choiceId: 'bank_withdraw',
            shortLabel: 'Rút Kỳ Hạn',
            actionVerb: 'Rút Kỳ Hạn',
            maxVnd: state.termDeposit,
            note: `Đang có ${vnd(state.termDeposit)} · Thực nhận 98% sau phí phá kỳ 2%.`,
            cashDelta: amt => Math.round(amt * (1 - CRISIS_RATES.termEarlyPenaltyPct)),
            targetLabel: 'Kỳ hạn còn lại',
            targetAfter: amt => Math.max(0, state.termDeposit - amt),
            show: state.termDeposit > 0,
          },
          {
            id: 'bank_bridge_loan',
            choiceId: 'bank_bridge_loan',
            shortLabel: 'Vay Cầu Nối',
            actionVerb: 'Vay Cầu Nối',
            maxVnd: loanRoom,
            note: `Hạn mức vay còn lại ${vnd(loanRoom)} (tối đa 55% Tổng tài sản).`,
            cashDelta: amt => amt,
            targetLabel: 'Dư nợ sau vay',
            targetAfter: amt => state.debt + amt,
            show: loanRoom > 0,
          },
        ]

  const initialOp = ops.find(o => o.show && o.maxVnd > 0) ?? ops[0]
  const [activeId, setActiveId] = useState<CrisisVndOp>(initialOp.id)
  const activeOp = ops.find(o => o.id === activeId && o.show) ?? initialOp
  const initDraft = suggestInitialMillions(activeOp.maxVnd)
  const [millionsText, setMillionsText] = useState(initDraft.text)
  const [useExactMax, setUseExactMax] = useState(initDraft.exactMax)

  const parsedVnd = useExactMax ? activeOp.maxVnd : parseMillionsVnd(millionsText)
  const isExceeding = parsedVnd > activeOp.maxVnd
  const canConfirm = parsedVnd > 0 && !isExceeding
  const netCashDelta = canConfirm ? activeOp.cashDelta(parsedVnd) : 0

  const handleSelectOp = (nextId: CrisisVndOp) => {
    setActiveId(nextId)
    const nextOp = ops.find(o => o.id === nextId)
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
    <div className="cr-trade-box">
      <div className="cr-trade-box__head">
        <span>Tự nhập số tiền giao dịch</span>
        <span>Tối đa: {vnd(activeOp.maxVnd)}</span>
      </div>

      <div className="cr-trade-tabs">
        {ops.filter(o => o.show).map(op => (
          <button
            key={op.id}
            type="button"
            className={`cr-trade-tab ${activeOp.id === op.id ? 'is-active' : ''}`}
            disabled={op.maxVnd <= 0}
            onClick={() => handleSelectOp(op.id)}
          >
            {op.shortLabel}
          </button>
        ))}
      </div>

      <p className="cr-trade-note">{activeOp.note}</p>

      <div className="cr-trade-input-row">
        <input
          type="text"
          inputMode="decimal"
          className="cr-trade-input"
          aria-label="Nhập số tiền theo Triệu VND"
          value={millionsText}
          onChange={e => {
            setUseExactMax(false)
            setMillionsText(sanitizeMillionsInput(e.target.value))
          }}
          placeholder="Ví dụ: 15 hoặc 12,5"
        />
        <span className="cr-trade-unit">Triệu VND</span>
      </div>

      <div className="cr-trade-ratios">
        <button type="button" className="cr-trade-ratio-btn" disabled={activeOp.maxVnd <= 0} onClick={() => applyRatio(0.25)}>25%</button>
        <button type="button" className="cr-trade-ratio-btn" disabled={activeOp.maxVnd <= 0} onClick={() => applyRatio(0.5)}>50%</button>
        <button type="button" className="cr-trade-ratio-btn" disabled={activeOp.maxVnd <= 0} onClick={() => applyRatio(1)}>Tối đa</button>
      </div>

      <div className="cr-trade-preview">
        <div className={`cr-trade-preview__row ${isExceeding ? 'is-warn' : ''}`}>
          <span>Số tiền chọn</span>
          <strong>{isExceeding ? `Vượt tối đa (${vnd(parsedVnd)})` : vnd(parsedVnd)}</strong>
        </div>
        <div className="cr-trade-preview__row">
          <span>Tiền mặt sau GD</span>
          <strong>{vnd(state.cash + netCashDelta)}</strong>
        </div>
        <div className="cr-trade-preview__row">
          <span>{activeOp.targetLabel}</span>
          <strong>{canConfirm ? vnd(activeOp.targetAfter(parsedVnd)) : vnd(activeOp.targetAfter(0))}</strong>
        </div>
      </div>

      <button
        type="button"
        className={activeOp.id === 'bank_bridge_loan' ? 'cr-btn-gold' : 'cr-btn-emerald'}
        disabled={!canConfirm}
        onClick={() => onSubmit({
          type: 'resolve_encounter',
          choiceId: activeOp.choiceId,
          amountVnd: parsedVnd,
        })}
      >
        <MonoIcon name="bank" size={14} />
        <span>Xác nhận {activeOp.actionVerb} {parsedVnd > 0 ? vnd(parsedVnd) : ''}</span>
      </button>
    </div>
  )
}

export function Chapter4CrisisScreen({
  chapter,
  state,
  isMuted = false,
  onToggleMute,
  onOpenSettings,
  onDispatch,
  onBack,
  onReplay,
  onOpenRules,
  onNextChapter,
}: {
  chapter: ChapterDefinition
  state: CrisisRunState
  isMuted?: boolean
  onToggleMute?: () => void
  onOpenSettings?: () => void
  onDispatch: (action: CrisisAction) => void
  onBack: () => void
  onReplay: () => void
  onOpenRules?: () => void
  onNextChapter?: () => void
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

  const dispatchWithFx = (action: CrisisAction) => {
    sound.playClick()
    const beforeCash = latestStateRef.current.cash
    const predicted = reduceCrisisRun(latestStateRef.current, action)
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
    const nextState = reduceCrisisRun(state, { type: 'roll_dice' })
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
      const nextTile = (prevPos + step) % CRISIS_TILES.length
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
    const crTile = CRISIS_TILES[i]
    return {
      ...tile,
      index: i,
      type: crTile?.kind ?? tile.type,
      label: crTile?.shortName ?? tile.label,
      category: crTile?.kind === 'macro_shock' || crTile?.kind === 'obligation' || crTile?.kind === 'stress_test'
        ? 'shock'
        : crTile?.kind === 'gold' || crTile?.kind === 'usd' || crTile?.kind === 'treasury' || crTile?.kind === 'illiquid'
          ? 'investment'
          : 'income',
    }
  })

  const netWorth = computeCrisisNetWorth(state)
  const goalNetWorth = computeCrisisGoalNetWorth(state)
  const debtRatio = computeCrisisDebtRatio(state)
  const liquidationTotal = computeCrisisLiquidationCash(state)
  const script = CRISIS_ROUND_SCRIPTS[state.round - 1] ?? CRISIS_ROUND_SCRIPTS[0]
  const displayTileIndex = animation ? animatedTile : state.position
  const inspectedTile = inspectedTileId !== null ? CRISIS_TILES[inspectedTileId] ?? null : null
  const cashLow = state.cash < CRISIS_WIN_GOALS.minCashBuffer

  const overlay = (
    <>
      <TopHud
        cash={state.cash}
        debt={state.debt}
        lawfulProceeds={netWorth}
        targetGoal={goalNetWorth}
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

      {/* MODAL SETUP CHIẾN LƯỢC PHÒNG THỦ BAN ĐẦU */}
      {state.phase === 'setup' && (
        <div className="cr-modal-backdrop">
          <section className="cr-modal-card" role="dialog" aria-modal="true" aria-label="Chọn thế phòng thủ Chương 4">
            <p className="cr-eyebrow">
              <MonoIcon name="market-shock" size={13} />
              <span>KHAI CHU KỲ KHỦNG HOẢNG · TIỀN MẶT: {vnd(state.cash)}</span>
            </p>
            <h2>Chọn Thế Phòng Thủ Quý 1/6</h2>
            <p className="cr-modal-quote">
              Mỗi lượt tung xúc xắc và dừng ô nào, bạn tự nhập số chỉ Vàng, USD, Kho bạc hay trả nợ ngay tại ô. Đích Quý 6: <strong>0 trễ nghĩa vụ</strong>, <strong>Đệm ≥ 30M</strong>, <strong>Nợ/TS ≤ 40%</strong> và <strong>Tài sản ròng ≥ {shortM(goalNetWorth)}</strong>.
            </p>
            <div className="cr-modal-choices">
              {CRISIS_STANCES.map(spec => (
                <button
                  key={spec.id}
                  type="button"
                  className="cr-choice-btn"
                  onClick={() => dispatchWithFx({ type: 'select_stance', stanceId: spec.id })}
                >
                  <strong>{spec.name}</strong>
                  <small>{spec.tagline}</small>
                  <span className="cr-impact-chips">
                    <span className="cr-impact-chip">{spec.allocationSummary}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* MODAL TÌNH HUỐNG Ô BÀN CỜ */}
      {state.phase === 'encounter' && state.pendingEncounter && !animation && (
        <div className="cr-modal-backdrop">
          <section className="cr-modal-card" role="dialog" aria-modal="true" aria-label={state.pendingEncounter.title}>
            <p className="cr-eyebrow">
              <MonoIcon name={tileIconName(state.pendingEncounter.kind)} size={13} />
              <span>{script.label} · Ô {state.position + 1}/18</span>
            </p>
            <h2>{state.pendingEncounter.title}</h2>
            <p className="cr-modal-quote">{state.pendingEncounter.description}</p>
            {state.pendingEncounter.facts && state.pendingEncounter.facts.length > 0 && (
              <div className="cr-facts-bar">
                {state.pendingEncounter.facts.map(fact => (
                  <div
                    key={fact.label}
                    className={`cr-fact-chip ${fact.tone === 'positive' ? 'is-positive' : fact.tone === 'negative' ? 'is-negative' : ''}`}
                  >
                    <small>{fact.label}</small>
                    <strong>{fact.value}</strong>
                  </div>
                ))}
              </div>
            )}
            {(() => {
              const enc = state.pendingEncounter
              const visibleChoices = enc.choices.filter(ch => !shouldHideCrisisPresetChoice(enc.kind, ch.id))
              return (
                <>
                  {(enc.kind === 'gold' || enc.kind === 'usd') && (
                    <CrisisUnitTradePanel key={enc.id} enc={enc} state={state} onSubmit={dispatchWithFx} />
                  )}
                  {(enc.kind === 'treasury' || enc.kind === 'illiquid' || enc.kind === 'bank') && (
                    <CrisisVndAmountPanel key={enc.id} enc={enc} state={state} onSubmit={dispatchWithFx} />
                  )}
                  <div className="cr-modal-choices">
                    {visibleChoices.map(ch => {
                      const notEnoughCash = (ch.cost ?? 0) > state.cash && ch.id !== 'obl_defer'
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          className="cr-choice-btn"
                          disabled={notEnoughCash}
                          onClick={() => dispatchWithFx({ type: 'resolve_encounter', choiceId: ch.id })}
                        >
                          <strong>{ch.label}</strong>
                          <small>{ch.detail}</small>
                          {ch.impactChips && ch.impactChips.length > 0 && (
                            <span className="cr-impact-chips">
                              {ch.impactChips.map(chip => (
                                <span key={chip} className="cr-impact-chip">{chip}</span>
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

      {/* MODAL XEM Ô KHI CHẠM */}
      {inspectedTile && !animation && (
        <div className="cr-modal-backdrop">
          <section className="cr-modal-card" role="dialog" aria-modal="true">
            <div className="cr-sheet-header">
              <span className="cr-tag">
                <MonoIcon name={tileIconName(inspectedTile.kind)} size={12} />
                <span>Ô {inspectedTile.id + 1}/18</span>
              </span>
              <button type="button" className="cr-close-btn" onClick={() => setInspectedTileId(null)}>Đóng</button>
            </div>
            <h2>{inspectedTile.name}</h2>
            <p className="cr-modal-quote">{inspectedTile.note}</p>
            <button type="button" className="cr-btn-secondary" onClick={() => setInspectedTileId(null)}>
              Trở về bàn cờ
            </button>
          </section>
        </div>
      )}

      {/* DRAWER DANH MỤC PHÒNG THỦ & SỔ CÁI (100% CHỈ XEM) */}
      {drawerTab && (
        <div className="cr-sheet-backdrop">
          <section className="cr-sheet-card" role="dialog" aria-modal="true" aria-label={`Túi đồ ${chapter.title}`}>
            <header className="cr-sheet-header">
              <div>
                <p className="cr-eyebrow">{script.label}</p>
                <h2>{drawerTab === 'portfolio' ? 'Tài Sản & Dư Nợ Đang Giữ' : 'Nhật Ký Sổ Cái'}</h2>
              </div>
              <button type="button" className="cr-close-btn" onClick={() => setDrawerTab(null)}>Đóng</button>
            </header>

            <div className="cr-sheet-tabs">
              <button
                type="button"
                className={`cr-sheet-tab ${drawerTab === 'portfolio' ? 'is-active' : ''}`}
                onClick={() => setDrawerTab('portfolio')}
              >
                Tài sản &amp; Nợ
              </button>
              <button
                type="button"
                className={`cr-sheet-tab ${drawerTab === 'journal' ? 'is-active' : ''}`}
                onClick={() => setDrawerTab('journal')}
              >
                Sổ cái ({state.ledger.length})
              </button>
            </div>

            {drawerTab === 'portfolio' ? (
              <div className="cr-list-stack">
                <div className="cr-stats-grid">
                  <span>Tiền mặt VND<strong>{vnd(state.cash)}</strong></span>
                  <span>Trái phiếu Kho bạc<strong>{vnd(state.treasuryBond)}</strong></span>
                  <span>Tiền gửi Kỳ hạn<strong>{vnd(state.termDeposit)}</strong></span>
                  <span>Vàng SJC ({state.goldChi} chỉ)<strong>{vnd(state.goldChi * state.goldPriceVnd)}</strong></span>
                  <span>USD ({state.usdReserve.toLocaleString('vi-VN')} $)<strong>{vnd(state.usdReserve * state.usdRateVnd)}</strong></span>
                  <span>Tài sản kẹt vốn<strong>{vnd(state.illiquidAsset)}</strong></span>
                  {state.debt > 0 && (
                    <span>Dư nợ hiện tại<strong>{vnd(state.debt)}</strong></span>
                  )}
                </div>
              </div>
            ) : (
              <div className="cr-list-stack">
                {state.ledger.length === 0 ? (
                  <p className="cr-advisor-note">Chưa có bút toán nào trong chu kỳ này.</p>
                ) : (
                  state.ledger.map(entry => (
                    <article key={entry.seq} className="cr-journal-item">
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

      {/* BÁO CÁO STRESS-TEST CUỐI QUÝ */}
      {state.phase === 'round_report' && state.lastRoundReport && !animation && (
        <div className="cr-modal-backdrop">
          <section className="cr-modal-card" role="dialog" aria-modal="true" aria-label="Báo cáo quý Chương 4">
            <p className="cr-eyebrow">
              <MonoIcon name="report" size={13} />
              <span>CHỐT {state.lastRoundReport.label}</span>
            </p>
            <h2>Báo Cáo Thanh Khoản &amp; Stress-Test</h2>
            <dl className="cr-report-dl">
              <div><dt>Thu nhập + lãi Kho bạc/Kỳ hạn</dt><dd>+{vnd(state.lastRoundReport.operatingIncome + state.lastRoundReport.termYield + state.lastRoundReport.treasuryYield)}</dd></div>
              <div><dt>Chi phí sinh hoạt &amp; vận hành</dt><dd>−{vnd(state.lastRoundReport.operatingCosts)}</dd></div>
              <div><dt>Lãi nợ phải trả trong quý</dt><dd>−{vnd(state.lastRoundReport.debtInterestPaid)}</dd></div>
              <div><dt>Tỷ lệ Nợ / Tổng tài sản</dt><dd>{(state.lastRoundReport.debtRatioAfter * 100).toFixed(0)}%</dd></div>
              <div><dt>Tài sản ròng chốt quý</dt><dd>{vnd(state.lastRoundReport.netWorthAfter)}</dd></div>
            </dl>
            <p className="cr-advisor-note">{state.lastRoundReport.advisorSummary}</p>
            <button type="button" className="cr-btn-gold" onClick={() => dispatchWithFx({ type: 'continue_round' })}>
              <span>Bước vào Quý {state.round + 1}/{state.totalRounds}</span>
              <MonoIcon name="arrow" size={14} />
            </button>
          </section>
        </div>
      )}

      {/* TỔNG KẾT CHƯƠNG 4 */}
      {state.phase === 'finished' && !animation && (
        <div className="cr-modal-backdrop">
          <section className="cr-modal-card" role="dialog" aria-modal="true" aria-label="Kết quả Chương 4">
            <p className="cr-eyebrow">
              <MonoIcon name={state.outcome === 'won' ? 'star' : 'personal-finance'} size={13} />
              <span>TỔNG KẾT CHƯƠNG 4 · {state.outcome === 'won' ? 'TOÀN THẮNG' : 'KẾT THÚC CHU KỲ'}</span>
            </p>
            <h2>{state.rankTitle}</h2>
            <div className="cr-goals-checklist">
              <div className={state.missedObligations === 0 ? 'is-ok' : 'is-miss'}>
                <span>1. Không trễ nghĩa vụ lần nào</span>
                <strong>{state.missedObligations} lần</strong>
              </div>
              <div className={netWorth >= goalNetWorth ? 'is-ok' : 'is-miss'}>
                <span>2. Tài sản ròng ≥ {shortM(goalNetWorth)}</span>
                <strong>{vnd(netWorth)}</strong>
              </div>
              <div className={state.cash >= CRISIS_WIN_GOALS.minCashBuffer ? 'is-ok' : 'is-miss'}>
                <span>3. Đệm tiền mặt ≥ 30M VND</span>
                <strong>{vnd(state.cash)}</strong>
              </div>
              <div className={debtRatio <= CRISIS_WIN_GOALS.maxDebtRatio ? 'is-ok' : 'is-miss'}>
                <span>4. Tỷ lệ Nợ / Tài sản ≤ 40%</span>
                <strong>{(debtRatio * 100).toFixed(0)}%</strong>
              </div>
            </div>
            <p className="cr-advisor-note">
              Vốn thanh khoản mang tiếp sang Chương 5: <strong>{vnd(liquidationTotal)}</strong> · Dư nợ mang theo: <strong>{vnd(state.debt)}</strong>.
            </p>
            {state.outcome === 'won' && onNextChapter && (
              <button type="button" className="cr-btn-emerald" onClick={onNextChapter}>
                <span>Tiếp tục Chương 5 (Nhân chuỗi &amp; Gọi vốn)</span>
                <MonoIcon name="arrow" size={14} />
              </button>
            )}
            <button type="button" className="cr-btn-gold" onClick={handleReplayClick}>Chơi lại Chương 4</button>
            <button type="button" className="cr-btn-secondary" onClick={onBack}>Về bản đồ chương</button>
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
        shakeScreen={state.outcome === 'bankrupt' || cashLow}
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
