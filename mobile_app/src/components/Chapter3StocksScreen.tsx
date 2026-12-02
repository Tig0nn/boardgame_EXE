import { useEffect, useRef, useState } from 'react'
import type { ChapterDefinition } from '../../../src/data/chapters.ts'
import {
  computeBreakEvenPrice,
  computeEligibleStockValue,
  computeMarginLimit,
  computeMarginRatio,
  computePortfolioValue,
  computeStocksLiquidationCash,
  computeStocksNetWorth,
  countActiveOrders,
  getAssetValuationLabel,
  getTickerFundamentals,
  reduceStocksRun,
  STOCK_ASSET_BY_TICKER,
  STOCK_ASSETS,
  STOCK_ROUND_SCRIPTS,
  STOCK_TILES,
  STOCKS_RATES,
  STOCKS_WIN_GOALS,
  type MarketStance,
  type StocksAction,
  type StocksRunState,
  type StockTileKind,
  type StopLossPct,
  type TakeProfitPct,
} from '../../../src/game/chapter3-stocks/index.ts'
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
import './chapter3-stocks.css'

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
const fmtAssetPrice = (ticker: string, price: number) =>
  ticker === 'GOLD'
    ? `${(price / 1_000_000).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1').replace('.', ',')}M/chỉ`
    : `${(price / 1000).toFixed(1).replace(/\.0$/, '')}k`
const STANCE_LABELS: Record<MarketStance, string> = {
  offensive: 'Tấn công',
  balanced: 'Cân bằng',
  defensive: 'Phòng thủ',
}
const delay = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms))

function tileIconName(kind: StockTileKind): MonoIconName {
  switch (kind) {
    case 'stock': return 'growth'
    case 'ipo': return 'startup'
    case 'gold': return 'cash'
    case 'bank': return 'bank'
    case 'report': return 'report'
    case 'news': return 'megaphone'
    case 'exchange': return 'operations'
    case 'event': return 'market-shock'
    case 'start':
    default:
      return 'chapter'
  }
}

