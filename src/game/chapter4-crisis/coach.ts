import type { CrisisCoachBrief, CrisisRunState } from './types.ts'

const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`

export function analyzeCrisisState(
  state: CrisisRunState,
  netWorth: number,
  debtRatio: number,
  goalNetWorth: number,
): CrisisCoachBrief {
  const bullets: string[] = []

  if (state.cash < 30_000_000) {
    bullets.push(`Đệm tiền mặt hiện tại (${vnd(state.cash)}) đang dưới ngưỡng an toàn 30.000.000 VND. Cần ưu tiên giữ tiền mặt hoặc rút Trái phiếu Kho bạc để tránh trễ nghĩa vụ.`)
  }
  if (state.missedObligations > 0) {
    bullets.push(`Đã ghi nhận ${state.missedObligations} lần thiếu thanh khoản trả nghĩa vụ. Hãy duy trì tiền mặt ≥ 30M trước khi qua vạch Chốt Quý.`)
  }
  if (debtRatio > 0.4) {
    bullets.push(`Tỷ lệ Nợ/Tài sản đang ở ${(debtRatio * 100).toFixed(0)}% (vượt trần mục tiêu 40%). Cần trả bớt nợ tại ô Ngân hàng.`)
  }
  if (!state.debtFixedRate && state.debt >= 15_000_000 && state.floatingRatePct >= 2.8) {
    bullets.push(`Lãi thả nổi đang tăng lên ${state.floatingRatePct.toFixed(1)}%/quý. Có thể chốt lãi cố định 1,9%/quý (phí 3M) tại Ngân hàng.`)
  }
  if (bullets.length === 0) {
    bullets.push(
      `Danh mục đang phòng thủ tốt (${vnd(netWorth)} / mục tiêu ${vnd(goalNetWorth)}, Nợ/TS ${(debtRatio * 100).toFixed(0)}%). Tiếp tục cân đối Kho bạc, Vàng & USD.`,
    )
  }

  if (state.cash < 20_000_000 || state.missedObligations > 0 || debtRatio > 0.48) {
    return {
      severity: 'warning',
      headline: `Cảnh báo thanh khoản Quý ${state.round}/${state.totalRounds}`,
      detail: `Tiền mặt ${vnd(state.cash)} · Nợ ${vnd(state.debt)} (${(debtRatio * 100).toFixed(0)}%).`,
      bullets,
    }
  }

  if (state.cash < 30_000_000 || debtRatio > 0.4) {
    return {
      severity: 'caution',
      headline: `Cần gia cố đệm phòng thủ Quý ${state.round}/${state.totalRounds}`,
      detail: `Tài sản ròng ${vnd(netWorth)} · Lãi nợ ${state.debtFixedRate ? '1,9%' : `${state.floatingRatePct.toFixed(1)}%`}/quý.`,
      bullets,
    }
  }

  return {
    severity: 'positive',
    headline: `Thanh khoản vững vàng ở Quý ${state.round}/${state.totalRounds}`,
    detail: `Đệm tiền ${vnd(state.cash)} · Tài sản ròng ${vnd(netWorth)}.`,
    bullets,
  }
}
