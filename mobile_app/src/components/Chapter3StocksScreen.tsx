import { useEffect, useRef, useState } from 'react'
import type { ChapterDefinition } from '../../../src/data/chapters.ts'
import {
  computePortfolioValue,
  computeStocksNetWorth,
  countActiveOrders,
  getAssetValuationLabel,
  reduceStocksRun,
  STOCK_ASSETS,
  STOCK_ROUND_SCRIPTS,
  STOCK_TILES,
  STOCKS_WIN_GOALS,
  type StocksAction,
  type StocksRunState,
  type StockTileKind,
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
  const [drawerTab, setDrawerTab] = useState<'board' | 'portfolio' | 'news' | null>(null)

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
  const portfolioVal = computePortfolioValue(state)
  const distinctAssets = state.holdings.filter(h => h.shares > 0).length
  const activeOrders = countActiveOrders(state)
  const script = STOCK_ROUND_SCRIPTS[state.round - 1] ?? STOCK_ROUND_SCRIPTS[0]
  const displayTileIndex = animation ? animatedTile : state.position
  const inspectedTile = inspectedTileId !== null ? STOCK_TILES[inspectedTileId] ?? null : null
  const canSubscribeIpo = state.ipoAvailable && !state.ipoSubscribed && state.phase === 'rolling'

  const overlay = (
    <>
      <TopHud
        cash={state.cash}
        debt={state.debt}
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
        className={`st-status-ribbon ${state.round >= 5 && activeOrders === 0 ? 'is-warning' : ''}`}
        onClick={() => {
          sound.playClick()
          setDrawerTab('board')
        }}
        title="Chạm để mở Bảng Điện & Danh Mục"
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
          <span className="st-chip">
            <MonoIcon name="lock" size={13} />
            <span>{activeOrders}/3 lệnh</span>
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

      {/* MODAL TÌNH HUỐNG KHI DỪNG Ô TRONG KỲ */}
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
            {inspectedTile.ticker && (
              <div className="st-stats-grid">
                <span>Giá hiện tại: <strong>{(state.prices[inspectedTile.ticker] / 1000).toFixed(1)}k</strong></span>
                <span>Định giá: <strong>{getAssetValuationLabel(state, inspectedTile.ticker)}</strong></span>
              </div>
            )}
            <button type="button" className="st-btn-secondary" onClick={() => setInspectedTileId(null)}>
              Trở về bàn cờ
            </button>
          </section>
        </div>
      )}

      {/* SHEET TÚI ĐỒ SÀN GIAO DỊCH (ICON ĐƠN SẮC MONOICON Ở TẤT CẢ TAB HUB) */}
      {drawerTab && (
        <div className="st-sheet-backdrop">
          <section className="st-sheet-card" role="dialog" aria-modal="true" aria-label={`Quản lý ${chapter.title}`}>
            <div className="st-sheet-header">
              <div>
                <p className="st-eyebrow">
                  <MonoIcon name="growth" size={12} />
                  <span>{script.label} · TS RÒNG {shortM(netWorth)}</span>
                </p>
                <h2>Bảng Điện &amp; Danh Mục</h2>
              </div>
              <div className="st-sheet-header__actions">
                <button type="button" className="st-close-btn" aria-label="Đóng bảng điện" onClick={() => setDrawerTab(null)}>✕</button>
              </div>
            </div>

            <nav className="st-tabs" aria-label="Tab Hub Sàn Chứng Khoán">
              <button type="button" className={drawerTab === 'board' ? 'is-active' : ''} onClick={() => setDrawerTab('board')}>
                <MonoIcon name="growth" size={15} />
                <span>Bảng Điện</span>
              </button>
              <button type="button" className={drawerTab === 'portfolio' ? 'is-active' : ''} onClick={() => setDrawerTab('portfolio')}>
                <MonoIcon name="operations" size={15} />
                <span>Danh Mục ({distinctAssets})</span>
              </button>
              <button type="button" className={drawerTab === 'news' ? 'is-active' : ''} onClick={() => setDrawerTab('news')}>
                <MonoIcon name="report" size={15} />
                <span>Quỹ &amp; Nhật ký</span>
              </button>
            </nav>

            {drawerTab === 'board' && (
              <div className="st-list-stack">
                {canSubscribeIpo && (
                  <article className="st-card st-card--ipo">
                    <header>
                      <strong>IPO SolarX (Kỳ 2 · Giá 20k)</strong>
                      <span className="st-tag st-tag--cheap">Ưu đãi 0% phí</span>
                    </header>
                    <p>Năng lượng xanh nền tảng tốt. Đăng ký nhanh trước khi hết Kỳ 2.</p>
                    <div className="st-card-actions">
                      <button
                        type="button"
                        className="st-btn-emerald"
                        disabled={state.cash < 20_000_000}
                        onClick={() => dispatchWithFx({ type: 'subscribe_ipo', amountVnd: 20_000_000 })}
                      >
                        Đăng ký 20M
                      </button>
                      <button
                        type="button"
                        className="st-btn-gold"
                        disabled={state.cash < 35_000_000}
                        onClick={() => dispatchWithFx({ type: 'subscribe_ipo', amountVnd: 35_000_000 })}
                      >
                        Đăng ký 35M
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
                  return (
                    <article key={asset.ticker} className="st-card">
                      <header>
                        <strong>{asset.ticker} · {asset.sectorLabel}</strong>
                        <span className={`st-tag ${valClass}`}>{valLabel}</span>
                      </header>
                      <p>{asset.note}</p>
                      <div className="st-stats-grid">
                        <span>Giá hiện tại<strong>{(livePrice / 1000).toFixed(1)}k</strong></span>
                        <span>Kỳ trước<strong className={pct < 0 ? 'st-red' : 'st-green'}>{pct >= 0 ? '+' : ''}{pct.toFixed(1)}%</strong></span>
                        <span>Cổ tức / năm<strong>{(asset.dividendBps / 100).toFixed(1)}%</strong></span>
                        <span>Đang giữ<strong>{held ? held.shares.toLocaleString('vi-VN') : 0} cp</strong></span>
                      </div>
                      <div className="st-card-actions">
                        <button
                          type="button"
                          className="st-btn-emerald"
                          disabled={state.phase !== 'rolling' || state.cash < 20_050_000}
                          onClick={() => dispatchWithFx({ type: 'buy_asset', ticker: asset.ticker, amountVnd: 20_000_000 })}
                        >
                          Mua 20M
                        </button>
                        <button
                          type="button"
                          className="st-btn-gold"
                          disabled={state.phase !== 'rolling' || state.cash < 40_100_000}
                          onClick={() => dispatchWithFx({ type: 'buy_asset', ticker: asset.ticker, amountVnd: 40_000_000 })}
                        >
                          Mua 40M
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}

            {drawerTab === 'portfolio' && (
              <div className="st-list-stack">
                <article className="st-card">
                  <header>
                    <strong>Tổng danh mục đầu tư</strong>
                    <span className="st-tag">{activeOrders}/{STOCKS_WIN_GOALS.maxConditionalOrders} lệnh chờ</span>
                  </header>
                  <div className="st-stats-grid">
                    <span>Giá trị cổ phiếu / vàng<strong>{vnd(portfolioVal)}</strong></span>
                    <span>Đa dạng mã<strong>{distinctAssets}/3 mã tối thiểu</strong></span>
                  </div>
                </article>

                {state.holdings.length === 0 ? (
                  <p className="st-modal-quote">Chưa nắm giữ mã nào. Hãy sang tab Bảng Điện hoặc tung xúc xắc ghé ô cổ phiếu để mua 0% phí!</p>
                ) : state.holdings.map(h => {
                  const livePrice = state.prices[h.ticker]
                  const value = h.shares * livePrice
                  const pnlPct = h.avgCost > 0 ? ((livePrice - h.avgCost) / h.avgCost) * 100 : 0
                  const limitReached = activeOrders >= STOCKS_WIN_GOALS.maxConditionalOrders
                  return (
                    <article key={h.ticker} className="st-card">
                      <header>
                        <strong>{h.ticker} ({h.shares.toLocaleString('vi-VN')} cp)</strong>
                        <span className={`st-tag ${pnlPct >= 0 ? 'st-tag--cheap' : 'st-tag--expensive'}`}>
                          {pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(1)}%
                        </span>
                      </header>
                      <div className="st-stats-grid">
                        <span>Giá vốn TB<strong>{(h.avgCost / 1000).toFixed(1)}k</strong></span>
                        <span>Giá hiện tại<strong>{(livePrice / 1000).toFixed(1)}k</strong></span>
                        <span>Giá trị hiện tại<strong>{vnd(value)}</strong></span>
                        <span>Lệnh bảo vệ<strong>{h.stopLossActive ? 'Cắt lỗ ON' : h.takeProfitActive ? 'Chốt lời ON' : 'Chưa bật'}</strong></span>
                      </div>
                      <div className="st-card-actions">
                        <button
                          type="button"
                          className={`st-btn-secondary ${h.stopLossActive ? 'is-armed' : ''}`}
                          disabled={state.phase !== 'rolling' || (!h.stopLossActive && limitReached)}
                          onClick={() => dispatchWithFx({ type: 'toggle_order', ticker: h.ticker, orderType: 'stop_loss' })}
                        >
                          {h.stopLossActive ? 'Tắt Cắt lỗ' : 'Cắt lỗ −12%'}
                        </button>
                        <button
                          type="button"
                          className={`st-btn-secondary ${h.takeProfitActive ? 'is-armed' : ''}`}
                          disabled={state.phase !== 'rolling' || (!h.takeProfitActive && limitReached)}
                          onClick={() => dispatchWithFx({ type: 'toggle_order', ticker: h.ticker, orderType: 'take_profit' })}
                        >
                          {h.takeProfitActive ? 'Tắt Chốt lời' : 'Chốt lời +25%'}
                        </button>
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
                          Bán hết
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}

            {drawerTab === 'news' && (
              <div className="st-list-stack">
                <article className="st-card">
                  <header>
                    <strong>{script.label}</strong>
                    <span className="st-tag">VNX {state.vnxIndex} · F&amp;G {state.fearGreed}</span>
                  </header>
                  <p>{script.headline}</p>
                </article>

                <article className="st-card">
                  <header>
                    <strong>Quỹ An Toàn (1%/kỳ) &amp; Nợ</strong>
                    <span>{vnd(state.savings)} / Nợ {shortM(state.debt)}</span>
                  </header>
                  <div className="st-card-actions">
                    <button
                      type="button"
                      className="st-btn-emerald"
                      disabled={state.phase !== 'rolling' || state.cash < 20_000_000}
                      onClick={() => dispatchWithFx({ type: 'deposit_savings', amount: 20_000_000 })}
                    >
                      Gửi +20M
                    </button>
                    <button
                      type="button"
                      className="st-btn-secondary"
                      disabled={state.phase !== 'rolling' || state.savings <= 0}
                      onClick={() => dispatchWithFx({ type: 'withdraw_savings', amount: state.savings })}
                    >
                      Rút hết
                    </button>
                    {state.debt > 0 && (
                      <button
                        type="button"
                        className="st-btn-gold"
                        disabled={state.phase !== 'rolling' || state.cash < Math.min(state.debt, 20_000_000)}
                        onClick={() => dispatchWithFx({ type: 'repay_debt', amount: Math.min(state.debt, 20_000_000) })}
                      >
                        Trả nợ 20M
                      </button>
                    )}
                  </div>
                </article>

                {(state.pendingObligations ?? 0) > 0 && (
                  <div className="st-obligation-banner" role="status">
                    <MonoIcon name="report" size={16} />
                    <div>
                      <strong>Nghĩa vụ hoãn trả qua Xuất Phát: −{vnd(state.pendingObligations ?? 0)}</strong>
                      <span>Khoản phí kiểm toán / phụ phí hoãn trả sẽ tự động khấu trừ khi chốt kỳ tại ô Xuất Phát.</span>
                    </div>
                  </div>
                )}

                {state.clues.length > 0 && (
                  <article className="st-card">
                    <strong>Cảnh báo đã thu thập</strong>
                    <ul className="st-feed-list">
                      {state.clues.map(c => <li key={c}>{c}</li>)}
                    </ul>
                  </article>
                )}

                {state.reports.length > 0 && (
                  <article className="st-card">
                    <header>
                      <strong>Tổng hợp các Kỳ đã chốt</strong>
                      <span className="st-tag">{state.reports.length} kỳ</span>
                    </header>
                    <div className="st-summary-table-wrap">
                      <table className="st-summary-table">
                        <thead>
                          <tr>
                            <th>Kỳ</th>
                            <th>VNX / F&amp;G</th>
                            <th>Cổ tức+Lãi</th>
                            <th>TS Ròng</th>
                          </tr>
                        </thead>
                        <tbody>
                          {state.reports.map(r => (
                            <tr key={r.round}>
                              <td>
                                K{r.round}
                                {(r.obligationsPaid ?? 0) > 0 && (
                                  <small className="st-red">−{fmtCompactM(r.obligationsPaid)} hoãn</small>
                                )}
                              </td>
                              <td>{r.vnxIndex} / {r.fearGreed}</td>
                              <td className="st-green">+{fmtCompactM(r.dividendIncome + r.savingsInterest)}</td>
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
                              <small>#{entry.seq} · Kỳ {entry.round} · {entry.tileName}</small>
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
                                <span>Nợ / Hoãn START</span>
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

      {/* BÁO CÁO KỲ GIAO DỊCH KHI QUA Ô XUẤT PHÁT */}
      {state.phase === 'round_report' && state.lastRoundReport && !animation && (
        <div className="st-modal-backdrop">
          <section className={`st-modal-card ${state.lastRoundReport.round === 6 ? 'st-modal-card--crash' : ''}`} role="dialog" aria-modal="true" aria-label="Báo cáo kỳ giao dịch">
            <p className="st-eyebrow">
              <MonoIcon name="report" size={13} />
              <span>QUA Ô XUẤT PHÁT · {state.lastRoundReport.phaseLabel}</span>
            </p>
            <h2>Chốt Sổ Kỳ {state.lastRoundReport.round}/{state.totalRounds}</h2>
            <dl className="st-report-dl">
              <div><dt>Chỉ số VNX / Tâm lý F&amp;G</dt><dd>{state.lastRoundReport.vnxIndex} · F&amp;G {state.lastRoundReport.fearGreed}</dd></div>
              <div><dt>Cổ tức tiền mặt &amp; Lãi quỹ</dt><dd className="st-green">+{vnd(state.lastRoundReport.dividendIncome + state.lastRoundReport.savingsInterest)}</dd></div>
              {(state.lastRoundReport.obligationsPaid ?? 0) > 0 && (
                <div>
                  <dt>Nghĩa vụ hoãn trả đã trừ</dt>
                  <dd className="st-red">−{vnd(state.lastRoundReport.obligationsPaid)}</dd>
                </div>
              )}
              <div><dt>Số mã đang nắm giữ</dt><dd>{state.lastRoundReport.holdingsCount} mã (mục tiêu ≥ 3)</dd></div>
              <div><dt>Tài sản ròng sau kỳ</dt><dd>{vnd(state.lastRoundReport.netWorthAfter)}</dd></div>
            </dl>
            {state.lastRoundReport.triggeredOrders.length > 0 && (
              <article className="st-card">
                <strong>Lệnh Chờ đã tự động khớp</strong>
                <ul className="st-feed-list">
                  {state.lastRoundReport.triggeredOrders.map(msg => <li key={msg}>{msg}</li>)}
                </ul>
              </article>
            )}
            <p className="st-advisor-note">{state.lastRoundReport.advisorNote}</p>
            <button type="button" className="st-btn-gold" onClick={() => dispatchWithFx({ type: 'continue_round' })}>
              {state.round >= state.totalRounds ? 'Xem Tổng Kết Chương 3 →' : `Sang Kỳ ${state.round + 1}/6 →`}
            </button>
          </section>
        </div>
      )}

      {/* TỔNG KẾT CHƯƠNG 3 */}
      {state.phase === 'finished' && (
        <div className="st-modal-backdrop">
          <section className="st-modal-card" role="dialog" aria-modal="true" aria-label="Tổng kết Chương 3">
            <div className="st-sheet-header">
              <p className="st-eyebrow">KẾT QUẢ CHƯƠNG 3 · SÀN CHỨNG KHOÁN</p>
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
                <span>1. Tài sản ròng ≥ 220M VND</span>
                <strong>{vnd(netWorth)}</strong>
              </div>
              <div className={distinctAssets >= STOCKS_WIN_GOALS.minDistinctAssets ? 'is-ok' : 'is-miss'}>
                <span>2. Sở hữu ≥ 3 mã khác nhau</span>
                <strong>{distinctAssets} mã</strong>
              </div>
              <div className={state.outcome !== 'bankrupt' ? 'is-ok' : 'is-miss'}>
                <span>3. Vượt qua Kỳ 6 Black Monday</span>
                <MonoIcon name="check" size={14} />
              </div>
            </div>
            <p className="st-advisor-note">
              Tổng kết Chương 3: <strong>{vnd(state.cash + state.savings + portfolioVal)}</strong> tiền mặt &amp; giá trị quy đổi · <strong>{vnd(state.debt)}</strong> nợ · Tài sản ròng {vnd(netWorth)}.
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
        shakeScreen={state.round === 6 && state.phase !== 'finished'}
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
