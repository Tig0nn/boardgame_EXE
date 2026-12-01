import type { StocksRunState } from './types.ts'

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
): StocksCoachBrief {
  const distinctAssets = state.holdings.filter(h => h.shares > 0).length
  const bullets: string[] = []

  if (distinctAssets < 3) {
    bullets.push(`Hiện mới nắm ${distinctAssets}/3 mã tối thiểu. Hãy chia vốn vào ít nhất 3 mã/nhóm tài sản để đạt điều kiện thắng và giảm rủi ro.`)
  }
  if (state.round >= 5 && state.holdings.some(h => h.shares > 0 && !h.stopLossActive && (h.ticker === 'TECHNOVA' || h.ticker === 'LANDCO' || h.ticker === 'BYTEVN'))) {
    bullets.push('Sắp bước vào Kỳ 6 rủi ro sập sàn cao: nên bật Lệnh Cắt Lỗ (−12%) trên các mã biến động mạnh và tăng tỷ trọng Vàng / PowerGrid / FoodMart.')
  }
  if (state.round === 3 || state.holdings.some(h => h.ticker === 'BYTEVN' && h.shares > 0)) {
    bullets.push('Cẩn trọng mã BYTEVN: định giá P/E quá đắt và có dấu hiệu đội lái bơm xả ở Kỳ 3.')
  }
  if (state.round === 4 || state.holdings.some(h => h.ticker === 'LANDCO' && h.shares > 0)) {
    bullets.push('Lưu ý mã LANDCO: lợi nhuận tăng nhưng dòng tiền kinh doanh yếu, dễ giảm sâu ở Kỳ 4.')
  }
  if (state.ipoAvailable && !state.ipoSubscribed) {
    bullets.push('IPO SolarX (20k) đang mở ở Kỳ 2: đây là doanh nghiệp năng lượng xanh nền tảng tốt, định giá còn rẻ.')
  }
  if (bullets.length === 0) {
    bullets.push(`Danh mục đã đa dạng ${distinctAssets} mã và đang kiểm soát rủi ro tốt (${activeOrdersCount}/3 lệnh chờ). Tiếp tục giữ kỷ luật qua Kỳ 6 để cán mốc 220M.`)
  }

  if (state.round >= 5 && activeOrdersCount === 0 && distinctAssets > 0) {
    return {
      severity: 'warning',
      headline: `Cảnh báo thiếu Lệnh Cắt Lỗ trước Kỳ 6 (Kỳ ${state.round}/6)`,
      detail: `Tài sản ròng hiện là ${vnd(netWorth)}. Chỉ số Fear & Greed = ${state.fearGreed}, dễ đảo chiều mạnh.`,
      bullets,
    }
  }
  if (distinctAssets < 3 || state.fearGreed >= 78) {
    return {
      severity: 'caution',
      headline: `Lưu ý phân bổ & tâm lý nóng ở Kỳ ${state.round}/6`,
      detail: `Đang nắm ${distinctAssets} mã · Fear & Greed ${state.fearGreed}.`,
      bullets,
    }
  }
  return {
    severity: 'positive',
    headline: `Danh mục cân bằng ở Kỳ ${state.round}/6`,
    detail: `Tài sản ròng ${vnd(netWorth)} · VNX-Index ${state.vnxIndex}.`,
    bullets,
  }
}
