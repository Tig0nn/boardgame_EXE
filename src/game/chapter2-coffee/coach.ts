import type { CoffeeRunState } from './types.ts'

export interface CoffeeCoachBrief {
  severity: 'positive' | 'caution' | 'warning'
  headline: string
  detail: string
  bullets: string[]
}

const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`

export function analyzeCoffeeState(
  state: CoffeeRunState,
  projected: {
    demandCups: number
    cupsSold: number
    missedCups: number
    projectedProfit: number
  },
): CoffeeCoachBrief {
  const netCash = state.cash + state.savings - state.debt
  const bullets: string[] = []

  if (state.stockCups < projected.demandCups) {
    const shortCups = projected.demandCups - state.stockCups
    bullets.push(`Kho hiện chỉ đủ ${state.stockCups.toLocaleString('vi-VN')} ly, thiếu khoảng ${shortCups.toLocaleString('vi-VN')} ly so với nhu cầu tháng này. Nên nhập thêm trong Quán & Kho để không mất khách.`)
  }
  if (projected.projectedProfit < 0) {
    bullets.push(`Dự kiến Tháng ${state.month} đang lỗ ${vnd(Math.abs(projected.projectedProfit))}: cân nhắc chạy Marketing, tăng giá ly qua Nâng cấp hoặc trả bớt nợ.`)
  }
  if (state.month === 2 && state.cash < state.fixedCost * 1.1) {
    bullets.push('Tháng 3 sắp bước vào mùa mưa thấp điểm (khách giảm ~20%). Nên chừa đệm tiền mặt ít nhất bằng 1 tháng định phí.')
  }
  if (state.debt > 30_000_000) {
    bullets.push(`Dư nợ hiện là ${vnd(state.debt)}, mỗi tháng phát sinh 2% lãi. Nên tất toán bớt khi dư tiền mặt.`)
  }
  if (state.cash >= 35_000_000 && state.upgradeLevel < 3) {
    bullets.push('Tiền mặt đang dồi dào: nâng cấp Máy Pha / Menu / Không Gian khi dừng ô Nâng Cấp sẽ tăng giá bán và giữ lãi bền vững.')
  }
  if (bullets.length === 0) {
    bullets.push(`Vận hành đang vượt Điểm Hòa Vốn với dự kiến lãi +${vnd(projected.projectedProfit)} tháng này. Tiếp tục giữ kho ổn định để cán mốc 120M ở Tháng 6.`)
  }

  if (projected.projectedProfit < -5_000_000 || state.stockCups === 0 || netCash < 20_000_000) {
    return {
      severity: 'warning',
      headline: `Cảnh báo dòng tiền & tồn kho (Tháng ${state.month}/${state.totalMonths})`,
      detail: `Tiền mặt ròng hiện có ${vnd(netCash)}. Cần xử lý sớm trước khi đi qua ô Xuất Phát chốt sổ tháng.`,
      bullets,
    }
  }
  if (state.stockCups < projected.demandCups || projected.projectedProfit < 0 || state.debt > 30_000_000) {
    return {
      severity: 'caution',
      headline: `Lưu ý cân đối vận hành Tháng ${state.month}/${state.totalMonths}`,
      detail: `Nhu cầu dự kiến ${projected.demandCups.toLocaleString('vi-VN')} ly · Đánh giá ${state.rating.toFixed(1)}★.`,
      bullets,
    }
  }
  return {
    severity: 'positive',
    headline: `Quán vận hành ổn định (Tháng ${state.month}/${state.totalMonths})`,
    detail: `Tiền mặt ròng ${vnd(netCash)} · Lãi dự kiến tháng này +${vnd(projected.projectedProfit)}.`,
    bullets,
  }
}
