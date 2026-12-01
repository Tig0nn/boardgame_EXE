import type { ChapterDefinition } from '../../../src/data/chapters.ts'
import { analyzeChapterDecision, summarizeChapterStrategy } from '../../../src/game/chapter-coach.ts'
import { cumulativeProfit, type ChapterRoundRecord, type ChapterRunState } from '../../../src/game/chapter-runtime.ts'
import { MonoIcon } from './MonoIcon'
import './chapter-run.css'

const money = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`

const metricLabels: Record<string, string> = {
  breakEvenPeriods: 'Kỳ hòa vốn', runwayPeriods: 'Runway ước tính (kỳ)', modelScore: 'Kỳ có lãi',
  unitsSold: 'Sản lượng bán', breakEvenUnits: 'Điểm hòa vốn (đơn vị)',
  pricePerUnit: 'Giá bán / đơn vị', fixedCosts: 'Định phí / kỳ', variableCostPerUnit: 'Biến phí / đơn vị', grossMarginBps: 'Biên đóng góp',
  serviceLevelBps: 'Mức phục vụ', inventoryIndex: 'Chỉ số tồn kho', capacityIndex: 'Năng lực', growthIndex: 'Tăng trưởng',
  riskBps: 'Rủi ro danh mục', exposure: 'Mức tiếp xúc', liquidityBuffer: 'Đệm thanh khoản', missedObligations: 'Nghĩa vụ trễ',
  ownershipBps: 'Sở hữu nhà sáng lập', companyValue: 'Giá trị doanh nghiệp', capitalRaised: 'Vốn cổ phần đã gọi',
}
const moneyMetrics = new Set(['exposure', 'liquidityBuffer', 'companyValue', 'capitalRaised', 'pricePerUnit', 'fixedCosts', 'variableCostPerUnit'])
const primaryMetricKeyByChapter: Record<ChapterRunState['chapterId'], string> = {
  'chapter-2': 'runwayPeriods',
  'chapter-3': 'serviceLevelBps',
  'chapter-4': 'liquidityBuffer',
  'chapter-5': 'ownershipBps',
}

function metricValue(key: string, value: number): string {
  if (moneyMetrics.has(key)) return money(value)
  if (key.endsWith('Bps')) return `${(value / 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`
  return value.toLocaleString('vi-VN')
}

function CashflowSparkline({ startingCash, history }: { startingCash: number; history: readonly ChapterRoundRecord[] }) {
  const points = [
    { label: 'Đầu', value: startingCash },
    ...history.map(record => ({ label: `K${record.round}`, value: record.cashAfter })),
  ]
  const values = points.map(point => point.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  const width = 280
  const padX = 18
  const topY = 14
  const bottomY = 58
  const coords = points.map((point, index) => {
    const x = points.length === 1 ? width / 2 : padX + (index / (points.length - 1)) * (width - padX * 2)
    const y = span === 0 ? (topY + bottomY) / 2 : bottomY - ((point.value - min) / span) * (bottomY - topY)
    return { ...point, x, y }
  })
  const polylinePoints = coords.map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')

  return (
    <figure className="chapter-run__chart" aria-label="Biểu đồ biến động tiền mặt qua các kỳ">
      <figcaption>
        <span>Dòng tiền mặt qua các kỳ</span>
        <small>Thấp nhất: {money(min)} · Cao nhất: {money(max)}</small>
      </figcaption>
      <svg viewBox={`0 0 ${width} 82`} role="img" aria-label="Đường xu hướng tiền mặt">
        <polyline fill="none" stroke="#d8c178" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={polylinePoints} />
        {coords.map(point => (
          <g key={point.label}>
            <circle cx={point.x} cy={point.y} r="3.6" fill="#f7e5a8" stroke="#15251d" strokeWidth="1.4" />
            <text x={point.x} y="76" textAnchor="middle" fill="#b4c2ae" fontSize="9.5">{point.label}</text>
          </g>
        ))}
      </svg>
    </figure>
  )
}

export function ChapterRunScreen({
  chapter,
  state,
  detailedReports = false,
  aiCompanionExtended = false,
  onChoose,
  onContinue,
  onBack,
  onReplay,
  onOpenPro,
  onOpenInventory,
  onOpenRules,
}: {
  chapter: ChapterDefinition
  state: ChapterRunState
  detailedReports?: boolean
  aiCompanionExtended?: boolean
  onChoose: (decisionId: string) => void
  onContinue: () => void
  onBack: () => void
  onReplay: () => void
  onOpenPro?: () => void
  onOpenInventory?: () => void
  onOpenRules?: () => void
}) {
  const last = state.history.at(-1)
  const isFinished = state.phase === 'finished'
  const totalProfit = cumulativeProfit(state)
  const isDanger = state.cash < state.startingCash * 0.35 || (typeof state.metrics.runwayPeriods === 'number' && state.metrics.runwayPeriods <= 2)
  const primaryKey = primaryMetricKeyByChapter[state.chapterId]
  const secondaryEntries = [
    { key: 'debt', label: 'Nợ', formatted: money(state.debt) },
    ...Object.entries(state.metrics)
      .filter(([key]) => key !== primaryKey)
      .map(([key, value]) => ({ key, label: metricLabels[key] ?? key, formatted: metricValue(key, value) })),
  ]
  const coach = !isFinished && state.phase === 'decision' && aiCompanionExtended ? analyzeChapterDecision(state) : null
  const strategyReview = isFinished && aiCompanionExtended ? summarizeChapterStrategy(state) : null
  const resultTitle = state.outcome === 'won' ? 'Mục tiêu hoàn thành' : state.outcome === 'insolvent' ? 'Cạn khả năng thanh toán' : 'Kỳ chơi đã kết thúc'

  return (
    <main className="chapter-run" aria-labelledby="chapter-run-title">
      <header className="chapter-run__header">
        <button className="campaign-icon-button" type="button" aria-label="Về bản đồ chương" onClick={onBack}><MonoIcon name="back" /></button>
        <div>
          <p className="campaign-eyebrow">CHƯƠNG {chapter.number} · KỲ {Math.min(state.round, 4)}/4</p>
          <h1 id="chapter-run-title">{chapter.title}</h1>
        </div>
        <div className="chapter-run__header-actions">
          {onOpenInventory && (
            <button className="chapter-run__tool-button" type="button" aria-label="Mở Túi đồ xuyên suốt" onClick={onOpenInventory}>
              Túi đồ
            </button>
          )}
          {onOpenRules && (
            <button className="campaign-icon-button chapter-run__help-button" type="button" aria-label="Mở Sổ tay luật chơi chương" onClick={onOpenRules}>
              ?
            </button>
          )}
        </div>
      </header>

      <ol className="chapter-run__steps" aria-label={`Đã hoàn thành ${state.history.length} trên 4 kỳ`}>
        {[1, 2, 3, 4].map(step => {
          const stepClass = step <= state.history.length ? 'is-done' : !isFinished && step === state.round ? 'is-active' : ''
          return (
            <li key={step} className={stepClass}>
              <span>Kỳ {step}</span>
            </li>
          )
        })}
      </ol>

      {!isFinished && (
        <>
          <section className="chapter-run__scenario">
            <span className="campaign-eyebrow">TÌNH HUỐNG KỲ {state.round}</span>
            <h2>{state.scenario.title}</h2>
            <p>{state.scenario.description}</p>
          </section>

          <section className="chapter-run__ledger" aria-label="Tình hình tài chính">
            <div className="chapter-run__kpi-strip">
              <div className={isDanger ? 'is-danger' : ''}>
                <span>Tiền mặt</span>
                <strong>{money(state.cash)}</strong>
              </div>
              <div className={totalProfit < 0 ? 'is-negative' : ''}>
                <span>Lãi/lỗ vận hành</span>
                <strong>{money(totalProfit)}</strong>
              </div>
              <div>
                <span>{metricLabels[primaryKey] ?? primaryKey}</span>
                <strong>{metricValue(primaryKey, state.metrics[primaryKey] ?? 0)}</strong>
              </div>
            </div>

            {secondaryEntries.length > 0 && (
              <details className="chapter-run__more-metrics">
                <summary>Xem chỉ số chi tiết ({secondaryEntries.length})</summary>
                <div className="chapter-run__more-grid">
                  {secondaryEntries.map(item => (
                    <div key={item.key}>
                      <span>{item.label}</span>
                      <strong>{item.formatted}</strong>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </section>

          {state.phase === 'decision' ? (
            <>
              {coach ? (
                <aside className={`chapter-run__coach chapter-run__coach--${coach.severity}`} aria-label="Cố vấn AI chiến lược">
                  <span className="campaign-eyebrow">CỐ VẤN AI · PRO</span>
                  <strong>{coach.headline}</strong>
                  <p>{coach.detail}</p>
                </aside>
              ) : (
                <aside className="chapter-run__coach-teaser">
                  <span>Cố vấn AI phân tích rủi ro trước khi chọn · PRO</span>
                  <button type="button" onClick={onOpenPro}>Mở khóa Pro</button>
                </aside>
              )}

              <section className="chapter-run__choices" aria-label="Các phương án">
                <h2>Chọn phương án</h2>
                {state.options.map(option => {
                  const hint = coach?.optionHints[option.id]
                  return (
                    <button key={option.id} type="button" onClick={() => onChoose(option.id)}>
                      <span className="chapter-run__choice-body">
                        <span className="chapter-run__choice-top">
                          <strong>{option.title}</strong>
                          {hint && (
                            <span className="chapter-run__risk-tag" data-risk={hint.riskTag}>
                              Rủi ro: {hint.riskTag}
                            </span>
                          )}
                        </span>
                        <small>{option.detail}</small>
                        {hint && <small className="chapter-run__tradeoff">{hint.tradeOff}</small>}
                      </span>
                      <MonoIcon name="arrow" size={20} />
                    </button>
                  )
                })}
              </section>
            </>
          ) : last && (
            <section className="chapter-run__report" role="status">
              <p className="campaign-eyebrow">KẾT QUẢ KỲ {last.round}</p>
              <h2>{last.decisionTitle}</h2>
              <div>
                <span>Doanh thu <strong>{money(last.revenue)}</strong></span>
                <span>Chi phí <strong>{money(last.operatingCosts)}</strong></span>
                <span>Lãi/lỗ kỳ <strong>{money(last.operatingProfit)}</strong></span>
                <span>Tiền mặt sau kỳ <strong>{money(last.cashAfter)}</strong></span>
              </div>
              <p>{last.insight}</p>
              <button className="campaign-primary-button" type="button" onClick={onContinue}>
                {state.round === 4 ? 'Xem báo cáo cuối' : 'Sang kỳ tiếp theo'} <MonoIcon name="arrow" size={18} />
              </button>
            </section>
          )}
        </>
      )}

      {isFinished && (
        <section className="chapter-run__result">
          <MonoIcon name={state.outcome === 'won' ? 'check' : 'report'} size={42} />
          <p className="campaign-eyebrow">BÁO CÁO KẾT THÚC</p>
          <h2>{resultTitle}</h2>
          <p>{state.outcome === 'won' ? 'Các mục tiêu tài chính của chương đã đạt.' : 'Xem lại dòng tiền và lựa chọn để thử chiến lược ở lượt mới.'}</p>

          <div className="chapter-run__final-metrics">
            <span>Tiền mặt<strong>{money(state.cash)}</strong></span>
            <span>Nợ<strong>{money(state.debt)}</strong></span>
            <span>Lãi/lỗ tích lũy<strong>{money(totalProfit)}</strong></span>
            <span>Kỳ đã chơi<strong>{state.history.length}/4</strong></span>
          </div>

          {strategyReview && (
            <section className="chapter-run__ai-review" aria-label="Phân tích chiến lược AI">
              <span className="campaign-eyebrow">TỔNG KẾT CHIẾN LƯỢC AI · PRO</span>
              <strong>Phong cách: {strategyReview.styleLabel}</strong>
              <p>{strategyReview.summary}</p>
              <p>{strategyReview.turningPoint}</p>
              <p className="chapter-run__ai-tip">{strategyReview.nextRunTip}</p>
            </section>
          )}

          {detailedReports ? (
            <section className="chapter-run__period-report" aria-label="Báo cáo chi tiết theo kỳ">
              <h3>Báo cáo chi tiết</h3>
              <CashflowSparkline startingCash={state.startingCash} history={state.history} />
              {state.history.map(record => (
                <article key={record.round}>
                  <header>
                    <strong>Kỳ {record.round} · {record.scenarioTitle}</strong>
                    <span>{record.decisionTitle}</span>
                  </header>
                  <dl>
                    <div><dt>Doanh thu</dt><dd>{money(record.revenue)}</dd></div>
                    <div><dt>Chi phí vận hành</dt><dd>{money(record.operatingCosts)}</dd></div>
                    <div><dt>Lãi/lỗ</dt><dd>{money(record.operatingProfit)}</dd></div>
                    <div><dt>Tiền mặt cuối kỳ</dt><dd>{money(record.cashAfter)}</dd></div>
                    <div><dt>Nợ cuối kỳ</dt><dd>{money(record.debtAfter)}</dd></div>
                  </dl>
                  <p>{record.insight}</p>
                </article>
              ))}
            </section>
          ) : (
            <aside className="chapter-run__pro-report">
              <strong>Báo cáo tài chính chi tiết · PRO</strong>
              <span>Mở theo dõi doanh thu, chi phí, biểu đồ tiền mặt và cố vấn AI qua từng kỳ.</span>
              <button type="button" onClick={onOpenPro}>Xem quyền lợi Pro</button>
            </aside>
          )}

          <button className="campaign-primary-button" type="button" onClick={onReplay}>Chơi lượt mới</button>
          <button className="campaign-secondary-button" type="button" onClick={onBack}>Về bản đồ chương</button>
        </section>
      )}
    </main>
  )
}
