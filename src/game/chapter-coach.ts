import { cumulativeProfit, type ChapterRunState } from './chapter-runtime.ts'

export type CoachSeverity = 'positive' | 'caution' | 'warning'
export type CoachRiskLevel = 'Thấp' | 'Trung bình' | 'Cao'

export interface OptionCoachHint {
  riskTag: CoachRiskLevel
  tradeOff: string
}

export interface ChapterCoachBrief {
  severity: CoachSeverity
  headline: string
  detail: string
  optionHints: Record<string, OptionCoachHint>
}

export interface ChapterStrategyReview {
  styleLabel: string
  summary: string
  turningPoint: string
  nextRunTip: string
}

const formatVnd = (value: number): string => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`

const OPTION_CATALOG: Record<ChapterRunState['chapterId'], Record<string, OptionCoachHint>> = {
  'chapter-2': {
    lean: {
      riskTag: 'Thấp',
      tradeOff: 'Định phí nhẹ giúp sớm chạm điểm hòa vốn, nhưng biên lãi mỗi đơn vị khiêm tốn.',
    },
    value: {
      riskTag: 'Trung bình',
      tradeOff: 'Biên đóng góp cao hơn trên từng đơn vị, đòi hỏi sức mua thị trường giữ ổn định.',
    },
    expand: {
      riskTag: 'Cao',
      tradeOff: 'Định phí lớn tạo dư địa doanh thu nếu bán tốt, nhưng đốt runway nhanh khi nhu cầu yếu.',
    },
  },
  'chapter-3': {
    reliable: {
      riskTag: 'Thấp',
      tradeOff: 'Giữ chất lượng phục vụ và dòng tiền an toàn, đổi lại tốc độ tăng trưởng chậm.',
    },
    'stock-up': {
      riskTag: 'Trung bình',
      tradeOff: 'Tránh đứt hàng khi nhu cầu tăng, nhưng vốn lưu động bị khóa nhiều trong tồn kho.',
    },
    expand: {
      riskTag: 'Cao',
      tradeOff: 'Mở rộng trần doanh thu nhanh nhất, nhưng dễ hụt mức phục vụ và căng dòng tiền.',
    },
  },
  'chapter-4': {
    liquidity: {
      riskTag: 'Thấp',
      tradeOff: 'Bảo toàn tiền mặt để trả nghĩa vụ đúng hạn, thu hẹp mức tiếp xúc biến động.',
    },
    hedge: {
      riskTag: 'Trung bình',
      tradeOff: 'Tốn phí phòng vệ trước mắt để giới hạn thiệt hại nếu thị trường đảo chiều xấu.',
    },
    recovery: {
      riskTag: 'Cao',
      tradeOff: 'Vay thêm để đón nhịp hồi phục giúp lãi lớn khi thuận lợi, nhưng áp lực nợ tăng mạnh.',
    },
  },
  'chapter-5': {
    organic: {
      riskTag: 'Thấp',
      tradeOff: 'Giữ nguyên quyền sở hữu và không thêm nợ, nhưng tốc độ mở rộng phụ thuộc tiền sẵn có.',
    },
    debt: {
      riskTag: 'Trung bình',
      tradeOff: 'Bổ sung vốn triển khai mà không pha loãng cổ phần, nhưng tăng nghĩa vụ trả nợ.',
    },
    equity: {
      riskTag: 'Trung bình',
      tradeOff: 'Nhận vốn lớn và tăng tốc giá trị doanh nghiệp không cần vay, đổi lại giảm tỷ lệ sở hữu.',
    },
  },
}

function chapterHeadline(state: ChapterRunState, severity: CoachSeverity, profit: number): { headline: string; detail: string } {
  if (severity === 'warning') {
    if (state.chapterId === 'chapter-2' && (state.metrics.runwayPeriods ?? 12) <= 2) {
      return {
        headline: 'Cảnh báo runway ngắn: cần ưu tiên bảo vệ dòng tiền',
        detail: `Tiền mặt hiện còn ${formatVnd(state.cash)} và runway chỉ còn ${state.metrics.runwayPeriods} kỳ. Phương án định phí cao sẽ rủi ro lớn.`,
      }
    }
    if (state.chapterId === 'chapter-4' && (state.metrics.missedObligations ?? 0) > 0) {
      return {
        headline: 'Đã phát sinh nghĩa vụ trễ hạn',
        detail: 'Ưu tiên giữ đệm thanh khoản và giảm rủi ro danh mục trước khi tìm kiếm lợi nhuận.',
      }
    }
    return {
      headline: 'Đệm tiền mặt đang mỏng so với quy mô rủi ro',
      detail: `Tiền mặt còn ${formatVnd(state.cash)}, nợ hiện tại ${formatVnd(state.debt)}. Cân nhắc phương án giữ an toàn vốn trước khi mở rộng.`,
    }
  }

  if (severity === 'caution') {
    if (state.chapterId === 'chapter-3' && (state.metrics.serviceLevelBps ?? 10_000) < 6_500) {
      return {
        headline: 'Mức phục vụ đang giảm: cẩn thận mất khách hàng',
        detail: 'Tăng công suất liên tiếp mà thiếu hàng hoặc quy trình sẽ kéo tụt mức phục vụ dưới ngưỡng an toàn.',
      }
    }
    if (state.chapterId === 'chapter-5' && (state.metrics.ownershipBps ?? 10_000) <= 7_500) {
      return {
        headline: 'Lưu ý ngưỡng sở hữu nhà sáng lập',
        detail: 'Tỷ lệ sở hữu đã tiến gần vùng giới hạn mục tiêu; cân nhắc giữa tự tăng trưởng và vốn vay.',
      }
    }
    return {
      headline: profit < 0 ? 'Lãi tích lũy đang âm: cần siết hiệu quả kỳ này' : 'Vốn vận hành có dấu hiệu thu hẹp',
      detail: `Còn ${state.totalRounds - state.round + 1} kỳ quyết định phía trước; so sánh kỹ định phí và chi phí cơ hội của từng lựa chọn.`,
    }
  }

  return {
    headline: `Tình hình tài chính ổn định bước vào kỳ ${state.round}/${state.totalRounds}`,
    detail: `Tiền mặt đạt ${formatVnd(state.cash)} với lãi vận hành tích lũy ${formatVnd(profit)}. Có thể cân nhắc giữ nhịp hoặc tăng tốc có kiểm soát.`,
  }
}

/** Offline deterministic pre-decision analysis using only player-visible state. */
export function analyzeChapterDecision(state: ChapterRunState): ChapterCoachBrief {
  const startingCash = Math.max(1, state.startingCash)
  const cashRatio = state.cash / startingCash
  const profit = cumulativeProfit(state)

  const hasWarningSignal =
    cashRatio < 0.35
    || state.debt > state.cash
    || (state.chapterId === 'chapter-2' && (state.metrics.runwayPeriods ?? 12) <= 2)
    || (state.chapterId === 'chapter-4' && (state.metrics.missedObligations ?? 0) > 0)

  const hasCautionSignal =
    cashRatio < 0.65
    || profit < 0
    || (state.chapterId === 'chapter-3' && (state.metrics.serviceLevelBps ?? 10_000) < 6_500)
    || (state.chapterId === 'chapter-4' && (state.metrics.riskBps ?? 0) >= 7_000)
    || (state.chapterId === 'chapter-5' && (state.metrics.ownershipBps ?? 10_000) <= 7_500)

  const severity: CoachSeverity = hasWarningSignal ? 'warning' : hasCautionSignal ? 'caution' : 'positive'
  const { headline, detail } = chapterHeadline(state, severity, profit)
  const catalog = OPTION_CATALOG[state.chapterId] ?? {}

  const optionHints: Record<string, OptionCoachHint> = {}
  for (const option of state.options) {
    const base = catalog[option.id] ?? {
      riskTag: 'Trung bình' as const,
      tradeOff: 'Cân bằng giữa dòng tiền hiện tại và kết quả các kỳ còn lại.',
    }
    const extraNote = severity === 'warning' && base.riskTag === 'Cao'
      ? ' (Rủi ro cao khi tiền mặt đang mỏng)'
      : ''
    optionHints[option.id] = {
      riskTag: base.riskTag,
      tradeOff: `${base.tradeOff}${extraNote}`,
    }
  }

  return { severity, headline, detail, optionHints }
}

/** Offline deterministic post-chapter strategy review using completed history only. */
export function summarizeChapterStrategy(state: ChapterRunState): ChapterStrategyReview {
  const catalog = OPTION_CATALOG[state.chapterId] ?? {}
  let lowCount = 0
  let highCount = 0

  for (const record of state.history) {
    const risk = catalog[record.decisionId]?.riskTag
    if (risk === 'Thấp') lowCount++
    else if (risk === 'Cao') highCount++
  }

  const styleLabel = highCount >= 2
    ? 'Mở rộng quyết liệt'
    : lowCount >= 3
      ? 'Thận trọng & bảo toàn thanh khoản'
      : 'Cân bằng linh hoạt'

  const profit = cumulativeProfit(state)
  const sortedByProfit = [...state.history].sort((a, b) => a.operatingProfit - b.operatingProfit)
  const worst = sortedByProfit[0]
  const best = sortedByProfit.at(-1)

  const turningPoint = state.history.length === 0
    ? 'Chưa có dữ liệu kỳ đã chơi.'
    : worst && worst.operatingProfit < 0
      ? `Kỳ bước ngoặt là kỳ ${worst.round} (${worst.decisionTitle}) với mức lỗ ${formatVnd(Math.abs(worst.operatingProfit))}.`
      : best
        ? `Kỳ hiệu quả nhất là kỳ ${best.round} (${best.decisionTitle}) đạt lãi ${formatVnd(best.operatingProfit)}.`
        : 'Các kỳ duy trì kết quả ổn định.'

  const summary = state.outcome === 'won'
    ? `Phong cách "${styleLabel}" đã đáp ứng mục tiêu chương với tiền mặt cuối ${formatVnd(state.cash)} và lãi ròng vận hành ${formatVnd(profit)}.`
    : state.outcome === 'insolvent'
      ? `Phong cách "${styleLabel}" khiến dòng tiền cạn kiệt trước nghĩa vụ nợ (${formatVnd(state.debt)}).`
      : `Kết thúc ${state.history.length} kỳ với lãi tích lũy ${formatVnd(profit)}, chưa đạt trọn vẹn ngưỡng mục tiêu của chương.`

  const nextRunTip = state.outcome === 'won'
    ? 'Thử một lượt mới để kiểm chứng chiến lược trước diễn biến thị trường khác.'
    : highCount >= 2
      ? 'Ở lượt mới, thử ưu tiên giữ đệm tiền mặt ở các kỳ đầu trước khi tăng định phí hoặc dùng đòn bẩy.'
      : 'Ở lượt mới, tận dụng các kỳ nhu cầu thuận lợi để nâng biên đóng góp và cải thiện lãi tích lũy.'

  return { styleLabel, summary, turningPoint, nextRunTip }
}