export function Chapter3StocksScreen({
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
  state: StocksRunState
  aiCompanionExtended?: boolean
  isMuted?: boolean
  onToggleMute?: () => void
  onOpenSettings?: () => void
  onDispatch: (action: StocksAction) => void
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
  const [drawerTab, setDrawerTab] = useState<'board' | 'portfolio' | 'finance' | 'journal' | null>(null)
  const [nextStance, setNextStance] = useState<MarketStance | null>(null)
  const [journalNote, setJournalNote] = useState('')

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

  const dispatchWithFx = (action: StocksAction) => {
    sound.playClick()
    const preview = reduceStocksRun(state, action)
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
      const nextTile = (prevPos + step) % STOCK_TILES.length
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
    setNextStance(null)
    setJournalNote('')
    onReplay()
  }

  const boardCoordinates = tilesB18Data.map((tile, i) => {
    const stTile = STOCK_TILES[i]
    return {
      ...tile,
      index: i,
      type: stTile?.kind ?? tile.type,
      label: stTile?.shortName ?? tile.label,
      category: stTile?.kind === 'event' || stTile?.kind === 'news'
        ? 'shock'
        : stTile?.kind === 'stock' || stTile?.kind === 'gold' || stTile?.kind === 'exchange'
          ? 'investment'
          : 'income',
    }
  })

  const netWorth = computeStocksNetWorth(state)
  const liquidationTotal = computeStocksLiquidationCash(state)
  const portfolioVal = computePortfolioValue(state)
  const eligibleStockVal = computeEligibleStockValue(state)
  const marginLimit = computeMarginLimit(state)
  const marginRoom = Math.max(0, marginLimit - state.marginDebt)
  const marginRatio = computeMarginRatio(state)
  const totalDebt = state.debt + state.marginDebt
  const distinctAssets = state.holdings.filter(h => h.shares > 0).length
  const activeOrders = countActiveOrders(state)
  const script = STOCK_ROUND_SCRIPTS[state.round - 1] ?? STOCK_ROUND_SCRIPTS[0]
  const displayTileIndex = animation ? animatedTile : state.position
  const inspectedTile = inspectedTileId !== null ? STOCK_TILES[inspectedTileId] ?? null : null
  const canSubscribeIpo = state.ipoAvailable && !state.ipoSubscribed && state.phase === 'rolling'
  const marginWarning = state.marginDebt > 0 && marginRatio < 0.45

  const overlay = (
    <>
      <TopHud
        cash={state.cash}
        debt={totalDebt}
        lawfulProceeds={netWorth}
        targetGoal={STOCKS_WIN_GOALS.minNetWorth}
        lap={state.round}
        totalLaps={state.totalRounds}
        isMuted={isMuted}
        onToggleMute={onToggleMute}
        onHome={onBack}
        onOpenSettings={onOpenSettings}
      />

      {/* DẢI CHỈ SỐ THỊ TRƯỜNG ĐƠN SẮC NGAY DƯỚI TOP HUD */}
      <button
        type="button"
        className={`st-status-ribbon ${marginWarning ? 'is-warning' : ''}`}
        onClick={() => {
          sound.playClick()
          setDrawerTab('board')
        }}
        title="Chạm để mở Bảng Điện, Danh Mục & Nhật Ký"
      >
        <span className="st-ribbon-chips">
          <span className="st-chip st-chip--cyan">
            <MonoIcon name="growth" size={13} />
            <span>VNX {state.vnxIndex}</span>
          </span>
          <span className={`st-chip ${state.fearGreed >= 75 || state.fearGreed <= 20 ? 'st-chip--rose' : 'st-chip--amber'}`}>
            <MonoIcon name="market-shock" size={13} />
            <span>F&amp;G {state.fearGreed}</span>
          </span>
          <span className={`st-chip ${distinctAssets >= STOCKS_WIN_GOALS.minDistinctAssets ? 'st-chip--mint' : ''}`}>
            <MonoIcon name="operations" size={13} />
            <span>{distinctAssets}/3 mã</span>
          </span>
          <span className={`st-chip ${marginWarning ? 'st-chip--rose' : ''}`}>
            <MonoIcon name="lock" size={13} />
            <span>{state.marginDebt > 0 ? `MG ${Math.round(marginRatio * 100)}%` : `${activeOrders}/3 lệnh`}</span>
          </span>
        </span>
        <span className="st-ribbon-cta">
          <span>Sàn</span>
          <MonoIcon name="arrow" size={12} />
        </span>
      </button>

      <BottomControls
        onRollDice={handleRollClick}
        canRoll={!rollDisabled}
        isRolling={animation === 'dice'}
        lastDiceValue={state.lastDice ?? undefined}
        onOpenBag={() => {
          sound.playClick()
          setDrawerTab('board')
        }}
        onOpenGuide={onOpenRules}
      />

      {/* MODAL TÌNH HUỐNG KHI DỪNG Ô TRÊN SÀN */}
      {state.phase === 'encounter' && state.pendingEncounter && !animation && (
        <div className="st-modal-backdrop">
          <section className="st-modal-card" role="dialog" aria-modal="true" aria-label={state.pendingEncounter.title}>
            <p className="st-eyebrow">
              <MonoIcon name={tileIconName(state.pendingEncounter.kind)} size={13} />
              <span>{script.label} · Ô {state.position + 1}/18</span>
            </p>
            <h2>{state.pendingEncounter.title}</h2>
            <p className="st-modal-quote">{state.pendingEncounter.description}</p>
            {state.pendingEncounter.facts && state.pendingEncounter.facts.length > 0 && (
              <div className="st-facts-bar" aria-label="Thông số tính nhanh trước quyết định">
                {state.pendingEncounter.facts.map(fact => (
                  <div
                    key={fact.label}
                    className={`st-fact-chip ${fact.tone === 'positive' ? 'is-positive' : fact.tone === 'negative' ? 'is-negative' : ''}`}
                  >
                    <small>{fact.label}</small>
                    <strong>{fact.value}</strong>
                  </div>
                ))}
              </div>
            )}
            <div className="st-modal-choices">
              {state.pendingEncounter.choices.map(ch => {
                const notEnoughCash = (ch.cost ?? 0) > state.cash && ch.id !== 'ev_fee'
                return (
                  <button
                    key={ch.id}
                    type="button"
                    className="st-choice-btn"
                    disabled={notEnoughCash}
                    onClick={() => dispatchWithFx({ type: 'resolve_encounter', choiceId: ch.id })}
                  >
                    <strong>{ch.label}</strong>
                    <small>{ch.detail}</small>
                    {ch.impactChips && ch.impactChips.length > 0 && (
                      <span className="st-impact-chips">
                        {ch.impactChips.map(chip => (
                          <span key={chip} className="st-impact-chip">{chip}</span>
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

      {/* MODAL XEM CHI TIẾT Ô TRÊN BÀN CỜ */}
      {inspectedTile && !animation && (
        <div className="st-modal-backdrop">
          <section className="st-modal-card" role="dialog" aria-modal="true">
            <div className="st-sheet-header">
              <span className="st-tag">
                <MonoIcon name={tileIconName(inspectedTile.kind)} size={12} />
                <span>Ô {inspectedTile.id + 1}/18</span>
              </span>
              <button type="button" className="st-close-btn" onClick={() => setInspectedTileId(null)}>Đóng</button>
            </div>
            <h2>{inspectedTile.name}</h2>
            <p className="st-modal-quote">{inspectedTile.note}</p>
            {inspectedTile.ticker && (() => {
              const t = inspectedTile.ticker
              const f = getTickerFundamentals(state, t)
              return (
                <div className="st-stats-grid">
                  <span>Giá hiện tại<strong>{fmtAssetPrice(t, state.prices[t])}</strong></span>
                  <span>Định giá<strong>{getAssetValuationLabel(state, t)}</strong></span>
                  {f.pe !== null && <span>P/E · ROE<strong>{f.pe}x · {f.roePct}%</strong></span>}
                  {f.ocfStatus !== 'n/a' && (
                    <span>Dòng tiền OCF<strong>{f.ocfStatus === 'positive' ? 'Dương' : f.ocfStatus === 'negative' ? 'Âm' : 'Yếu'}</strong></span>
                  )}
                </div>
              )
            })()}
            <button type="button" className="st-btn-secondary" onClick={() => setInspectedTileId(null)}>
              Trở về bàn cờ
            </button>
          </section>
        </div>
      )}

      {/* SHEET 4 TAB ĐƠN SẮC */}
      {drawerTab && (
        <div className="st-sheet-backdrop">
          <section className="st-sheet-card" role="dialog" aria-modal="true" aria-label={`Quản lý ${chapter.title}`}>
            <div className="st-sheet-header">
              <div>
                <p className="st-eyebrow">
                  <MonoIcon name="growth" size={12} />
                  <span>{script.label} · TS RÒNG {fmtCompactM(netWorth)}</span>
                </p>
                <h2>Sàn Chứng Khoán 2026</h2>
              </div>
              <div className="st-sheet-header__actions">
                <button type="button" className="st-close-btn" aria-label="Đóng bảng điện" onClick={() => setDrawerTab(null)}>✕</button>
              </div>
            </div>

            <nav className="st-tabs" aria-label="Tab Hub Sàn Chứng Khoán">
              <button type="button" className={drawerTab === 'board' ? 'is-active' : ''} onClick={() => setDrawerTab('board')}>
                <MonoIcon name="growth" size={13} />
                <span>Bảng Điện</span>
              </button>
              <button type="button" className={drawerTab === 'portfolio' ? 'is-active' : ''} onClick={() => setDrawerTab('portfolio')}>
                <MonoIcon name="operations" size={13} />
                <span>Danh Mục ({distinctAssets})</span>
              </button>
              <button type="button" className={drawerTab === 'finance' ? 'is-active' : ''} onClick={() => setDrawerTab('finance')}>
                <MonoIcon name="bank" size={13} />
                <span>Quỹ &amp; MG</span>
              </button>
              <button type="button" className={drawerTab === 'journal' ? 'is-active' : ''} onClick={() => setDrawerTab('journal')}>
                <MonoIcon name="report" size={13} />
                <span>Nhật Ký</span>
              </button>
            </nav>

            {/* TAB 1: BẢNG ĐIỆN 9 MÃ (LÔ 100 CP / CHỈ VÀNG + 4 CHỈ SỐ P/E ROE D/E OCF) */}
            {drawerTab === 'board' && (
              <div className="st-list-stack">
                {canSubscribeIpo && (
                  <article className="st-card st-card--ipo">
                    <header>
                      <strong>IPO SolarX (Quý 2 · Giá 20k · Lô 100 cp)</strong>
                      <span className="st-tag st-tag--cheap">0% phí MG</span>
                    </header>
                    <p>Năng lượng tái tạo có hợp đồng dài hạn, P/E 11,2x, dòng tiền OCF dương. Chỉ mở trong Quý 2.</p>
                    <div className="st-card-actions">
                      <button
                        type="button"
                        className="st-btn-emerald"
                        disabled={state.cash < 20_000_000}
                        onClick={() => dispatchWithFx({ type: 'subscribe_ipo', amountVnd: 20_000_000 })}
                      >
                        Đăng ký 10 lô (20M)
                      </button>
                      <button
                        type="button"
                        className="st-btn-gold"
                        disabled={state.cash < 30_000_000}
                        onClick={() => dispatchWithFx({ type: 'subscribe_ipo', amountVnd: 30_000_000 })}
                      >
                        Đăng ký 15 lô (30M)
                      </button>
                    </div>
                  </article>
                )}

                {STOCK_ASSETS.filter(a => !a.isIpo || state.round >= 2).map(asset => {
                  const livePrice = state.prices[asset.ticker]
                  const prevPrice = state.prevPrices[asset.ticker] || livePrice
                  const pct = prevPrice > 0 ? ((livePrice - prevPrice) / prevPrice) * 100 : 0
                  const valLabel = getAssetValuationLabel(state, asset.ticker)
                  const valClass = valLabel === 'Rẻ' ? 'st-tag--cheap' : valLabel === 'Đắt' ? 'st-tag--expensive' : 'st-tag--fair'
                  const held = state.holdings.find(h => h.ticker === asset.ticker && h.shares > 0)
                  const f = getTickerFundamentals(state, asset.ticker)
                  const feeRate = asset.ticker === 'GOLD' ? 0 : STOCKS_RATES.brokerageFeePct
                  const lotOptions = asset.ticker === 'GOLD' ? [1, 2] : [1, 3, 5]

                  return (
                    <article key={asset.ticker} className="st-card">
                      <header>
                        <strong>{asset.ticker} · {asset.sectorLabel}</strong>
                        <span className={`st-tag ${valClass}`}>{valLabel}</span>
                      </header>
                      <div className="st-stats-grid">
                        <span>Giá ({asset.ticker === 'GOLD' ? 'chỉ' : 'lô 100'})<strong>{fmtAssetPrice(asset.ticker, livePrice)}</strong></span>
                        <span>Biến động<strong className={pct < 0 ? 'st-red' : 'st-green'}>{pct >= 0 ? '+' : ''}{pct.toFixed(1)}%</strong></span>
                        <span>Cổ tức/năm<strong>{(asset.dividendBps / 100).toFixed(1)}%</strong></span>
                        <span>Đang giữ<strong>{held ? `${held.shares.toLocaleString('vi-VN')} ${asset.unitLabel}` : `0 ${asset.unitLabel}`}</strong></span>
                      </div>
                      {f.pe !== null ? (
                        <div className="st-fundamentals">
                          <span>P/E<strong className={f.pe >= 32 ? 'st-red' : ''}>{f.pe}x</strong></span>
                          <span>ROE<strong>{f.roePct}%</strong></span>
                          <span>Nợ D/E<strong className={(f.debtToEquity ?? 0) >= 2.2 ? 'st-red' : ''}>{f.debtToEquity}x</strong></span>
                          <span>Dòng tiền<strong className={f.ocfStatus === 'positive' ? 'st-green' : 'st-red'}>{f.ocfStatus === 'positive' ? 'Dương' : f.ocfStatus === 'negative' ? 'Âm' : 'Yếu'}</strong></span>
                        </div>
                      ) : (
                        <p className="st-hint-line">{f.genZHint}</p>
                      )}
                      {f.pe !== null && <p className="st-hint-line">{f.genZHint}</p>}
                      <div className="st-lot-actions">
                        {lotOptions.map(lots => {
                          const gross = lots * asset.lotSize * livePrice
                          const costWithFee = gross + Math.round(gross * feeRate)
                          const disabled = state.phase !== 'rolling' || state.cash < costWithFee
                          return (
                            <button
                              key={lots}
                              type="button"
                              className="st-lot-btn"
                              disabled={disabled}
                              onClick={() => dispatchWithFx({ type: 'buy_lots', ticker: asset.ticker, lots })}
                            >
                              <strong>+{lots} {asset.ticker === 'GOLD' ? 'chỉ' : `lô (${lots * 100})`}</strong>
                              <small>−{fmtCompactM(costWithFee)}{feeRate > 0 ? ' · MG' : ''}</small>
                            </button>
                          )
                        })}
                      </div>
                    </article>
                  )
                })}
              </div>
            )}

            {/* TAB 2: DANH MỤC & LỆNH ĐIỀU KIỆN TÙY CHỈNH MỐC */}
            {drawerTab === 'portfolio' && (
              <div className="st-list-stack">
                <article className="st-card">
                  <header>
                    <strong>Tổng Danh Mục Đầu Tư</strong>
                    <span className="st-tag">{activeOrders}/{STOCKS_WIN_GOALS.maxConditionalOrders} lệnh chờ</span>
                  </header>
                  <div className="st-stats-grid">
                    <span>Giá trị cổ phiếu / vàng<strong>{vnd(portfolioVal)}</strong></span>
                    <span>Đa dạng tài sản<strong>{distinctAssets}/3 mã tối thiểu</strong></span>
                  </div>
                </article>

                {state.holdings.filter(h => h.shares > 0).length === 0 && (
                  <article className="st-card">
                    <p>Chưa nắm giữ cổ phiếu, VN30ETF hay chỉ Vàng nào. Mở Tab Bảng Điện để đặt lệnh lô chẵn 100 cp hoặc chỉ vàng.</p>
                  </article>
                )}

                {state.holdings.filter(h => h.shares > 0).map(h => {
                  const def = STOCK_ASSET_BY_TICKER[h.ticker]
                  const livePrice = state.prices[h.ticker]
                  const pnlPct = h.avgCost > 0 ? ((livePrice - h.avgCost) / h.avgCost) * 100 : 0
                  const breakEven = computeBreakEvenPrice(h.avgCost, h.ticker)
                  const slFull = activeOrders >= STOCKS_WIN_GOALS.maxConditionalOrders && h.stopLossPct === null
                  const tpFull = activeOrders >= STOCKS_WIN_GOALS.maxConditionalOrders && h.takeProfitPct === null

                  return (
                    <article key={h.ticker} className="st-card">
                      <header>
                        <strong>{h.ticker} · {h.shares.toLocaleString('vi-VN')} {def.unitLabel}</strong>
                        <span className={pnlPct >= 0 ? 'st-green' : 'st-red'}>
                          {pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(1)}%
                        </span>
                      </header>
                      <div className="st-stats-grid">
                        <span>Giá vốn TB<strong>{fmtAssetPrice(h.ticker, h.avgCost)}</strong></span>
                        <span>Giá hiện tại<strong>{fmtAssetPrice(h.ticker, livePrice)}</strong></span>
                        <span>Hòa vốn sau phí/thuế<strong>{fmtAssetPrice(h.ticker, breakEven)}</strong></span>
                        <span>Giá trị vị thế<strong>{vnd(h.shares * livePrice)}</strong></span>
                      </div>

                      <div className="st-threshold-block">
                        <small>Cắt lỗ tự động ({def.ticker === 'GOLD' ? 'spread 1,5%' : 'thuế 0,1% + phí 0,15%'}):</small>
                        <div className="st-threshold-pills">
                          {([null, 8, 12, 18] as Array<StopLossPct | null>).map(pct => (
                            <button
                              key={pct ?? 'off'}
                              type="button"
                              className={`st-pill-btn ${h.stopLossPct === pct ? 'is-active' : ''}`}
                              disabled={state.phase !== 'rolling' || (pct !== null && slFull)}
                              onClick={() => dispatchWithFx({ type: 'set_order_threshold', ticker: h.ticker, orderType: 'stop_loss', pct })}
                            >
                              {pct === null ? 'Tắt' : `−${pct}%`}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="st-threshold-block">
                        <small>Chốt lời tự động:</small>
                        <div className="st-threshold-pills">
                          {([null, 15, 25, 35] as Array<TakeProfitPct | null>).map(pct => (
                            <button
                              key={pct ?? 'off'}
                              type="button"
                              className={`st-pill-btn ${h.takeProfitPct === pct ? 'is-active' : ''}`}
                              disabled={state.phase !== 'rolling' || (pct !== null && tpFull)}
                              onClick={() => dispatchWithFx({ type: 'set_order_threshold', ticker: h.ticker, orderType: 'take_profit', pct })}
                            >
                              {pct === null ? 'Tắt' : `+${pct}%`}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="st-card-actions">
                        <button
                          type="button"
                          className="st-btn-azure"
                          disabled={state.phase !== 'rolling'}
                          onClick={() => dispatchWithFx({ type: 'sell_asset', ticker: h.ticker, shareRatio: 0.5 })}
                        >
                          Bán 50%
                        </button>
                        <button
                          type="button"
                          className="st-btn-warn"
                          disabled={state.phase !== 'rolling'}
                          onClick={() => dispatchWithFx({ type: 'sell_asset', ticker: h.ticker, shareRatio: 1 })}
                        >
                          Bán hết ({def.ticker === 'GOLD' ? 'spread 1,5%' : 'phí+thuế 0,25%'})
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}

            {/* TAB 3: QUỸ DỰ PHÒNG, TRÁI PHIẾU & MARGIN */}
            {drawerTab === 'finance' && (
              <div className="st-list-stack">
                <article className="st-card">
                  <header>
                    <strong>Tiết Kiệm Linh Hoạt (1,25%/quý)</strong>
                    <span>{vnd(state.savings)}</span>
                  </header>
                  <p>Lãi suất ~5%/năm, rút tức thì về tiền mặt giao dịch khi cần bắt đáy hoặc giảm đòn bẩy.</p>
                  <div className="st-card-actions">
                    <button
                      type="button"
                      className="st-btn-emerald"
                      disabled={state.phase !== 'rolling' || state.cash < 15_000_000}
                      onClick={() => dispatchWithFx({ type: 'deposit_savings', amount: 15_000_000 })}
                    >
                      Gửi +15M
                    </button>
                    <button
                      type="button"
                      className="st-btn-secondary"
                      disabled={state.phase !== 'rolling' || state.savings <= 0}
                      onClick={() => dispatchWithFx({ type: 'withdraw_savings', amount: state.savings })}
                    >
                      Rút hết
                    </button>
                  </div>
                </article>

                <article className="st-card">
                  <header>
                    <strong>Quỹ Trái Phiếu Doanh Nghiệp (1,8%/quý)</strong>
                    <span>{vnd(state.bondFund)}</span>
                  </header>
                  <p>Sinh lời ~7,2%/năm ít biến động giá hơn cổ phiếu, giúp ổn định phần phòng thủ của tài khoản.</p>
                  <div className="st-card-actions">
                    <button
                      type="button"
                      className="st-btn-emerald"
                      disabled={state.phase !== 'rolling' || state.cash < 15_000_000}
                      onClick={() => dispatchWithFx({ type: 'deposit_bond_fund', amount: 15_000_000 })}
                    >
                      Mua +15M
                    </button>
                    <button
                      type="button"
                      className="st-btn-secondary"
                      disabled={state.phase !== 'rolling' || state.bondFund <= 0}
                      onClick={() => dispatchWithFx({ type: 'withdraw_bond_fund', amount: state.bondFund })}
                    >
                      Rút hết
                    </button>
                  </div>
                </article>

                <article className="st-card">
                  <header>
                    <strong>Vay Ký Quỹ Margin (3%/quý · Call &lt; 35%)</strong>
                    <span className={marginWarning ? 'st-red' : ''}>{vnd(state.marginDebt)}</span>
                  </header>
                  <div className="st-stats-grid">
                    <span>Cổ phiếu làm TSĐB<strong>{vnd(eligibleStockVal)}</strong></span>
                    <span>Hạn mức tối đa (40%)<strong>{vnd(marginLimit)}</strong></span>
                    <span>Còn được vay<strong>{vnd(marginRoom)}</strong></span>
                    <span>Tỷ lệ ký quỹ<strong className={marginWarning ? 'st-red' : 'st-green'}>{Math.round(marginRatio * 100)}% (Call &lt; 35%)</strong></span>
                  </div>
                  {state.marginDebt > 0 && (
                    <div className="st-margin-meter" aria-label="Thanh an toàn Margin">
                      <div
                        className={`st-margin-meter__fill ${marginRatio < 0.45 ? 'is-danger' : ''}`}
                        style={{ width: `${Math.max(8, Math.min(100, Math.round(marginRatio * 100)))}%` }}
                      />
                    </div>
                  )}
                  <div className="st-card-actions">
                    <button
                      type="button"
                      className="st-btn-azure"
                      disabled={state.phase !== 'rolling' || marginRoom < 10_000_000}
                      onClick={() => dispatchWithFx({ type: 'borrow_margin', amount: 10_000_000 })}
                    >
                      Vay Margin +10M
                    </button>
                    <button
                      type="button"
                      className="st-btn-gold"
                      disabled={state.phase !== 'rolling' || state.marginDebt <= 0 || state.cash <= 0}
                      onClick={() => dispatchWithFx({ type: 'repay_margin', amount: Math.min(state.cash, state.marginDebt) })}
                    >
                      Trả Margin
                    </button>
                  </div>
                </article>

                {state.debt > 0 && (
                  <article className="st-card">
                    <header>
                      <strong>Nợ Mang Từ Chương 2 (1,5%/quý)</strong>
                      <span className="st-red">{vnd(state.debt)}</span>
                    </header>
                    <div className="st-card-actions">
                      <button
                        type="button"
                        className="st-btn-gold"
                        disabled={state.phase !== 'rolling' || state.cash < Math.min(state.debt, 15_000_000)}
                        onClick={() => dispatchWithFx({ type: 'repay_debt', amount: Math.min(state.debt, 15_000_000) })}
                      >
                        Trả nợ {shortM(Math.min(state.debt, 15_000_000))}
                      </button>
                    </div>
                  </article>
                )}
              </div>
            )}

            {/* TAB 4: NHẬT KÝ CHỐT QUÝ, BẢNG TỔNG HỢP & SỔ KẾ TOÁN */}
            {drawerTab === 'journal' && (
              <div className="st-list-stack">
                <article className="st-card">
                  <header>
                    <strong>{script.label}</strong>
                    <span className="st-tag">VNX {state.vnxIndex} · F&amp;G {state.fearGreed}</span>
                  </header>
                  <p>{script.headline}</p>
                </article>

                {(state.pendingObligations ?? 0) > 0 && (
                  <div className="st-obligation-banner" role="status">
                    <MonoIcon name="report" size={16} />
                    <div>
                      <strong>Nghĩa vụ hoãn trả qua Xuất Phát: −{vnd(state.pendingObligations ?? 0)}</strong>
                      <span>Khoản phí lưu ký / phụ phí hoãn trả sẽ tự động khấu trừ khi chốt quý tại ô Xuất Phát.</span>
                    </div>
                  </div>
                )}

                <article className="st-card">
                  <header>
                    <strong>Nhật Ký Chiến Lược Từng Quý</strong>
                    <span className="st-tag">{state.journal.length} ghi chép</span>
                  </header>
                  {state.journal.length > 0 ? (
                    <div className="st-journal-list">
                      {state.journal.map(entry => (
                        <div key={entry.targetRound} className="st-journal-item">
                          <header>
                            <strong>Quý {entry.targetRound} · {STANCE_LABELS[entry.stance]}</strong>
                            {entry.verdict ? (
                              <span className={`st-tag ${entry.verdict === 'aligned' ? 'st-tag--cheap' : entry.verdict === 'missed' ? 'st-tag--expensive' : 'st-tag--fair'}`}>
                                {entry.verdict === 'aligned' ? 'Đúng nhịp' : entry.verdict === 'missed' ? 'Lệch nhịp' : 'Trung tính'}
                                {typeof entry.nextRoundVnxDeltaPct === 'number' ? ` (${entry.nextRoundVnxDeltaPct >= 0 ? '+' : ''}${entry.nextRoundVnxDeltaPct}%)` : ''}
                              </span>
                            ) : (
                              <span className="st-tag">Đang theo dõi</span>
                            )}
                          </header>
                          <p>{entry.note}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p>Cuối Quý 1 khi đi qua ô Xuất Phát, bạn sẽ chọn chiến lược &amp; ghi lại luận điểm đầu tư tại đây.</p>
                  )}
                </article>

                {state.clues.length > 0 && (
                  <article className="st-card">
                    <strong>Ghi chú phân tích đã lưu</strong>
                    <ul className="st-feed-list">
                      {state.clues.map(c => <li key={c}>{c}</li>)}
                    </ul>
                  </article>
                )}

                {state.reports.length > 0 && (
                  <article className="st-card">
                    <header>
                      <strong>Tổng hợp các Quý đã chốt</strong>
                      <span className="st-tag">{state.reports.length} quý</span>
                    </header>
                    <div className="st-summary-table-wrap">
                      <table className="st-summary-table">
                        <thead>
                          <tr>
                            <th>Quý</th>
                            <th>VNX / F&amp;G</th>
                            <th>Cổ tức+Lãi</th>
                            <th>TS Ròng</th>
                          </tr>
                        </thead>
                        <tbody>
                          {state.reports.map(r => (
                            <tr key={r.round}>
                              <td>
                                Q{r.round}
                                {(r.obligationsPaid ?? 0) > 0 && (
                                  <small className="st-red">−{fmtCompactM(r.obligationsPaid)} hoãn</small>
                                )}
                              </td>
                              <td>{r.vnxIndex} / {r.fearGreed}</td>
                              <td className="st-green">+{fmtCompactM(r.dividendIncome + r.savingsInterest + r.bondFundIncome)}</td>
                              <td>{fmtCompactM(r.netWorthAfter)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </article>
                )}

                <article className="st-card">
                  <header>
                    <strong>Sổ Ghi Chép Kế Toán</strong>
                    <span className="st-tag">{(state.ledger ?? []).length} bút toán</span>
                  </header>
                  {(state.ledger ?? []).length > 0 ? (
                    <div className="st-ledger-list">
                      {(state.ledger ?? []).slice(0, 18).map(entry => (
                        <details key={entry.seq} className="st-ledger-item">
                          <summary className="st-ledger-summary">
                            <span className="st-ledger-summary__main">
                              <small>#{entry.seq} · Quý {entry.round} · {entry.tileName}</small>
                              <strong>{entry.title} — {entry.decision}</strong>
                            </span>
                            <span className={`st-ledger-delta ${entry.cashDelta > 0 ? 'st-green' : entry.cashDelta < 0 ? 'st-red' : ''}`}>
                              {fmtSignedM(entry.cashDelta)}
                            </span>
                          </summary>
                          <div className="st-ledger-body">
                            <div className="st-ledger-grid">
                              <div className="st-ledger-kv">
                                <span>Tiền trước</span>
                                <strong>{vnd(entry.cashBefore)}</strong>
                              </div>
                              <div className="st-ledger-kv">
                                <span>Tiền sau</span>
                                <strong>{vnd(entry.cashAfter)}</strong>
                              </div>
                              <div className="st-ledger-kv">
                                <span>TS Ròng sau lệnh</span>
                                <strong>{vnd(entry.netWorthAfter)}</strong>
                              </div>
                              <div className="st-ledger-kv">
                                <span>Tổng nợ / Hoãn START</span>
                                <strong>{fmtCompactM(entry.debtAfter)} / {fmtCompactM(entry.obligationAfter)}</strong>
                              </div>
                            </div>
                            <p className="st-ledger-note">{entry.note}</p>
                          </div>
                        </details>
                      ))}
                    </div>
                  ) : (
                    <ul className="st-feed-list">
                      {state.feed.slice(0, 6).map((item, idx) => <li key={`${idx}-${item}`}>{item}</li>)}
                    </ul>
                  )}
                </article>
              </div>
            )}
          </section>
        </div>
      )}

      {/* BÁO CÁO QUÝ GIAO DỊCH + NHẬT KÝ CHỐT QUÝ BẮT BUỘC */}
      {state.phase === 'round_report' && state.lastRoundReport && !animation && (
        <div className="st-modal-backdrop">
          <section className={`st-modal-card ${state.lastRoundReport.round === 6 ? 'st-modal-card--crash' : ''}`} role="dialog" aria-modal="true" aria-label="Báo cáo quý giao dịch">
            <p className="st-eyebrow">
              <MonoIcon name="report" size={13} />
              <span>QUA Ô XUẤT PHÁT · {state.lastRoundReport.phaseLabel}</span>
            </p>
            <h2>Chốt Sổ Quý {state.lastRoundReport.round}/{state.totalRounds}</h2>

            {state.lastRoundReport.journalReview && (
              <div className="st-journal-review">
                <strong>
                  Đối chiếu Nhật ký Q{state.lastRoundReport.journalReview.targetRound} ({STANCE_LABELS[state.lastRoundReport.journalReview.stance]}):{' '}
                  {state.lastRoundReport.journalReview.verdict === 'aligned'
                    ? 'Đúng nhịp thị trường'
                    : state.lastRoundReport.journalReview.verdict === 'missed'
                      ? 'Lệch nhịp thị trường'
                      : 'Trung tính'}
                  {typeof state.lastRoundReport.journalReview.nextRoundVnxDeltaPct === 'number'
                    ? ` (VNX ${state.lastRoundReport.journalReview.nextRoundVnxDeltaPct >= 0 ? '+' : ''}${state.lastRoundReport.journalReview.nextRoundVnxDeltaPct}%)`
                    : ''}
                </strong>
                <small>{state.lastRoundReport.journalReview.note}</small>
              </div>
            )}

            <dl className="st-report-dl">
              <div><dt>Chỉ số VNX / Tâm lý F&amp;G</dt><dd>{state.lastRoundReport.vnxIndex} · F&amp;G {state.lastRoundReport.fearGreed}</dd></div>
              <div>
                <dt>Cổ tức ròng (đã trừ 5% thuế TNCN)</dt>
                <dd className="st-green">+{vnd(state.lastRoundReport.dividendIncome)} {state.lastRoundReport.dividendTaxPaid > 0 ? `(thuế −${fmtCompactM(state.lastRoundReport.dividendTaxPaid)})` : ''}</dd>
              </div>
              <div>
                <dt>Lãi Tiết kiệm &amp; Quỹ Trái Phiếu</dt>
                <dd className="st-green">+{vnd(state.lastRoundReport.savingsInterest + state.lastRoundReport.bondFundIncome)}</dd>
              </div>
              {(state.lastRoundReport.marginInterestPaid + state.lastRoundReport.debtInterestPaid) > 0 && (
                <div>
                  <dt>Lãi Margin (3%) &amp; Nợ cũ (1,5%)</dt>
                  <dd className="st-red">−{vnd(state.lastRoundReport.marginInterestPaid + state.lastRoundReport.debtInterestPaid)}</dd>
                </div>
              )}
              {(state.lastRoundReport.obligationsPaid ?? 0) > 0 && (
                <div>
                  <dt>Nghĩa vụ hoãn trả đã trừ</dt>
                  <dd className="st-red">−{vnd(state.lastRoundReport.obligationsPaid)}</dd>
                </div>
              )}
              <div><dt>Số nhóm tài sản đang giữ</dt><dd>{state.lastRoundReport.holdingsCount}/3 nhóm</dd></div>
              <div><dt>Tài sản ròng sau quý</dt><dd>{vnd(state.lastRoundReport.netWorthAfter)}</dd></div>
            </dl>

            {state.lastRoundReport.marginCallMessages.length > 0 && (
              <article className="st-card">
                <strong className="st-red">Cảnh báo Call Margin</strong>
                <ul className="st-feed-list">
                  {state.lastRoundReport.marginCallMessages.map(msg => <li key={msg}>{msg}</li>)}
                </ul>
              </article>
            )}

            {state.lastRoundReport.triggeredOrders.length > 0 && (
              <article className="st-card">
                <strong>Lệnh Điều Kiện đã khớp tự động</strong>
                <ul className="st-feed-list">
                  {state.lastRoundReport.triggeredOrders.map(msg => <li key={msg}>{msg}</li>)}
                </ul>
              </article>
            )}

            <p className="st-advisor-note">{state.lastRoundReport.advisorNote}</p>

            {state.round < state.totalRounds && state.outcome !== 'bankrupt' && (
              <div className="st-journal-box">
                <strong className="st-journal-box__title">
                  Nhật Ký Chốt Quý: Chọn chiến lược cho Quý {state.round + 1}/6
                </strong>
                <div className="st-stance-row">
                  {(['offensive', 'balanced', 'defensive'] as MarketStance[]).map(st => (
                    <button
                      key={st}
                      type="button"
                      className={`st-pill-btn ${nextStance === st ? 'is-active' : ''}`}
                      onClick={() => setNextStance(st)}
                    >
                      {STANCE_LABELS[st]}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  className="st-journal-input"
                  maxLength={120}
                  value={journalNote}
                  onChange={e => setJournalNote(e.target.value)}
                  placeholder="Ghi chú ngắn (VD: Giữ VN30ETF + Vàng, bật Cắt lỗ...)"
                />
              </div>
            )}

            <button
              type="button"
              className="st-btn-gold"
              disabled={state.round < state.totalRounds && state.outcome !== 'bankrupt' && nextStance === null}
              onClick={() => {
                dispatchWithFx({
                  type: 'continue_round',
                  nextStance: nextStance ?? undefined,
                  journalNote: journalNote.trim() || undefined,
                })
                setNextStance(null)
                setJournalNote('')
              }}
            >
              {state.round >= state.totalRounds || state.outcome === 'bankrupt'
                ? 'Xem Tổng Kết Chương 3 →'
                : nextStance === null
                  ? `Chọn chiến lược Quý ${state.round + 1} để tiếp tục`
                  : `Ghi Nhật Ký & Sang Quý ${state.round + 1}/6 →`}
            </button>
          </section>
        </div>
      )}

      {/* TỔNG KẾT CHƯƠNG 3 */}
      {state.phase === 'finished' && (
        <div className="st-modal-backdrop">
          <section className="st-modal-card" role="dialog" aria-modal="true" aria-label="Tổng kết Chương 3">
            <div className="st-sheet-header">
              <p className="st-eyebrow">KẾT QUẢ CHƯƠNG 3 · 6 QUÝ ĐẦU TƯ</p>
              <span className="st-stars-row" aria-label={`${state.stars} sao`}>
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
            <div className="st-goals-checklist">
              <div className={netWorth >= STOCKS_WIN_GOALS.minNetWorth ? 'is-ok' : 'is-miss'}>
                <span>1. Tài sản ròng ≥ 165M VND</span>
                <strong>{vnd(netWorth)}</strong>
              </div>
              <div className={distinctAssets >= STOCKS_WIN_GOALS.minDistinctAssets ? 'is-ok' : 'is-miss'}>
                <span>2. Sở hữu ≥ 3 nhóm tài sản khác nhau</span>
                <strong>{distinctAssets} nhóm</strong>
              </div>
              <div className={state.outcome !== 'bankrupt' ? 'is-ok' : 'is-miss'}>
                <span>3. Không bị Call Margin cháy tài khoản</span>
                <MonoIcon name="check" size={14} />
              </div>
            </div>
            <p className="st-advisor-note">
              Tổng kết Chương 3: <strong>{vnd(liquidationTotal)}</strong> thanh khoản quy đổi · <strong>{vnd(totalDebt)}</strong> tổng nợ &amp; Margin · Tài sản ròng {vnd(netWorth)}.
            </p>
            <button type="button" className="st-btn-gold" onClick={handleReplayClick}>Chơi lại Chương 3</button>
            <button type="button" className="st-btn-secondary" onClick={onBack}>Về bản đồ chương</button>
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
        shakeScreen={state.outcome === 'bankrupt' || marginWarning}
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
