import type { RealEstateRunState } from './types.ts'

export interface RealEstateCoachBrief {
  severity: 'positive' | 'caution' | 'warning'
  headline: string
  detail: string
  bullets: string[]
}

const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`

/** Pure deterministic Pro AI Advisor — never exposes internal seed. */
export function analyzeRealEstateState(state: RealEstateRunState): RealEstateCoachBrief {
  const totalAssets = state.cash + state.savings + state.properties.reduce((sum, p) => sum + p.currentPrice, 0)
  const totalDebt = state.loans.reduce((sum, l) => sum + l.balance, 0)
  const debtRatio = totalAssets > 0 ? totalDebt / totalAssets : 0
  const negativeStreak = state.reports.slice(-2).filter(r => r.netCashflow < 0).length
  const cashShare = totalAssets > 0 ? state.cash / totalAssets : 1

  const bullets: string[] = []
  let maxLtv = 0
  for (const prop of state.properties) {
    const loanBal = state.loans.filter(l => l.propertyUid === prop.uid).reduce((s, l) => s + l.balance, 0)
    const ltv = prop.currentPrice > 0 ? loanBal / prop.currentPrice : 0
    if (ltv > maxLtv) maxLtv = ltv
  }

  if (state.marginCall || maxLtv >= 0.75) {
    bullets.push('Một hoặc nhiều BĐS đang có LTV sát/vượt ngưỡng 75–85%. Nên trả bớt gốc hoặc hạ đòn bẩy trước khi giá giảm.')
  }
  if (negativeStreak >= 2) {
    bullets.push('Dòng tiền ròng âm 2 vòng liên tiếp: bạn đang sống nhờ tăng giá trên giấy, dễ hụt tiền khi lãi tăng.')
  }
  if (debtRatio >= 0.60) {
    bullets.push(`Tỷ lệ Nợ/Tổng tài sản hiện ${(debtRatio * 100).toFixed(0)}% (vượt mục tiêu < 60% ở Vòng 8).`)
  }
  if (state.macro.fomo >= 75) {
    bullets.push('Chỉ số FOMO rất nóng: coi chừng bẫy mua đỉnh, nhớ cân nhắc thanh khoản khi rút lui.')
  }
  if (cashShare < 0.10 && totalAssets > 0) {
    bullets.push(`Tiền mặt dự phòng chỉ còn ${vnd(state.cash)} (< 10% tài sản) — rủi ro mất khả năng săn đáy hoặc dính phạt trễ hạn.`)
  }
  const hasShortTermRentable = state.properties.some(
    p => p.rentYieldBps > 0 && !p.isSunrise && (p.leaseMode ?? 'short_term') === 'short_term',
  )
  if (state.round >= 5 && hasShortTermRentable) {
    bullets.push('Có BĐS cho thuê đang ở chế độ Ngắn hạn: cân nhắc chuyển sang Hợp đồng Dài hạn trước khi thanh khoản giảm ở V7–8 để giữ 95% tiền thuê và tránh rớt còn 55% do trống phòng.')
  }
  const hasUnrenovatedRentable = state.properties.some(
    p => p.propertyClass !== 'land' && p.rentYieldBps > 0 && !p.isSunrise && (p.renovationLevel ?? 0) === 0,
  )
  if (state.round <= 5 && cashShare >= 0.25 && hasUnrenovatedRentable) {
    bullets.push('Tiền mặt đang dồi dào: có thể Cải tạo Cấp 1 BĐS đang khai thác (+25% tiền thuê, +10% giá trị định giá) để tăng dòng tiền & vốn chủ.')
  }
  if (bullets.length === 0) {
    bullets.push('Cơ cấu Nợ & Tiền mặt hiện cân đối. Nhớ tích lũy đủ ≥ 2 BĐS và giữ tiền mặt trước Vòng 7–8.')
  }

  if (state.marginCall || maxLtv >= 0.85 || debtRatio > 0.75) {
    return {
      severity: 'warning',
      headline: 'Cảnh báo rủi ro đòn bẩy & gọi nợ',
      detail: `Nợ hiện tại ${vnd(totalDebt)} trên ${vnd(totalAssets)} tổng tài sản. Cần ưu tiên hạ nợ và bảo toàn tiền mặt.`,
      bullets,
    }
  }
  if (negativeStreak >= 2 || debtRatio >= 0.60 || state.macro.fomo >= 75 || cashShare < 0.10) {
    return {
      severity: 'caution',
      headline: 'Lưu ý thanh khoản và dòng tiền thực',
      detail: `Đang ở ${state.macro.phaseLabel} (Vòng ${state.round}/8). Kiểm tra kỹ lãi thả nổi và khả năng thoát hàng.`,
      bullets,
    }
  }
  return {
    severity: 'positive',
    headline: `Nhịp điều hành an toàn ở Vòng ${state.round}/8`,
    detail: `Tiền mặt ${vnd(state.cash)} · Hạng tín dụng giúp kiểm soát chi phí vay tốt.`,
    bullets,
  }
}
