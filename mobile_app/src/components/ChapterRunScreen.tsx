import type { ChapterDefinition } from '../../../src/data/chapters.ts'
import type { ChapterRunState } from '../../../src/game/chapter-runtime.ts'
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

function metricValue(key: string, value: number): string {
  if (moneyMetrics.has(key)) return money(value)
  if (key.endsWith('Bps')) return `${(value / 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`
  return value.toLocaleString('vi-VN')
}

export function ChapterRunScreen({ chapter, state, detailedReports = false, onChoose, onContinue, onBack, onReplay, onOpenPro }: {
  chapter: ChapterDefinition
  state: ChapterRunState
  detailedReports?: boolean
  onChoose: (decisionId: string) => void
  onContinue: () => void
  onBack: () => void
  onReplay: () => void
  onOpenPro?: () => void
}) {
  const last = state.history.at(-1)
  const isFinished = state.phase === 'finished'
  const resultTitle = state.outcome === 'won' ? 'Mục tiêu hoàn thành' : state.outcome === 'insolvent' ? 'Cạn khả năng thanh toán' : 'Kỳ chơi đã kết thúc'
  return <main className="chapter-run" aria-labelledby="chapter-run-title">
    <header className="chapter-run__header">
      <button className="campaign-icon-button" type="button" aria-label="Về danh sách chương" onClick={onBack}><MonoIcon name="back" /></button>
      <div><p className="campaign-eyebrow">CHƯƠNG {chapter.number} · KỲ {Math.min(state.round, 4)}/4</p><h1 id="chapter-run-title">{chapter.title}</h1></div>
      <span className="chapter-run__seed">{state.seed}</span>
    </header>
    <div className="chapter-run__progress" aria-label={`Đã hoàn thành ${state.history.length} trên 4 kỳ`}><span style={{ width: `${state.history.length * 25}%` }} /></div>

    {!isFinished && <>
      <section className="chapter-run__scenario"><span className="campaign-eyebrow">TÌNH HUỐNG KỲ {state.round}</span><h2>{state.scenario.title}</h2><p>{state.scenario.description}</p><small>Seed mô phỏng · Nhu cầu {(state.scenario.demandBps / 100).toLocaleString('vi-VN')}% · Chi phí {(state.scenario.costBps / 100).toLocaleString('vi-VN')}%</small></section>
      <section className="chapter-run__ledger" aria-label="Tình hình tài chính">
        <div><span>Tiền mặt</span><strong>{money(state.cash)}</strong></div><div><span>Nợ</span><strong>{money(state.debt)}</strong></div><div><span>Lãi/lỗ vận hành</span><strong>{money(state.history.reduce((total, record) => total + record.operatingProfit, 0))}</strong></div>
        {Object.entries(state.metrics).map(([key, value]) => <div key={key}><span>{metricLabels[key] ?? key}</span><strong>{metricValue(key, value)}</strong></div>)}
      </section>
      {state.phase === 'decision' ? <section className="chapter-run__choices" aria-label="Các phương án">
        <h2>Chọn phương án</h2>
        {state.options.map(option => <button key={option.id} type="button" onClick={() => onChoose(option.id)}><span><strong>{option.title}</strong><small>{option.detail}</small></span><MonoIcon name="arrow" size={20} /></button>)}
      </section> : last && <section className="chapter-run__report" role="status"><p className="campaign-eyebrow">KẾT QUẢ KỲ {last.round}</p><h2>{last.decisionTitle}</h2><div><span>Doanh thu <strong>{money(last.revenue)}</strong></span><span>Chi phí <strong>{money(last.operatingCosts)}</strong></span><span>Tiền mặt sau kỳ <strong>{money(last.cashAfter)}</strong></span></div><p>{last.insight}</p><button className="campaign-primary-button" type="button" onClick={onContinue}>{state.round === 4 ? 'Xem báo cáo cuối' : 'Sang kỳ tiếp theo'} <MonoIcon name="arrow" size={18} /></button></section>}
    </>}

    {isFinished && <section className="chapter-run__result"><MonoIcon name={state.outcome === 'won' ? 'check' : 'report'} size={42} /><p className="campaign-eyebrow">BÁO CÁO KẾT THÚC</p><h2>{resultTitle}</h2><p>{state.outcome === 'won' ? 'Các mục tiêu tài chính của chương đã đạt.' : 'Xem lại dòng tiền và lựa chọn để thử một chiến lược khác.'}</p><div className="chapter-run__final-metrics"><span>Tiền mặt<strong>{money(state.cash)}</strong></span><span>Nợ<strong>{money(state.debt)}</strong></span><span>Lãi/lỗ tích lũy<strong>{money(state.history.reduce((total, record) => total + record.operatingProfit, 0))}</strong></span><span>Kỳ đã chơi<strong>{state.history.length}/4</strong></span></div>
      {detailedReports ? <section className="chapter-run__period-report" aria-label="Báo cáo chi tiết theo kỳ"><h3>Báo cáo chi tiết</h3>{state.history.map(record => <article key={record.round}><header><strong>Kỳ {record.round} · {record.scenarioTitle}</strong><span>{record.decisionTitle}</span></header><dl><div><dt>Doanh thu</dt><dd>{money(record.revenue)}</dd></div><div><dt>Chi phí vận hành</dt><dd>{money(record.operatingCosts)}</dd></div><div><dt>Lãi/lỗ</dt><dd>{money(record.operatingProfit)}</dd></div><div><dt>Tiền mặt cuối kỳ</dt><dd>{money(record.cashAfter)}</dd></div><div><dt>Nợ cuối kỳ</dt><dd>{money(record.debtAfter)}</dd></div></dl><p>{record.insight}</p></article>)}</section> : <aside className="chapter-run__pro-report"><strong>Báo cáo tài chính chi tiết · PRO</strong><span>Mở theo dõi doanh thu, chi phí, tiền mặt và nợ qua từng kỳ.</span><button type="button" onClick={onOpenPro}>Xem quyền lợi Pro</button></aside>}
      <button className="campaign-primary-button" type="button" onClick={onReplay}>Chơi lại cùng seed</button><button className="campaign-secondary-button" type="button" onClick={onBack}>Về danh sách chương</button></section>}
  </main>
}
