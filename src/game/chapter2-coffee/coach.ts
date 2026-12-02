import { DRINK_GROUPS, INGREDIENT_CATALOG } from './data.ts'
import type { CoffeeRunState, DrinkGroupId, DrinkGroupReportLine, IngredientKey } from './types.ts'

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
    drinkBreakdown: Record<DrinkGroupId, DrinkGroupReportLine>
    milkSpoiledLiters: number
    milkSpoilageLoss: number
    netWorth: number
    bottleneckIngredient: IngredientKey | null
  },
): CoffeeCoachBrief {
  const liquid = state.cash + state.savings
  const bullets: string[] = []

  if (projected.missedCups > 0) {
    const missingGroups = (Object.keys(projected.drinkBreakdown) as DrinkGroupId[])
      .filter(g => projected.drinkBreakdown[g].missed > 0)
      .map(g => `${DRINK_GROUPS[g].name} (lỡ ${projected.drinkBreakdown[g].missed} ly)`)
    const bottleLabel = projected.bottleneckIngredient ? INGREDIENT_CATALOG[projected.bottleneckIngredient].name : 'nguyên liệu'
    bullets.push(
      `Đang hụt ${bottleLabel} khiến lỡ ${projected.missedCups.toLocaleString('vi-VN')} ly: ${missingGroups.join(', ')}. Bấm "Nhập đủ" trong Kho & Menu để kịp pha phục vụ khách.`,
    )
  }

  if (projected.milkSpoiledLiters >= 8 && !state.investments.industrialFridge) {
    bullets.push(
      `Cuối tháng dự kiến hao hụt ~${projected.milkSpoiledLiters.toFixed(1)} lít sữa tươi (${vnd(projected.milkSpoilageLoss)}). Hãy nhập sữa vừa đủ bán hoặc đầu tư Tủ mát công nghiệp (giảm hỏng 35% → 12%).`,
    )
  }

  if (projected.projectedProfit < 0) {
    bullets.push(
      `Dự kiến Tháng ${state.month} đang lỗ ${vnd(Math.abs(projected.projectedProfit))}: kiểm tra lại giá menu (Rẻ/Chuẩn/Cao cấp), tắt App 22% nếu biên lãi mỏng hoặc tăng món kèm bánh/hạt mang về.`,
    )
  }

  if (state.month === 2 && state.cash < state.fixedCost) {
    bullets.push('Tháng 3 sắp vào mùa mưa thấp điểm (−20% khách). Tránh nhập dư Sữa tươi và chừa tối thiểu ≥ 15M tiền dự phòng.')
  }

  if (state.debt > 25_000_000) {
    bullets.push(`Dư nợ ngân hàng hiện là ${vnd(state.debt)} (1%/tháng). Nên ưu tiên trả bớt khi dư dòng tiền.`)
  }

  if (!state.investments.espresso1Group && !state.investments.espresso2Group && state.cash >= 35_000_000) {
    bullets.push('Tiền mặt đang dồi dào: mua Máy pha Espresso 1-Group (22M) giúp mở khóa menu Pha Máy biên lãi cao và tăng công suất +400 ly.')
  }

  if (bullets.length === 0) {
    bullets.push(
      `Quán đang vận hành khỏe với dự kiến lãi +${vnd(projected.projectedProfit)} và Tài sản ròng ${vnd(projected.netWorth)}. Giữ thanh khoản ≥ 15M để cán đích ≥ 120M ở Tháng 6.`,
    )
  }

  if (projected.projectedProfit < -5_000_000 || state.stockCups === 0 || liquid < 8_000_000) {
    return {
      severity: 'warning',
      headline: `Cảnh báo dòng tiền & tồn kho (Tháng ${state.month}/${state.totalMonths})`,
      detail: `Tiền dự phòng ${vnd(liquid)} · Tài sản ròng ${vnd(projected.netWorth)}. Xử lý sớm trước khi qua Xuất Phát.`,
      bullets,
    }
  }

  if (projected.missedCups > 0 || projected.projectedProfit < 0 || state.debt > 25_000_000) {
    return {
      severity: 'caution',
      headline: `Lưu ý cân đối nguyên liệu & P&L Tháng ${state.month}/${state.totalMonths}`,
      detail: `Khách dự kiến ${projected.demandCups.toLocaleString('vi-VN')} ly · Đánh giá ${state.rating.toFixed(1)}★.`,
      bullets,
    }
  }

  return {
    severity: 'positive',
    headline: `Quán vận hành ổn định (Tháng ${state.month}/${state.totalMonths})`,
    detail: `Tài sản ròng ${vnd(projected.netWorth)} · Lãi dự kiến +${vnd(projected.projectedProfit)}.`,
    bullets,
  }
}
