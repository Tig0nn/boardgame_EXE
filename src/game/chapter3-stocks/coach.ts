import type { StocksRunState, StockTicker, TickerFundamentals } from './types.ts'

export interface StocksCoachBrief {
  severity: 'positive' | 'caution' | 'warning'
  headline: string
  detail: string
  bullets: string[]
}

const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`

export function analyzeStocksState(
  state: StocksRunState,
  netWorth: number,
  activeOrdersCount: number,
  marginRatio: number,
  getFundamentals: (state: StocksRunState, ticker: StockTicker) => TickerFundamentals,
): StocksCoachBrief {
  const distinctAssets = state.holdings.filter(h => h.shares > 0).length
  const bullets: string[] = []

  if (state.marginDebt > 0 && marginRatio < 0.45) {
    bullets.push(
      `Tỷ lệ tài sản ròng trên cổ phiếu hiện còn ${(marginRatio * 100).toFixed(0)}%, sát ngưỡng Call Margin 35%. Nên trả bớt nợ Margin hoặc nộp thêm tiền phòng thủ.`,
    )
  }

  if (distinctAssets < 3) {
    bullets.push(`Hiện mới nắm ${distinctAssets}/3 nhóm tài sản tối thiểu. Phân bổ thêm VN30ETF, cổ tức hoặc Vàng SJC giúp giảm rủi ro tập trung.`)
  }

  const riskyUnprotected = state.holdings.filter(h => {
    if (h.shares <= 0 || h.stopLossPct !== null) return false
    const f = getFundamentals(state, h.ticker)
    return (f.pe !== null && f.pe >= 35) || f.ocfStatus === 'negative'
  })
  if (riskyUnprotected.length > 0) {
    bullets.push(
      `Mã ${riskyUnprotected.map(h => h.ticker).join(', ')} đang có P/E cao (≥35x) hoặc dòng tiền OCF âm nhưng chưa bật Lệnh Cắt Lỗ (−8% / −12% / −18%).`,
    )
  }

  if (state.fearGreed >= 75) {
    bullets.push(
      `Chỉ số Fear & Greed = ${state.fearGreed} (tâm lý hưng phấn cao). Cân nhắc bật Cắt lỗ, giảm Margin và tăng tỷ trọng Vàng hoặc Quỹ Trái Phiếu.`,
    )
  }

  if (state.ipoAvailable && !state.ipoSubscribed) {
    bullets.push('Đợt IPO SOLARX (20.000đ/cp · OCF dương · P/E hợp lý) đang mở trong quý này với ưu đãi 0% phí môi giới.')
  }

  if (bullets.length === 0) {
    bullets.push(
      `Danh mục đang đa dạng ${distinctAssets} tài sản và kiểm soát rủi ro tốt (${activeOrdersCount}/3 lệnh chờ). Tiếp tục bám sát kế hoạch Nhật ký để hướng tới mốc ≥ 165M.`,
    )
  }

  if (state.marginDebt > 0 && marginRatio < 0.45) {
    return {
      severity: 'warning',
      headline: `Cảnh báo tỷ lệ Ký Quỹ Margin (Quý ${state.round}/${state.totalRounds})`,
      detail: `Tài sản ròng ${vnd(netWorth)} · Nợ Margin ${vnd(state.marginDebt)}.`,
      bullets,
    }
  }

  if (distinctAssets < 3 || riskyUnprotected.length > 0 || state.fearGreed >= 75) {
    return {
      severity: 'caution',
      headline: `Lưu ý quản trị rủi ro Quý ${state.round}/${state.totalRounds}`,
      detail: `Đang nắm ${distinctAssets} tài sản · Fear & Greed ${state.fearGreed}.`,
      bullets,
    }
  }

  return {
    severity: 'positive',
    headline: `Danh mục cân bằng ở Quý ${state.round}/${state.totalRounds}`,
    detail: `Tài sản ròng ${vnd(netWorth)} · VNX-Index ${state.vnxIndex}.`,
    bullets,
  }
}
