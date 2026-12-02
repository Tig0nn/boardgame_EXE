import type { GrowthCoachBrief, GrowthRunState } from './types.ts'

const fmtB = (value: number) => `${(value / 1_000_000_000).toFixed(2).replace('.', ',')} Tỷ`

export function analyzeGrowthState(
  state: GrowthRunState,
  valuationVnd: number,
  cogsRatioPct: number,
): GrowthCoachBrief {
  const totalStores = state.ownedStores + state.franchiseStores
  const bullets: string[] = []

  if (state.founderOwnershipPct < 70) {
    bullets.push(`Cổ phần Founder còn ${state.founderOwnershipPct.toFixed(1)}%, sát sàn tối thiểu 65%. Tránh pha loãng quá mức ở vòng gọi vốn tới.`)
  }
  if (!state.centralKitchen && totalStores >= 2) {
    bullets.push(`Đã có ${totalStores} cửa hàng nhưng chưa có Bếp Trung Tâm. Đầu tư Bếp TT sẽ giảm giá vốn từ ${cogsRatioPct}% xuống ~20%.`)
  }
  if (totalStores < 3) {
    bullets.push(`Quy mô hiện tại ${totalStores}/3 cửa hàng. Kết hợp mở quán tự vận hành (95M) hoặc ký Franchise (+120M phí) để đạt mục tiêu chuỗi.`)
  }
  if (state.cash < 50_000_000) {
    bullets.push('Tiền mặt xuống thấp dưới 50M; cân nhắc chốt một hợp đồng Franchise hoặc vay tín dụng ngắn hạn vừa đủ.')
  }
  if (bullets.length === 0) {
    bullets.push(`Định giá hiện đạt ${fmtB(valuationVnd)} với ${totalStores} cửa hàng và ${state.founderOwnershipPct.toFixed(1)}% cổ phần Founder. Duy trì chất lượng ≥ 4,2★ để chốt mốc 5 Tỷ.`)
  }

  if (state.founderOwnershipPct < 65 || state.cash < 0) {
    return {
      severity: 'warning',
      headline: `Cảnh báo Cap Table & Dòng tiền Quý ${state.round}/${state.totalRounds}`,
      detail: `Founder ${state.founderOwnershipPct.toFixed(1)}% · Định giá ${fmtB(valuationVnd)}.`,
      bullets,
    }
  }

  if (totalStores < 3 || valuationVnd < 5_000_000_000) {
    return {
      severity: 'caution',
      headline: `Đang mở rộng tới mốc 5 Tỷ (Quý ${state.round}/${state.totalRounds})`,
      detail: `${totalStores} cửa hàng · Giá vốn ${cogsRatioPct}% · Định giá ${fmtB(valuationVnd)}.`,
      bullets,
    }
  }

  return {
    severity: 'positive',
    headline: `Chuỗi đã chạm chuẩn định giá 5 Tỷ ở Quý ${state.round}/${state.totalRounds}`,
    detail: `Định giá ${fmtB(valuationVnd)} · Founder giữ ${state.founderOwnershipPct.toFixed(1)}%.`,
    bullets,
  }
}
