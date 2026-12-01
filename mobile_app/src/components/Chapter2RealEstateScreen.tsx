import { useState } from 'react'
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
  WIN_GOALS,
  ZONE_LABELS,
  type LegalGrade,
  type RealEstateAction,
  type RealEstateRunState,
} from '../../../src/game/chapter2-realestate/index.ts'
import { MonoIcon } from './MonoIcon'
import './chapter2-realestate.css'

const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`
const shortM = (value: number) => `${Math.round(value / 1_000_000).toLocaleString('vi-VN')}M`

const LEGAL_LABELS: Record<LegalGrade, string> = {
  pink_book: 'Sổ hồng',
  red_book: 'Sổ đỏ',
  shared_book: 'Sổ chung',
  handwritten: 'Giấy tay',
  planning_hold: 'Quy hoạch treo',
}

function tileGridPos(id: number): { gridRow: number; gridColumn: number } {
  if (id <= 6) return { gridRow: 1, gridColumn: id + 1 }
  if (id <= 11) return { gridRow: id - 5, gridColumn: 7 }
  if (id <= 18) return { gridRow: 7, gridColumn: 7 - (id - 12) }
  return { gridRow: 7 - (id - 18), gridColumn: 1 }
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
        <polyline fill="none" stroke="#f5d27a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" points={line} />
        {pts.map(p => (
          <g key={p.idx}>
            <circle cx={p.x} cy={p.y} r="3.2" fill="#fff0b8" stroke="#16281e" strokeWidth="1.2" />
            <text x={p.x} y="64" textAnchor="middle" fill="#a8b8a4" fontSize="8.5">V{p.idx + 1}</text>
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
  onDispatch: (action: RealEstateAction) => void
  onBack: () => void
  onReplay: () => void
  onOpenInventory?: () => void
  onOpenRules?: () => void
  onOpenPro?: () => void
}) {
  const [tab, setTab] = useState<'actions' | 'assets' | 'loans' | 'news'>('actions')
  const [loanPct, setLoanPct] = useState<number>(60)

  const netWorth = computeNetWorth(state)
  const totalDebt = computeTotalDebt(state)
  const debtRatio = computeDebtRatio(state)
  const creditGrade = computeCreditGrade(state.creditScore)
  const landed = REAL_ESTATE_TILES[state.position]
  const landedOwned = state.properties.some(p => p.tileId === landed.id)
  const landedPrice = state.tilePrices[landed.id] ?? landed.basePrice ?? 0
  const maxLtv = landed.legal ? maxAllowedLtv(state, landed.legal) : 0
  const effectiveLoanPct = Math.min(loanPct, maxLtv)
  const downNeeded = landedPrice > 0
    ? landedPrice - Math.round((landedPrice * effectiveLoanPct) / 100) + Math.round(landedPrice * 0.018) + (effectiveLoanPct > 0 ? Math.round((landedPrice * effectiveLoanPct / 100) * 0.005) : 0)
    : 0
  const coach = aiCompanionExtended ? getRealEstateCoachBrief(state) : null

  return (
    <main className="re-screen" aria-labelledby="re-title">
      <header className="re-header">
        <button className="campaign-icon-button" type="button" aria-label="Về bản đồ chương" onClick={onBack}><MonoIcon name="back" /></button>
        <div className="re-header__titles">
          <p className="campaign-eyebrow">CHƯƠNG {chapter.number} · VÒNG {state.round}/{state.totalRounds}</p>
          <h1 id="re-title">{chapter.title}</h1>
        </div>
        <div className="re-header__actions">
          {onOpenInventory && (
            <button type="button" className="chapter-run__tool-button" onClick={onOpenInventory}>Túi đồ</button>
          )}
          {onOpenRules && (
            <button type="button" className="campaign-icon-button chapter-run__help-button" aria-label="Sổ tay luật chơi" onClick={onOpenRules}>?</button>
          )}
        </div>
      </header>

      {/* BÀN CỜ 24 Ô (VIỀN 7x7) + TRUNG TÂM VĨ MÔ */}
      <section className="re-board-grid" aria-label="Bàn cờ bất động sản 24 ô">
        {REAL_ESTATE_TILES.map(tile => {
          const pos = tileGridPos(tile.id)
          const ownedProp = state.properties.find(p => p.tileId === tile.id)
          const isHere = state.position === tile.id
          const isDanger = ownedProp ? computePropertyLtv(state, ownedProp) >= 0.85 : false
          const livePrice = state.tilePrices[tile.id] ?? tile.basePrice
          return (
            <div
              key={tile.id}
              className={`re-tile re-tile--${tile.zone} ${isHere ? 'is-here' : ''} ${ownedProp ? 'is-owned' : ''} ${isDanger ? 'is-margin-danger' : ''}`}
              style={{ gridRow: pos.gridRow, gridColumn: pos.gridColumn }}
              title={tile.name}
            >
              <span className="re-tile__name">{tile.shortName}</span>
              {livePrice ? <span className="re-tile__price">{shortM(livePrice)}</span> : <span className="re-tile__price">★</span>}
              {isHere && <span className="re-tile__pawn" aria-label="Vị trí hiện tại">●</span>}
              {ownedProp && <span className="re-tile__owner" aria-label="Đang sở hữu">✓</span>}
            </div>
          )
        })}

        <div className="re-board-center">
          <span className="re-phase-pill">{state.macro.phaseLabel}</span>
          <div className="re-macro-kpis">
            <div><span>HPI</span><strong>{state.macro.hpi}</strong></div>
            <div><span>Lãi cơ sở</span><strong>{(state.macro.baseRateBps / 100).toFixed(1)}%</strong></div>
            <div><span>FOMO</span><strong>{state.macro.fomo}</strong></div>
            <div><span>Thanh khoản</span><strong>{state.macro.marketLiquidityPct}%</strong></div>
          </div>
          <div className="re-player-kpis">
            <div><span>Tiền mặt</span><strong>{shortM(state.cash)}</strong></div>
            <div><span>TS ròng</span><strong>{shortM(netWorth)}</strong></div>
            <div><span>Nợ ({Math.round(debtRatio * 100)}%)</span><strong>{shortM(totalDebt)}</strong></div>
            <div><span>TD</span><strong>{state.creditScore} ({creditGrade})</strong></div>
          </div>
        </div>
      </section>

      {state.marginCall && (
        <aside className="re-alert-banner" role="alert">
          <strong>Cảnh báo GỌI NỢ (Margin Call)!</strong> Tài sản vượt LTV 85%. Hãy trả bớt gốc ở Sổ Nợ hoặc bán tài sản trước hết vòng {state.marginCall.deadlineRound}.
        </aside>
      )}

      {/* 4 TAB MỘT NGÓN TAY CÁI */}
      <nav className="re-tabs" aria-label="Bảng điều khiển Chương 2">
        <button type="button" className={tab === 'actions' ? 'is-active' : ''} onClick={() => setTab('actions')}>Hành động ({state.actionsLeft})</button>
        <button type="button" className={tab === 'assets' ? 'is-active' : ''} onClick={() => setTab('assets')}>Tài sản ({state.properties.length})</button>
        <button type="button" className={tab === 'loans' ? 'is-active' : ''} onClick={() => setTab('loans')}>Sổ Nợ ({state.loans.length})</button>
        <button type="button" className={tab === 'news' ? 'is-active' : ''} onClick={() => setTab('news')}>Bản tin</button>
      </nav>

      <section className="re-tab-panel">
        {tab === 'actions' && (
          <div className="re-actions-stack">
            {!state.rolledThisRound ? (
              <button
                type="button"
                className="re-btn-primary"
                disabled={state.phase !== 'playing'}
                onClick={() => onDispatch({ type: 'roll_dice' })}
              >
                Tung Xúc Xắc 2d6 (Vòng {state.round}/8)
              </button>
            ) : (
              <div className="re-dice-pill">
                Vừa tung: <strong>{state.lastDice?.[0]} + {state.lastDice?.[1]}</strong> · Đang ở <strong>{landed.name}</strong>
              </div>
            )}

            <article className="re-card">
              <header>
                <span className="re-tag">{ZONE_LABELS[landed.zone]}</span>
                <strong>{landed.name}</strong>
              </header>
              <p>{landed.note}</p>

              {landed.kind === 'property' && !landedOwned && (
                <div className="re-buy-box">
                  <div className="re-buy-stats">
                    <span>Giá thị trường: <strong>{vnd(landedPrice)}</strong></span>
                    <span>Pháp lý: <strong>{landed.legal ? LEGAL_LABELS[landed.legal] : '—'}</strong></span>
                    <span>Thuê/vòng: <strong>{((landed.rentYieldBps ?? 0) / 100).toFixed(1)}%</strong></span>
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
                    disabled={state.actionsLeft <= 0 || state.cash < downNeeded || state.phase !== 'playing'}
                    onClick={() => onDispatch({ type: 'buy_property', tileId: landed.id, loanPercent: effectiveLoanPct })}
                  >
                    Mua ngay · Trả trước {vnd(downNeeded)}
                  </button>
                </div>
              )}

              {landed.kind === 'exchange' && (
                <div className="re-exchange-list">
                  <strong>Sàn BĐS: Chọn lô đang rao bán trong thành phố</strong>
                  {REAL_ESTATE_TILES.filter(t => t.kind === 'property' && !state.properties.some(p => p.tileId === t.id)).slice(0, 4).map(t => {
                    const p = state.tilePrices[t.id] ?? t.basePrice ?? 0
                    const cap = t.legal ? maxAllowedLtv(state, t.legal) : 0
                    const reqCash = p - Math.round((p * Math.min(50, cap)) / 100) + Math.round(p * 0.018)
                    return (
                      <button
                        key={t.id}
                        type="button"
                        className="re-btn-secondary"
                        disabled={state.actionsLeft <= 0 || state.cash < reqCash}
                        onClick={() => onDispatch({ type: 'buy_property', tileId: t.id, loanPercent: Math.min(50, cap) })}
                      >
                        {t.shortName} ({shortM(p)} · cần {shortM(reqCash)})
                      </button>
                    )
                  })}
                </div>
              )}

              {landed.kind === 'bank' && (
                <button type="button" className="re-btn-secondary" onClick={() => setTab('loans')}>
                  Mở quầy Ngân Hàng (Vay / Trả nợ / Tiết kiệm) →
                </button>
              )}
            </article>

            {state.rolledThisRound && state.phase === 'playing' && (
              <button type="button" className="re-btn-primary" onClick={() => onDispatch({ type: 'end_round' })}>
                Kết Thúc Vòng {state.round}/8 (Thu thuê &amp; Trả lãi) →
              </button>
            )}
          </div>
        )}

        {tab === 'assets' && (
          <div className="re-list-stack">
            {state.properties.length === 0 ? (
              <p className="re-empty">Chưa sở hữu BĐS nào. Mục tiêu kết chương cần ≥ {WIN_GOALS.minProperties} BĐS.</p>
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
                    <span className="re-tag">{LEGAL_LABELS[prop.legal]}</span>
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
                        <button type="button" className="re-btn-secondary" disabled>
                          Tối đa C2
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="re-btn-secondary"
                          disabled={!canReno}
                          onClick={() => onDispatch({ type: 'renovate_property', propertyUid: prop.uid })}
                        >
                          Cải tạo C{renoLevel + 1} (−{shortM(renoCost)})
                        </button>
                      )
                    )}
                    {isRentable && (
                      leaseMode === 'short_term' ? (
                        <button
                          type="button"
                          className="re-btn-secondary"
                          disabled={state.phase !== 'playing' || pending || prop.frozenUntilRound >= state.round}
                          onClick={() => onDispatch({ type: 'set_lease_mode', propertyUid: prop.uid, leaseMode: 'long_term' })}
                        >
                          Chuyển HĐ Dài hạn (95% · khóa 2V)
                        </button>
                      ) : leaseLocked ? (
                        <button type="button" className="re-btn-secondary" disabled>
                          HĐ Dài hạn (khóa đến V{leaseLockUntil})
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="re-btn-secondary"
                          disabled={state.phase !== 'playing' || pending || prop.frozenUntilRound >= state.round}
                          onClick={() => onDispatch({ type: 'set_lease_mode', propertyUid: prop.uid, leaseMode: 'short_term' })}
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
                        onClick={() => onDispatch({ type: 'inspect_legal', propertyUid: prop.uid })}
                      >
                        Thẩm định (−8M)
                      </button>
                    )}
                    <button
                      type="button"
                      className="re-btn-secondary"
                      disabled={pending || state.actionsLeft <= 0 || prop.frozenUntilRound >= state.round}
                      onClick={() => onDispatch({ type: 'sell_property', propertyUid: prop.uid, fireSale: false })}
                    >
                      {pending ? 'Đang chờ bán' : `Bán thường (${state.macro.marketLiquidityPct}%)`}
                    </button>
                    <button
                      type="button"
                      className="re-btn-warn"
                      disabled={pending || state.actionsLeft <= 0 || prop.frozenUntilRound >= state.round}
                      onClick={() => onDispatch({ type: 'sell_property', propertyUid: prop.uid, fireSale: true, fireDiscountPct: 20 })}
                    >
                      Bán gấp (-20%)
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {tab === 'loans' && (
          <div className="re-list-stack">
            <article className="re-card">
              <header><strong>Tiết kiệm an toàn</strong><span>{vnd(state.savings)}</span></header>
              <p>Sinh lãi ~{((state.macro.baseRateBps * 0.6) / 400).toFixed(2)}%/vòng, rút tức thì.</p>
              <div className="re-card-actions">
                <button type="button" className="re-btn-secondary" disabled={state.cash < 20_000_000} onClick={() => onDispatch({ type: 'deposit_savings', amount: 20_000_000 })}>Gửi +20M</button>
                <button type="button" className="re-btn-secondary" disabled={state.savings <= 0} onClick={() => onDispatch({ type: 'withdraw_savings', amount: state.savings })}>Rút hết</button>
              </div>
            </article>

            {!state.promoClaimed && state.round <= 2 && (
              <button type="button" className="re-btn-gold" onClick={() => onDispatch({ type: 'take_promo_loan' })}>
                Nhận gói ưu đãi 150.000.000 VND (5% cố định 3V)
              </button>
            )}

            <div className="re-card-actions">
              <button
                type="button"
                className="re-btn-secondary"
                disabled={state.actionsLeft <= 0 || state.creditScore < 450 || state.macro.systemCredit === 'frozen'}
                onClick={() => onDispatch({ type: 'take_unsecured_loan', amount: 30_000_000 })}
              >
                Vay tín chấp +30M
              </button>
              {state.round >= 6 && (
                <button type="button" className="re-btn-warn" onClick={() => onDispatch({ type: 'take_black_loan', amount: 50_000_000 })}>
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
                    onClick={() => onDispatch({ type: 'repay_loan', loanId: loan.id, amount: Math.min(loan.balance, 20_000_000) })}
                  >
                    Trả 20M
                  </button>
                  <button
                    type="button"
                    className="re-btn-gold"
                    disabled={state.cash < loan.balance}
                    onClick={() => onDispatch({ type: 'repay_loan', loanId: loan.id, amount: loan.balance })}
                  >
                    Tất toán ({shortM(loan.balance)})
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        {tab === 'news' && (
          <div className="re-list-stack">
            <article className="re-card">
              <header><strong>Bản tin Vòng {state.round}/8</strong><span className="re-tag">{state.macro.phaseLabel}</span></header>
              <p>{state.macro.headline}</p>
            </article>

            <HpiSparkline values={state.hpiHistory} />

            {coach ? (
              <aside className={`chapter-run__coach chapter-run__coach--${coach.severity}`}>
                <span className="campaign-eyebrow">CỐ VẤN AI · PRO</span>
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

      {/* OVERLAY: NPC DIALOGUE / MINI-BOSS SUNRISE V4 */}
      {(state.phase === 'intro_npc' || state.phase === 'sunrise_miniboss') && state.pendingNpc && (
        <div className="re-modal-backdrop">
          <section className="re-modal-card" role="dialog" aria-modal="true">
            <p className="campaign-eyebrow">{state.pendingNpc.speaker}</p>
            <h2>{state.pendingNpc.title}</h2>
            <p className="re-modal-quote">{state.pendingNpc.dialogue}</p>
            <div className="re-modal-choices">
              {state.pendingNpc.choices.map(ch => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => state.phase === 'sunrise_miniboss'
                    ? onDispatch({ type: 'resolve_sunrise', choiceId: ch.id as 'skip' | 'buy_1' | 'buy_2' | 'inspect_then_buy' })
                    : onDispatch({ type: 'resolve_npc', choiceId: ch.id })}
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
            <p className="campaign-eyebrow">THẺ SỰ KIỆN · {state.pendingEvent.category.toUpperCase()}</p>
            <h2>{state.pendingEvent.title}</h2>
            <p className="re-modal-quote">{state.pendingEvent.description}</p>
            <button type="button" className="re-btn-primary" onClick={() => onDispatch({ type: 'resolve_event' })}>
              Xác nhận sự kiện →
            </button>
          </section>
        </div>
      )}

      {/* OVERLAY: BOSS 4 SÓNG (V8) */}
      {state.phase === 'boss_wave' && state.bossWave && (
        <div className="re-modal-backdrop">
          <section className="re-modal-card re-modal-card--boss" role="dialog" aria-modal="true">
            <p className="campaign-eyebrow">BOSS VÒNG 8 · VỠ BONG BÓNG</p>
            <h2>{state.bossWave.title}</h2>
            <p className="re-modal-quote">{state.bossWave.description}</p>
            <p className="re-boss-wallet">Tiền mặt hiện có: <strong>{vnd(state.cash)}</strong> · Nợ: <strong>{vnd(totalDebt)}</strong></p>

            {state.bossWave.wave === 1 && (
              <div className="re-modal-choices">
                <button type="button" onClick={() => onDispatch({ type: 'resolve_boss_wave', choiceId: 'repay_half' })}>
                  <strong>Trả bớt 50% khoản nợ đầu tiên</strong><small>Giảm áp lực lãi suất thả nổi 12%.</small>
                </button>
                <button type="button" disabled={state.cash < 10_000_000} onClick={() => onDispatch({ type: 'resolve_boss_wave', choiceId: 'fix_rate' })}>
                  <strong>Chốt lãi cố định 11% (Phí 10M)</strong><small>Khóa trần lãi cho toàn bộ dư nợ.</small>
                </button>
                <button type="button" onClick={() => onDispatch({ type: 'resolve_boss_wave', choiceId: 'endure' })}>
                  <strong>Giữ nguyên tiền mặt vượt sóng</strong><small>Dành tiền cho Phiên Săn Đáy Sóng 4.</small>
                </button>
              </div>
            )}

            {state.bossWave.wave === 2 && (
              <div className="re-modal-choices">
                <button type="button" disabled={state.loans.length === 0} onClick={() => onDispatch({ type: 'resolve_boss_wave', choiceId: 'pay_debt' })}>
                  <strong>Tất toán khoản nợ ưu tiên</strong><small>Ngăn bị gọi nợ phát mại khi giá rơi tiếp.</small>
                </button>
                <button type="button" disabled={state.properties.length === 0} onClick={() => onDispatch({ type: 'resolve_boss_wave', choiceId: 'fire_sell' })}>
                  <strong>Bán tháo 1 tài sản giảm nợ</strong><small>Thoát hàng chiết khấu sâu để cắt lỗ.</small>
                </button>
                <button type="button" onClick={() => onDispatch({ type: 'resolve_boss_wave', choiceId: 'endure' })}>
                  <strong>Cân đối bằng dòng tiền sẵn có</strong><small>Bước sang Sóng 3: Thanh khoản đóng băng.</small>
                </button>
              </div>
            )}

            {state.bossWave.wave === 3 && (
              <div className="re-modal-choices">
                <button type="button" onClick={() => onDispatch({ type: 'resolve_boss_wave', choiceId: 'hold_steady' })}>
                  <strong>Kiên định giữ tiền qua đáy thanh khoản</strong><small>An toàn bước vào Sóng 4: Đấu giá phát mại.</small>
                </button>
                <button type="button" onClick={() => onDispatch({ type: 'resolve_boss_wave', choiceId: 'black_loan_100' })}>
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
                    onClick={() => onDispatch({ type: 'resolve_boss_wave', choiceId: 'buy_lot', lotId: lot.id })}
                  >
                    <strong>Săn đáy: {lot.name}</strong>
                    <small>Giá phát mại: {vnd(lot.auctionPrice)} (Giá trị thị trường: {vnd(lot.marketValue)})</small>
                  </button>
                ))}
                <button type="button" className="re-btn-gold" onClick={() => onDispatch({ type: 'resolve_boss_wave', choiceId: 'finish_boss' })}>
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
            <p className="campaign-eyebrow">BÁO CÁO DÒNG TIỀN · VÒNG {state.lastRoundReport.round}/8</p>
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
            <button type="button" className="re-btn-primary" onClick={() => onDispatch({ type: 'next_round' })}>
              {state.round >= state.totalRounds ? 'Chốt Chương 2 →' : `Sang Vòng ${state.round + 1}/8 →`}
            </button>
          </section>
        </div>
      )}

      {/* OVERLAY: TỔNG KẾT CHƯƠNG 2 */}
      {state.phase === 'finished' && (
        <div className="re-modal-backdrop">
          <section className="re-modal-card" role="dialog" aria-modal="true">
            <p className="campaign-eyebrow">KẾT QUẢ CHƯƠNG 2 · {state.stars}★</p>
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
            <button type="button" className="re-btn-primary" onClick={onReplay}>Chơi lượt mới</button>
            <button type="button" className="re-btn-secondary" onClick={onBack}>Về bản đồ chương</button>
          </section>
        </div>
      )}
    </main>
  )
}
