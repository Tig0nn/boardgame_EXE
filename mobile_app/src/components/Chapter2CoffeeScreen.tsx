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
  computeSmartRestockQuote,
  DRINK_GROUPS,
  getCoffeeDiscountFactor,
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
  const [drawerTab, setDrawerTab] = useState<'inventory' | 'invest' | 'finance' | 'pnl' | null>(null)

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

  const netWorth = computeCoffeeNetWorth(state)
  const liquidationCarryover = computeCoffeeLiquidationCash(state)
  const inventoryVal = computeInventoryValue(state)
  const equipmentVal = computeEquipmentBookValue(state)
  const roasteryDepositVal = computeRoasteryDepositValue(state)
  const projected = computeProjectedMonthPnl(state)
  const restockQuote = computeSmartRestockQuote(state)
  const espressoUnlocked = hasEspressoMachine(state)
  const beanDiscountPct = Math.round((1 - getCoffeeDiscountFactor(state)) * 100)
  const lowStock = projected.missedCups > 0
  const liquidReserve = state.cash + state.savings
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

      {/* DẢI CHỈ SỐ QUÁN ĐƠN SẮC NGAY DƯỚI TOP HUD */}
      {state.modelId && (
        <button
          type="button"
          className={`cf-status-ribbon ${lowStock || projected.projectedProfit < 0 ? 'is-warning' : ''}`}
          onClick={() => {
            sound.playClick()
            setDrawerTab('inventory')
          }}
          title="Chạm để mở Kho Nguyên Liệu & Đầu Tư Quán"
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
              <span>Pha ~{state.stockCups}</span>
            </span>
            <span className={`cf-chip ${projected.projectedProfit < 0 ? 'cf-chip--rose' : 'cf-chip--mint'}`}>
              <MonoIcon name="growth" size={13} />
              <span>{projected.projectedProfit >= 0 ? '+' : ''}{fmtCompactM(projected.projectedProfit)}</span>
            </span>
          </span>
          <span className="cf-ribbon-cta">
            <span>Kho &amp; Menu</span>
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
          setDrawerTab('inventory')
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
              Khách ghé gọi món quán mới pha &amp; trừ đúng <strong>6 loại nguyên liệu vật lý</strong> (kg bột/hạt, lít sữa, hộp sữa đặc, matcha, ly-nắp). Chốt Tháng 6 đạt <strong>Tài sản ròng ≥ 120M</strong>, <strong>Tiền mặt + Tiết kiệm ≥ 15M</strong> và <strong>Lãi ròng dương</strong>!
            </p>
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
                    onClick={() => dispatchWithFx({ type: 'select_model', modelId: model.id })}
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
            <div className="cf-modal-choices">
              {state.pendingEncounter.choices.map(ch => {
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

      {/* SHEET QUẢN LÝ 4 TAB ĐƠN SẮC */}
      {drawerTab && (
        <div className="cf-sheet-backdrop">
          <section className="cf-sheet-card" role="dialog" aria-modal="true" aria-label={`Quản lý ${chapter.title}`}>
            <div className="cf-sheet-header">
              <div>
                <p className="cf-eyebrow">
                  <MonoIcon name="coffee" size={12} />
                  <span>{state.modelName || chapter.title} · TS RÒNG {fmtCompactM(netWorth)}</span>
                </p>
                <h2>Điều Hành Quán Cà Phê</h2>
              </div>
              <div className="cf-sheet-header__actions">
                <button type="button" className="cf-close-btn" aria-label="Đóng bảng điều hành" onClick={() => setDrawerTab(null)}>✕</button>
              </div>
            </div>

            <nav className="cf-tabs" aria-label="Tab Hub Quán Cà Phê">
              <button type="button" className={drawerTab === 'inventory' ? 'is-active' : ''} onClick={() => setDrawerTab('inventory')}>
                <MonoIcon name="box" size={13} />
                <span>Kho &amp; Menu</span>
              </button>
              <button type="button" className={drawerTab === 'invest' ? 'is-active' : ''} onClick={() => setDrawerTab('invest')}>
                <MonoIcon name="startup" size={13} />
                <span>Đầu tư</span>
              </button>
              <button type="button" className={drawerTab === 'finance' ? 'is-active' : ''} onClick={() => setDrawerTab('finance')}>
                <MonoIcon name="bank" size={13} />
                <span>Tài chính</span>
              </button>
              <button type="button" className={drawerTab === 'pnl' ? 'is-active' : ''} onClick={() => setDrawerTab('pnl')}>
                <MonoIcon name="report" size={13} />
                <span>Sổ Thu–Chi</span>
              </button>
            </nav>

            {/* TAB 1: KHO NGUYÊN LIỆU VẬT LÝ & MENU ĐỊNH GIÁ */}
            {drawerTab === 'inventory' && (
              <div className="cf-list-stack">
                <article className="cf-card">
                  <header>
                    <strong>Cân Đối Pha Chế Tháng {state.month}</strong>
                    <span className={`cf-tag ${projected.missedCups > 0 ? 'cf-tag--warn' : 'cf-tag--ok'}`}>
                      <span>{projected.missedCups > 0 ? `Thiếu ${projected.missedCups} ly` : 'Đủ nguyên liệu'}</span>
                    </span>
                  </header>
                  <div className="cf-stats-grid">
                    <span>Khách gọi dự kiến<strong>{projected.demandCups.toLocaleString('vi-VN')} ly</strong></span>
                    <span>Pha tối đa hiện có<strong>~{state.stockCups.toLocaleString('vi-VN')} ly</strong></span>
                    <span>Giá trị tồn kho<strong>{vnd(inventoryVal)}</strong></span>
                    <span>Sữa tươi hỏng cuối T{state.month}<strong className={projected.milkSpoiledLiters >= 5 ? 'cf-red' : ''}>~{projected.milkSpoiledLiters.toFixed(1)}L (−{fmtCompactM(projected.milkSpoilageLoss)})</strong></span>
                  </div>
                  {restockQuote.totalUnits > 0 ? (
                    <button
                      type="button"
                      className="cf-btn-gold"
                      disabled={state.phase !== 'rolling' || state.cash < restockQuote.totalCost}
                      onClick={() => dispatchWithFx({ type: 'restock_smart' })}
                    >
                      {state.cash >= restockQuote.totalCost
                        ? `Nhập nhanh đủ bán Tháng ${state.month} (−${vnd(restockQuote.totalCost)})`
                        : `Cần ${vnd(restockQuote.totalCost)} để nhập đủ`}
                    </button>
                  ) : (
                    <p>Nguyên liệu hiện tại đã đủ pha cho toàn bộ lượng khách dự kiến Tháng {state.month}.</p>
                  )}
                </article>

                <article className="cf-card">
                  <header>
                    <strong>Kho 6 Nhóm Nguyên Liệu Vật Lý</strong>
                    {beanDiscountPct > 0 && <span className="cf-tag cf-tag--ok">−{beanDiscountPct}% Bột &amp; Hạt</span>}
                  </header>
                  <div className="cf-sku-list">
                    {INGREDIENT_KEYS.map(key => {
                      const spec = INGREDIENT_CATALOG[key]
                      const qty = state.inventory[key] ?? 0
                      const unitPrice = getIngredientUnitPrice(state, key)
                      const stepCost = spec.packStep * unitPrice
                      const spoilPct = state.investments.industrialFridge
                        ? Math.round(COFFEE_RATES.milkSpoilageFridge * 100)
                        : Math.round(COFFEE_RATES.milkSpoilageBase * 100)
                      return (
                        <div key={key} className="cf-sku-row">
                          <div className="cf-sku-row__info">
                            <div className="cf-sku-row__head">
                              <strong>{spec.name}: {qty} {spec.unit}</strong>
                              {spec.perishable && (
                                <span className="cf-tag cf-tag--warn">Hỏng {spoilPct}%/th</span>
                              )}
                            </div>
                            <small>{spec.usageNote} · {(unitPrice / 1000).toFixed(1).replace(/\.0$/, '')}k/{spec.unit}</small>
                          </div>
                          <button
                            type="button"
                            className="cf-sku-row__buy"
                            disabled={state.phase !== 'rolling' || state.cash < stepCost}
                            onClick={() => dispatchWithFx({ type: 'buy_ingredient', key, quantity: spec.packStep })}
                          >
                            <strong>{spec.packLabel}</strong>
                            <small>−{fmtCompactM(stepCost)}</small>
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </article>

                <article className="cf-card">
                  <header>
                    <strong>Menu &amp; Thiết Lập Giá Bán</strong>
                    <span className="cf-tag">TB {Math.round(state.avgTicket / 1000)}k/ly</span>
                  </header>
                  <div className="cf-sku-list">
                    {(['phin', 'espresso', 'trend'] as DrinkGroupId[]).map(g => {
                      const spec = DRINK_GROUPS[g]
                      const lockedByMachine = Boolean(spec.requiresEspressoMachine && !espressoUnlocked)
                      const disabledGroup = lockedByMachine || (g === 'trend' && !state.menu.trendEnabled)
                      const line = projected.drinkBreakdown[g]
                      const grinderMult = state.investments.proGrinder ? 0.92 : 1.0
                      const estCogs = INGREDIENT_KEYS.reduce((sum, k) => {
                        const qty = spec.bom[k] ?? 0
                        if (!qty) return sum
                        const adj = (k === 'phinPowderKg' || k === 'espressoBeansKg') ? qty * grinderMult : qty
                        return sum + adj * getIngredientUnitPrice(state, k)
                      }, 0)

                      return (
                        <div key={g} className={`cf-menu-card ${disabledGroup ? 'is-locked' : ''}`}>
                          <header>
                            <div>
                              <strong>{spec.name}</strong>
                              <p>{spec.subtitle}</p>
                            </div>
                            {lockedByMachine ? (
                              <span className="cf-tag cf-tag--warn">Cần Máy Pha</span>
                            ) : g === 'trend' ? (
                              <button
                                type="button"
                                className="cf-mini-link-btn"
                                disabled={state.phase !== 'rolling'}
                                onClick={() => dispatchWithFx({ type: 'toggle_trend_menu' })}
                              >
                                <span>{state.menu.trendEnabled ? 'Đang BẬT' : 'Đang TẮT'}</span>
                              </button>
                            ) : (
                              <span className="cf-tag cf-tag--ok">Bán {line.sold}/{line.demand} ly</span>
                            )}
                          </header>
                          <div className="cf-tier-group">
                            {(['budget', 'standard', 'premium'] as PriceTier[]).map(tier => {
                              const price = spec.prices[tier]
                              const marginPct = Math.round(((price - estCogs) / price) * 100)
                              return (
                                <button
                                  key={tier}
                                  type="button"
                                  className={`cf-tier-btn ${state.menu.pricing[g] === tier && !disabledGroup ? 'is-active' : ''}`}
                                  disabled={state.phase !== 'rolling' || disabledGroup}
                                  onClick={() => dispatchWithFx({ type: 'set_price_tier', group: g, tier })}
                                >
                                  <small>{PRICE_TIER_LABELS[tier]}</small>
                                  <strong>{(price / 1000).toFixed(0)}k</strong>
                                  <small>Lãi gộp {marginPct}%</small>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </article>
              </div>
            )}

            {/* TAB 2: ĐẦU TƯ THIẾT BỊ, ĐA KÊNH & CHUỖI CUNG ỨNG */}
            {drawerTab === 'invest' && (
              <div className="cf-list-stack">
                <article className="cf-card">
                  <header>
                    <strong>Tài Sản Cố Định &amp; Cọc Cung Ứng</strong>
                    <span className="cf-tag">Công suất {state.maxCapacityCups} ly/th</span>
                  </header>
                  <div className="cf-stats-grid">
                    <span>Thiết bị (sau khấu hao 10%/th)<strong>{vnd(equipmentVal)}</strong></span>
                    <span>Cọc Xưởng Rang (hoàn 100%)<strong>{vnd(roasteryDepositVal)}</strong></span>
                  </div>
                </article>

                {([
                  { cat: 'equipment', title: '1. Thiết Bị Quán (Khấu hao 10%/th · tối thiểu 40%)' },
                  { cat: 'channel', title: '2. Đa Kênh Doanh Thu F&B' },
                  { cat: 'supply', title: '3. Chuỗi Cung Ứng & Bảo Quản' },
                ] as const).map(sec => (
                  <div key={sec.cat} className="cf-sku-list">
                    <p className="cf-section-label">{sec.title}</p>
                    {COFFEE_INVESTMENTS.filter(item => item.category === sec.cat).map(item => {
                      const owned = state.investments[item.id]
                      const upgradeDiscount = item.id === 'espresso2Group' && state.investments.espresso1Group ? 18_000_000 : 0
                      const effectiveCost = item.cost - upgradeDiscount
                      return (
                        <article key={item.id} className="cf-card">
                          <header>
                            <strong>{item.name}</strong>
                            {owned ? (
                              <span className="cf-tag cf-tag--ok">Đã sở hữu</span>
                            ) : (
                              <span className="cf-tag">{shortM(effectiveCost)}</span>
                            )}
                          </header>
                          <p>{item.summary}</p>
                          <span className="cf-impact-chips">
                            {item.effectChips.map(chip => (
                              <span key={chip} className="cf-impact-chip">{chip}</span>
                            ))}
                            {upgradeDiscount > 0 && !owned && (
                              <span className="cf-impact-chip">Giảm −18M nâng từ 1G</span>
                            )}
                          </span>
                          {!owned ? (
                            <button
                              type="button"
                              className="cf-btn-emerald"
                              disabled={state.phase !== 'rolling' || state.cash < effectiveCost}
                              onClick={() => dispatchWithFx({ type: 'buy_investment', id: item.id })}
                            >
                              Đầu tư ngay (−{vnd(effectiveCost)})
                            </button>
                          ) : item.id === 'deliveryApp' ? (
                            <button
                              type="button"
                              className={state.deliveryAppActive ? 'cf-btn-warn' : 'cf-btn-secondary'}
                              disabled={state.phase !== 'rolling'}
                              onClick={() => dispatchWithFx({ type: 'toggle_delivery_app' })}
                            >
                              {state.deliveryAppActive ? 'Tạm TẮT App (giảm phí 22%)' : 'BẬT lại App (+24% đơn)'}
                            </button>
                          ) : null}
                        </article>
                      )
                    })}
                  </div>
                ))}
              </div>
            )}

            {/* TAB 3: TÀI CHÍNH DỰ PHÒNG & VAY VỐN */}
            {drawerTab === 'finance' && (
              <div className="cf-list-stack">
                <article className="cf-card">
                  <header>
                    <strong>Quỹ Tiết Kiệm Linh Hoạt (0,45%/tháng)</strong>
                    <span>{vnd(state.savings)}</span>
                  </header>
                  <p>Lãi suất sát ngân hàng 2026 (~5,4%/năm), rút tức thì bất kỳ lúc nào và tính vào đệm thanh khoản ≥ 15M.</p>
                  <div className="cf-card-actions">
                    <button
                      type="button"
                      className="cf-btn-emerald"
                      disabled={state.phase !== 'rolling' || state.cash < 10_000_000}
                      onClick={() => dispatchWithFx({ type: 'deposit_savings', amount: 10_000_000 })}
                    >
                      Gửi +10M
                    </button>
                    <button
                      type="button"
                      className="cf-btn-gold"
                      disabled={state.phase !== 'rolling' || state.cash < 20_000_000}
                      onClick={() => dispatchWithFx({ type: 'deposit_savings', amount: 20_000_000 })}
                    >
                      Gửi +20M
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
                    <strong>Chứng Chỉ Quỹ Trái Phiếu (0,7%/tháng)</strong>
                    <span>{vnd(state.bondFund)}</span>
                  </header>
                  <p>Phù hợp cho phần vốn nhàn rỗi trung hạn (~8,4%/năm), tăng lợi nhuận đầu tư hàng tháng.</p>
                  <div className="cf-card-actions">
                    <button
                      type="button"
                      className="cf-btn-emerald"
                      disabled={state.phase !== 'rolling' || state.cash < 15_000_000}
                      onClick={() => dispatchWithFx({ type: 'deposit_bond_fund', amount: 15_000_000 })}
                    >
                      Mua +15M
                    </button>
                    <button
                      type="button"
                      className="cf-btn-secondary"
                      disabled={state.phase !== 'rolling' || state.bondFund <= 0}
                      onClick={() => dispatchWithFx({ type: 'withdraw_bond_fund', amount: state.bondFund })}
                    >
                      Bán hết
                    </button>
                  </div>
                </article>

                <article className="cf-card">
                  <header>
                    <strong>Góp Vốn Xưởng Rang Đối Tác (20M)</strong>
                    <span>{state.roasteryEquity > 0 ? vnd(state.roasteryEquity) : 'Chưa góp'}</span>
                  </header>
                  <p>Nhận cổ tức thực tế 1,2%–1,8%/tháng (240k–360k/th) và được giảm thêm 5% giá nhập Bột &amp; Hạt.</p>
                  <div className="cf-card-actions">
                    {state.roasteryEquity <= 0 ? (
                      <button
                        type="button"
                        className="cf-btn-gold"
                        disabled={state.phase !== 'rolling' || state.cash < COFFEE_RATES.roasteryEquityStake}
                        onClick={() => dispatchWithFx({ type: 'invest_roastery_equity' })}
                      >
                        Góp vốn 20M
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="cf-btn-secondary"
                        disabled={state.phase !== 'rolling'}
                        onClick={() => dispatchWithFx({ type: 'exit_roastery_equity' })}
                      >
                        Thoái vốn (+20M mặt)
                      </button>
                    )}
                  </div>
                </article>

                <article className="cf-card">
                  <header>
                    <strong>Vốn Vay Lưu Động SME (1%/tháng)</strong>
                    <span className={state.debt > 0 ? 'cf-red' : ''}>{vnd(state.debt)}</span>
                  </header>
                  <p>Lãi suất vay kinh doanh thực tế 12%/năm. Dùng khi cần nhập nguyên liệu hoặc thiết bị gấp, tránh trễ đơn khách.</p>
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
                      disabled={state.phase !== 'rolling' || state.debt <= 0 || state.cash < Math.min(state.debt, 15_000_000)}
                      onClick={() => dispatchWithFx({ type: 'repay_loan', amount: Math.min(state.debt, 15_000_000) })}
                    >
                      Trả {shortM(Math.min(state.debt, 15_000_000))}
                    </button>
                  </div>
                </article>
              </div>
            )}

            {/* TAB 4: SỔ THU-CHI & KẾ TOÁN */}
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
