import { hashSeed, random } from '../random.ts'
import { generateGameSeed } from '../seed.ts'
import { analyzeCoffeeState } from './coach.ts'
import { COFFEE_MODELS, COFFEE_SEASONS, COFFEE_TILES, COFFEE_WIN_GOALS } from './data.ts'
import type {
  CoffeeAction,
  CoffeeEncounter,
  CoffeeEncounterChoice,
  CoffeeLedgerEntry,
  CoffeeRunState,
  EncounterFact,
  MonthlyPnlReport,
} from './types.ts'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`
const shortM = (value: number) => {
  const m = value / 1_000_000
  return `${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '')}M`
}

export function computeNetCash(state: Pick<CoffeeRunState, 'cash' | 'savings' | 'debt'>): number {
  return state.cash + state.savings - state.debt
}

export function computeProjectedMonthPnl(state: CoffeeRunState) {
  const season = COFFEE_SEASONS[clamp(state.month - 1, 0, COFFEE_SEASONS.length - 1)]
  const ratingFactor = clamp(0.70 + (state.rating - 3.0) * 0.25, 0.50, 1.30)
  const mktMult = clamp(1 + state.marketingBoostPct / 100, 0.70, 1.80)
  const rawDemand = Math.round(state.baseDemandCups * season.demandMultiplier * ratingFactor * mktMult)
  const demandCups = Math.max(0, Math.min(rawDemand, state.maxCapacityCups))
  const cupsSold = Math.min(demandCups, Math.max(0, state.stockCups))
  const missedCups = Math.max(0, demandCups - cupsSold)
  const revenue = cupsSold * state.avgTicket
  const variableCost = cupsSold * state.cogsPerCup
  const fixedCost = state.fixedCost
  const loanInterest = Math.round(state.debt * 0.02)
  const savingsInterest = Math.round(state.savings * 0.008)
  const projectedProfit = revenue + savingsInterest - fixedCost - variableCost - loanInterest

  return {
    seasonLabel: season.label,
    demandCups,
    cupsSold,
    missedCups,
    revenue,
    fixedCost,
    variableCost,
    loanInterest,
    savingsInterest,
    projectedProfit,
    isBreakEven: projectedProfit >= 0,
  }
}

function addFeed(state: Pick<CoffeeRunState, 'feed'>, msg: string): string[] {
  return [msg, ...state.feed].slice(0, 14)
}

function appendLedger(
  before: CoffeeRunState,
  after: CoffeeRunState,
  meta: {
    tileName: string
    kind: CoffeeLedgerEntry['kind']
    title: string
    decision: string
    note: string
  },
): CoffeeRunState {
  const prevLedger = after.ledger ?? before.ledger ?? []
  const seq = (prevLedger[0]?.seq ?? 0) + 1
  const cashDelta = after.cash - before.cash
  const obl = after.pendingObligations ?? 0
  const entry: CoffeeLedgerEntry = {
    seq,
    month: after.month,
    tileName: meta.tileName,
    kind: meta.kind,
    title: meta.title,
    decision: meta.decision,
    cashBefore: before.cash,
    cashAfter: after.cash,
    cashDelta,
    debtAfter: after.debt,
    netCashAfter: computeNetCash(after) - obl,
    obligationAfter: obl,
    note: meta.note,
  }
  return {
    ...after,
    ledger: [entry, ...prevLedger].slice(0, 40),
  }
}

function buildCoffeeFacts(state: CoffeeRunState, extra: EncounterFact[] = []): EncounterFact[] {
  const pnl = computeProjectedMonthPnl(state)
  const pendingObl = state.pendingObligations ?? 0
  const base: EncounterFact[] = [
    {
      label: 'Tiền mặt hiện có',
      value: shortM(state.cash),
      tone: state.cash < 5_000_000 ? 'negative' : 'positive',
    },
    {
      label: `Kho / Khách T${state.month}`,
      value: `${state.stockCups.toLocaleString('vi-VN')} / ${pnl.demandCups.toLocaleString('vi-VN')} ly`,
      tone: state.stockCups < pnl.demandCups ? 'negative' : 'positive',
    },
    {
      label: `Lãi dự kiến T${state.month}`,
      value: `${pnl.projectedProfit >= 0 ? '+' : ''}${shortM(pnl.projectedProfit)}`,
      tone: pnl.projectedProfit >= 0 ? 'positive' : 'negative',
    },
    pendingObl > 0
      ? {
          label: 'Nghĩa vụ chốt tháng',
          value: `−${shortM(pendingObl)}`,
          tone: 'negative',
        }
      : {
          label: 'Đánh giá · Giá ly',
          value: `${state.rating.toFixed(1)}★ · ${Math.round(state.avgTicket / 1000)}k`,
          tone: 'neutral',
        },
  ]
  return [...base, ...extra]
}

function enrichChoices(
  state: CoffeeRunState,
  rawChoices: CoffeeEncounterChoice[],
): CoffeeEncounterChoice[] {
  const curObl = state.pendingObligations ?? 0
  return rawChoices.map(ch => {
    const chips: string[] = [...(ch.impactChips ?? [])]
    if (ch.cost && ch.cost > 0) {
      const cashLeft = Math.max(0, state.cash - ch.cost)
      chips.push(`Tiền còn ${shortM(cashLeft)}`)
    } else if (ch.gain && ch.gain > 0) {
      chips.push(`Tiền lên ${shortM(state.cash + ch.gain)}`)
    }
    if (ch.obligation && ch.obligation > 0) {
      chips.push(`Chốt tháng −${shortM(curObl + ch.obligation)}`)
    }
    return { ...ch, impactChips: chips }
  })
}

export function createCoffeeRun(
  seed = '',
  carryover?: { startingCash?: number; initialDebt?: number },
): CoffeeRunState {
  const internalSeed = seed.trim() || generateGameSeed()
  const startingCash = Number.isFinite(carryover?.startingCash) ? Math.max(0, Math.round(carryover!.startingCash!)) : 90_000_000
  const initialDebt = Number.isFinite(carryover?.initialDebt) ? Math.max(0, Math.round(carryover!.initialDebt!)) : 0

  return {
    schemaVersion: 1,
    chapterId: 'chapter-2',
    seed: internalSeed,
    rng: hashSeed(internalSeed),
    month: 1,
    totalMonths: COFFEE_WIN_GOALS.totalMonths,
    turnsInMonth: 0,
    phase: 'setup',
    position: 0,
    lastDice: null,
    startingCash,
    initialDebt,
    cash: startingCash,
    savings: 0,
    debt: initialDebt,
    pendingObligations: 0,
    modelId: null,
    modelName: '',
    baseDemandCups: 0,
    avgTicket: 0,
    fixedCost: 0,
    cogsPerCup: 0,
    maxCapacityCups: 0,
    rating: 3.8,
    stockCups: 0,
    marketingBoostPct: 0,
    upgradeLevel: 0,
    staffLevel: 0,
    pendingEncounter: null,
    lastMonthReport: null,
    reports: [],
    feed: ['Chọn mô hình quán cà phê để khai trương Tháng 1/6.'],
    ledger: [],
    outcome: null,
    stars: 0,
    rankTitle: '',
  }
}

function buildTileEncounter(state: CoffeeRunState, tileId: number, rollRand: number): CoffeeEncounter {
  const tile = COFFEE_TILES[tileId] ?? COFFEE_TILES[0]
  const id = `enc-m${state.month}-t${tileId}-${state.turnsInMonth}`
  const pnl = computeProjectedMonthPnl(state)
  const shortage = Math.max(0, pnl.demandCups - state.stockCups)

  switch (tile.kind) {
    case 'supply': {
      const extraFacts: EncounterFact[] = shortage > 0
        ? [{ label: 'Thiếu hụt dự kiến', value: `Thiếu ${shortage} ly`, tone: 'negative' }]
        : [{ label: 'Dự trữ sau tháng', value: `Còn ${state.stockCups - pnl.demandCups} ly`, tone: 'positive' }]
      if (rollRand < 0.35) {
        return {
          id,
          tileId,
          kind: tile.kind,
          title: 'Nhà Rang Xay Xả Kho Cuối Tuần (−20%)',
          description: `Lô hạt mới chất lượng cao được chiết khấu sâu trong hôm nay. Kho hiện còn ${state.stockCups.toLocaleString('vi-VN')} ly.`,
          facts: buildCoffeeFacts(state, extraFacts),
          choices: enrichChoices(state, [
            { id: 'sup_promo_bulk', label: 'Chốt Lô Sỉ Ưu Đãi (+1.200 ly · −5.5M)', detail: 'Giá vốn chỉ ~4.580đ/ly thay vì 6.000đ/ly.', cost: 5_500_000, impactChips: ['+1.200 ly kho', 'Rẻ hơn 24%'] },
            { id: 'sup_promo_mid', label: 'Nhập Vừa Đủ Dùng (+650 ly · −3.2M)', detail: 'Giữ tiền mặt linh hoạt cho biến cố cuối tháng.', cost: 3_200_000, impactChips: ['+650 ly kho'] },
            { id: 'skip', label: 'Kho vẫn đủ, không nhập thêm', detail: 'Giữ 100% tiền mặt hiện có.', impactChips: ['Không tốn phí'] },
          ]),
        }
      }
      return {
        id,
        tileId,
        kind: tile.kind,
        title: tile.name,
        description: `Kho hiện còn ${state.stockCups.toLocaleString('vi-VN')} ly so với nhu cầu ${pnl.demandCups.toLocaleString('vi-VN')} ly tháng này.`,
        facts: buildCoffeeFacts(state, extraFacts),
        choices: enrichChoices(state, [
          { id: 'pack_bulk', label: 'Nhập gói Sỉ Tiết Kiệm (+1.100 ly · −6.5M)', detail: 'Chi 6.500.000 VND · Tiết kiệm ~15%/ly.', cost: 6_500_000, impactChips: ['+1.100 ly kho'] },
          { id: 'pack_small', label: 'Nhập gói Tiêu Chuẩn (+600 ly · −4M)', detail: 'Chi 4.000.000 VND tiền mặt.', cost: 4_000_000, impactChips: ['+600 ly kho'] },
          { id: 'skip', label: 'Kho vẫn đủ, đi tiếp', detail: 'Không tốn tiền mặt lúc này.', impactChips: ['0đ chi phí'] },
        ]),
      }
    }

    case 'upgrade': {
      const estLift = Math.round(pnl.demandCups * 3_000)
      return {
        id,
        tileId,
        kind: tile.kind,
        title: tile.name,
        description: `Mỗi +1.000đ giá bán mang về thêm khoảng ${shortM(pnl.demandCups * 1_000)} doanh thu/tháng tại mức khách hiện tại.`,
        facts: buildCoffeeFacts(state, [
          { label: 'Công suất tối đa', value: `${state.maxCapacityCups.toLocaleString('vi-VN')} ly/tháng`, tone: 'neutral' },
          { label: 'Tăng doanh thu ước tính', value: `+${shortM(estLift)}/tháng`, tone: 'positive' },
        ]),
        choices: enrichChoices(state, [
          { id: 'upgrade_pro', label: `Đầu tư ${tile.shortName} Toàn Diện (−10M)`, detail: '+3.000đ/ly · +250 ly công suất · +0,2★.', cost: 10_000_000, impactChips: ['+3k/ly', '+250 công suất', '+0,2★'] },
          { id: 'upgrade_light', label: 'Chỉnh trang nhẹ quầy (−3.5M)', detail: '+1.000đ/ly · +100 ly công suất · +0,1★.', cost: 3_500_000, impactChips: ['+1k/ly', '+100 công suất', '+0,1★'] },
          { id: 'upgrade_lease', label: 'Thuê trả chậm cuối tháng (−3M + 5M)', detail: 'Trả 3M ngay + 5M tại Xuất Phát · +2k/ly · +180 công suất.', cost: 3_000_000, obligation: 5_000_000, impactChips: ['+2k/ly', '+180 công suất', '+0,15★'] },
          { id: 'skip', label: 'Để tháng sau, giữ tiền mặt', detail: 'Không phát sinh chi phí.', impactChips: ['Giữ vốn lưu động'] },
        ]),
      }
    }

    case 'marketing': {
      if (rollRand < 0.4) {
        return {
          id,
          tileId,
          kind: tile.kind,
          title: 'KOL Địa Phương Đề Nghị Review Quán',
          description: 'Một kênh ẩm thực khu vực nhận quay video ngắn thu hút khách mới trong tháng này.',
          facts: buildCoffeeFacts(state, [
            { label: 'Lượng khách hiện tại', value: `${pnl.demandCups} ly`, tone: 'neutral' },
          ]),
          choices: enrichChoices(state, [
            { id: 'mkt_kol', label: 'Tài trợ gói Video Viral (−5M)', detail: '+22% lượng khách tháng này · +0,15★ uy tín.', cost: 5_000_000, impactChips: ['+22% khách', '+0,15★'] },
            { id: 'mkt_kol_defer', label: 'Hợp tác chia 2 đợt (−2M + 2.5M)', detail: 'Trả 2M quay trước + 2.5M chốt tháng · +15% khách.', cost: 2_000_000, obligation: 2_500_000, impactChips: ['+15% khách', 'Hoãn 2.5M'] },
            { id: 'skip', label: 'Tập trung khách quen quanh khu', detail: 'Không tốn chi phí quảng cáo.', impactChips: ['0đ ngân sách'] },
          ]),
        }
      }
      return {
        id,
        tileId,
        kind: tile.kind,
        title: tile.name,
        description: 'Đẩy truyền thông kéo thêm khách mới ghé quán ngay trong tháng này.',
        facts: buildCoffeeFacts(state),
        choices: enrichChoices(state, [
          { id: 'mkt_big', label: 'Chiến dịch Combo + Review (−6M)', detail: '+18% lượng khách tháng này.', cost: 6_000_000, impactChips: ['+18% khách'] },
          { id: 'mkt_small', label: 'Phát voucher khu vực (−3M)', detail: '+9% lượng khách tháng này.', cost: 3_000_000, impactChips: ['+9% khách'] },
          { id: 'skip', label: 'Giữ khách tự nhiên', detail: 'Không chi thêm ngân sách marketing.', impactChips: ['0đ ngân sách'] },
        ]),
      }
    }

    case 'staff': {
      if (rollRand < 0.35) {
        return {
          id,
          tileId,
          kind: tile.kind,
          title: 'Barista Chính Xin Nghỉ Đột Xuất',
          description: 'Ca sáng cuối tuần thiếu người pha chế. Chọn phương án xoay ca để giữ công suất.',
          facts: buildCoffeeFacts(state, [
            { label: 'Công suất hiện tại', value: `${state.maxCapacityCups} ly`, tone: 'neutral' },
          ]),
          choices: enrichChoices(state, [
            { id: 'staff_temp_hire', label: 'Thuê Barista thay ca chuyên nghiệp (−4.5M)', detail: 'Giữ đủ công suất, +100 ly phục vụ & +0,1★.', cost: 4_500_000, impactChips: ['+100 công suất', '+0,1★'] },
            { id: 'staff_split_hire', label: 'Thuê thời vụ trả lương chốt tháng (−1.5M + 3.5M)', detail: 'Trả 1.5M trước + 3.5M tại Xuất Phát · giữ nguyên lịch ca.', cost: 1_500_000, obligation: 3_500_000, impactChips: ['Giữ nguyên ca', 'Hoãn 3.5M'] },
            { id: 'skip', label: 'Tự gồng ca không thuê thêm (0đ)', detail: 'Quá tải giờ cao điểm: −120 ly công suất tạm & −0,15★.', impactChips: ['−120 công suất', '−0,15★'] },
          ]),
        }
      }
      return {
        id,
        tileId,
        kind: tile.kind,
        title: tile.name,
        description: 'Nhân viên pha chế nhanh nhẹn giúp khách hài lòng hơn và phục vụ tốt giờ cao điểm.',
        facts: buildCoffeeFacts(state),
        choices: enrichChoices(state, [
          { id: 'staff_train', label: 'Đào tạo Barista chuyên sâu (−5M)', detail: '+0,3★ đánh giá · +200 ly công suất phục vụ.', cost: 5_000_000, impactChips: ['+0,3★', '+200 công suất'] },
          { id: 'staff_bonus', label: 'Thưởng động viên cuối tuần (−2M)', detail: '+0,15★ đánh giá quán.', cost: 2_000_000, impactChips: ['+0,15★'] },
          { id: 'skip', label: 'Họp nhanh đầu ca (0đ)', detail: '+0,05★ giữ tinh thần.', impactChips: ['+0,05★'] },
        ]),
      }
    }

    case 'trend': {
      if (rollRand < 0.25) {
        return {
          id,
          tileId,
          kind: tile.kind,
          title: 'Đơn Nhóm Văn Phòng Quanh Khu',
          description: 'Một công ty gần quán đặt đơn giao 120 ly cà phê sáng với giá ưu đãi.',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'accept_group', label: 'Nhận đơn giao ngay (−120 ly kho · +6M)', detail: 'Thu ngay +6.000.000 VND tiền mặt · +0,1★.', gain: 6_000_000, impactChips: ['+6M tiền mặt', '−120 ly kho', '+0,1★'] },
            { id: 'small_group', label: 'Nhận đơn nhỏ (−50 ly kho · +2.6M)', detail: 'Thu +2.600.000 VND tiền mặt.', gain: 2_600_000, impactChips: ['+2.6M tiền mặt', '−50 ly kho'] },
            { id: 'skip', label: 'Từ chối để giữ kho bán tại quán', detail: 'Không trừ nguyên liệu.', impactChips: ['Giữ nguyên kho'] },
          ]),
        }
      }
      if (rollRand < 0.50) {
        return {
          id,
          tileId,
          kind: tile.kind,
          title: 'Trend Đồ Uống Mới Đang Hot',
          description: 'Cà phê muối / matcha đang lên xu hướng! Nhanh tay đưa vào menu sẽ tăng giá bán.',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'trend_launch', label: 'Ra mắt món Trend bài bản (−5M)', detail: '+15% khách tháng này · +2.000đ giá ly trung bình.', cost: 5_000_000, impactChips: ['+15% khách', '+2k/ly'] },
            { id: 'trend_trial', label: 'Bán thử nghiệm giới hạn (−2.5M)', detail: '+8% khách tháng này · +1.000đ giá ly.', cost: 2_500_000, impactChips: ['+8% khách', '+1k/ly'] },
            { id: 'skip', label: 'Giữ menu truyền thống', detail: 'An toàn vốn lưu động.', impactChips: ['Giữ nguyên vốn'] },
          ]),
        }
      }
      if (rollRand < 0.75) {
        return {
          id,
          tileId,
          kind: tile.kind,
          title: 'Workshop Pha Chế Cuối Tuần',
          description: 'Tổ chức buổi trải nghiệm pha Pour-over giúp hút khách mới và tăng điểm uy tín.',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'trend_workshop', label: 'Tự tổ chức Workshop (−4M)', detail: '+16% khách tháng này · +0,25★ uy tín quán.', cost: 4_000_000, impactChips: ['+16% khách', '+0,25★'] },
            { id: 'trend_workshop_sponsor', label: 'Hợp tác cùng cộng đồng địa phương (0đ)', detail: '+6% khách tháng này · +0,1★.', impactChips: ['+6% khách', '+0,1★'] },
            { id: 'skip', label: 'Không tổ chức để bán ổn định', detail: 'Giữ nguyên nhịp quán.', impactChips: ['Giữ nguyên nhịp'] },
          ]),
        }
      }
      return {
        id,
        tileId,
        kind: tile.kind,
        title: 'Combo Sáng Bánh Mì + Cà Phê',
        description: 'Tiệm bánh bên cạnh đề nghị ghép combo sáng tăng giá trị mỗi hóa đơn khách ghé.',
        facts: buildCoffeeFacts(state),
        choices: enrichChoices(state, [
          { id: 'trend_combo', label: 'Nhập bánh bán cùng cà phê (−4.5M)', detail: '+14% khách tháng này · +2.000đ/đơn.', cost: 4_500_000, impactChips: ['+14% khách', '+2k/ly'] },
          { id: 'trend_combo_defer', label: 'Ký gửi trả tiền bánh cuối tháng (0đ + 5M)', detail: 'Không tốn tiền ngay · chốt tháng trả 5M · +12% khách & +1k/ly.', obligation: 5_000_000, impactChips: ['+12% khách', '+1k/ly'] },
          { id: 'skip', label: 'Chỉ tập trung bán nước uống', detail: 'Không phát sinh chi phí.', impactChips: ['Giữ nguyên đơn'] },
        ]),
      }
    }

    case 'tax': {
      return {
        id,
        tileId,
        kind: tile.kind,
        title: 'Thuế & Phí Vận Hành Định Kỳ',
        description: 'Đến hạn đóng thuế hộ kinh doanh & phí vệ sinh môi trường. Có thể đóng ngay, chia kỳ hoặc hoãn về Xuất Phát.',
        facts: buildCoffeeFacts(state, [
          { label: 'Mức đóng ngay', value: '3.5M (+0,05★)', tone: 'positive' },
          { label: 'Mức hoãn toàn bộ', value: '4.2M tại Xuất Phát', tone: 'negative' },
        ]),
        choices: enrichChoices(state, [
          { id: 'pay_tax', label: 'Hoàn tất thuế ngay (−3.5M)', detail: 'Sạch nghĩa vụ tháng & thưởng +0,05★ uy tín.', cost: 3_500_000, impactChips: ['+0,05★', 'Không nợ thuế'] },
          { id: 'tax_split', label: 'Đóng trước 1.5M · Hoãn 2.5M cuối tháng', detail: 'Tổng chi 4M, giữ lại 2M tiền mặt xoay vòng.', cost: 1_500_000, obligation: 2_500_000, impactChips: ['Giữ +2M mặt', 'Tổng 4M'] },
          { id: 'tax_defer', label: 'Gia hạn nộp toàn bộ cuối tháng (0đ + 4.2M)', detail: 'Chịu phí chậm nộp +700k tại Xuất Phát & −0,05★.', obligation: 4_200_000, impactChips: ['0đ lúc này', '−0,05★'] },
        ]),
      }
    }

    case 'bank': {
      const curObl = state.pendingObligations ?? 0
      const rawBankChoices: CoffeeEncounterChoice[] = [
        { id: 'bank_save', label: 'Gửi Quỹ dự phòng +15M', detail: 'Sinh lãi 0,8%/tháng, rút lúc nào cũng được.', cost: 15_000_000, impactChips: ['Quỹ +15M', '+120k lãi/tháng'] },
        { id: 'bank_loan', label: 'Vay vốn lưu động +20M', detail: 'Lãi suất 2%/tháng, giải ngân ngay.', gain: 20_000_000, impactChips: ['Nợ +20M', 'Lãi −400k/tháng'] },
      ]
      if (state.debt > 0) {
        const repayAmt = Math.min(state.debt, 15_000_000)
        rawBankChoices.push({
          id: 'bank_repay',
          label: `Trả bớt ${shortM(repayAmt)} nợ vay`,
          detail: 'Giảm gánh nặng lãi vay 2%/tháng.',
          cost: repayAmt,
          impactChips: [`Nợ −${shortM(repayAmt)}`],
        })
      }
      if (curObl > 0) {
        rawBankChoices.push({
          id: 'bank_clear_obl',
          label: `Tất toán sớm nghĩa vụ (${shortM(curObl)})`,
          detail: 'Xóa sạch khoản hoãn trả trước khi qua Xuất Phát.',
          cost: curObl,
          impactChips: ['Xóa nghĩa vụ'],
        })
      }
      rawBankChoices.push({ id: 'skip', label: 'Không giao dịch, đi tiếp', detail: 'Quay lại tung xúc xắc.', impactChips: ['Giữ nguyên'] })
      return {
        id,
        tileId,
        kind: tile.kind,
        title: 'Ngân Hàng · Hỗ Trợ Quán F&B',
        description: `Tiền mặt: ${vnd(state.cash)} · Quỹ dự phòng: ${vnd(state.savings)} · Nợ vay: ${vnd(state.debt)}.`,
        facts: buildCoffeeFacts(state, [
          { label: 'Quỹ dự phòng (0,8%)', value: shortM(state.savings), tone: 'positive' },
          { label: 'Nợ vay (2%/tháng)', value: shortM(state.debt), tone: state.debt > 0 ? 'negative' : 'neutral' },
        ]),
        choices: enrichChoices(state, rawBankChoices),
      }
    }

    case 'event':
    default: {
      if (rollRand < 0.16) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Hỏng Máy Xay Giữa Giờ Cao Điểm',
          description: 'Máy xay hạt kẹt trục đúng lúc khách xếp hàng. Xử lý nhanh kẻo mất đánh giá ★!',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'fix_fast', label: 'Gọi thợ sửa lấy liền (−4.5M)', detail: 'Quán hoạt động lại ngay, giữ vững điểm ★.', cost: 4_500_000, impactChips: ['Giữ nguyên ★'] },
            { id: 'fix_rent', label: 'Thuê máy thay tạm (−1M + 4M cuối tháng)', detail: 'Giữ ca bán, trả thêm 4M tại Xuất Phát · −0,05★.', cost: 1_000_000, obligation: 4_000_000, impactChips: ['−0,05★'] },
            { id: 'delay_fix', label: 'Tự xử lý tạm (0đ)', detail: 'Khách đợi lâu: −0,25★ đánh giá quán.', impactChips: ['−0,25★'] },
          ]),
        }
      }
      if (rollRand < 0.32) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Khách Review Khen Quán Quá Ngon',
          description: 'Một bài chia sẻ khen ly cà phê đậm vị và không gian sạch sẽ đang được nhiều người xem.',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'thank_voucher', label: 'Tặng kèm bánh nhỏ tri ân (−2M)', detail: '+0,3★ đánh giá & +12% khách tháng này.', cost: 2_000_000, impactChips: ['+0,3★', '+12% khách'] },
            { id: 'thank_free', label: 'Gửi lời cảm ơn chân thành (0đ)', detail: '+0,15★ đánh giá quán.', impactChips: ['+0,15★'] },
          ]),
        }
      }
      if (rollRand < 0.48) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Đối Thủ Mới Khai Trương Gần Đó',
          description: 'Một quán mới mở cách 200m giảm giá 30% tuần đầu để kéo khách.',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'defend_combo', label: 'Tung ưu đãi giữ khách quen (−3.5M)', detail: 'Giữ nguyên lượng khách & +0,1★.', cost: 3_500_000, impactChips: ['+0,1★', 'Giữ lượng khách'] },
            { id: 'defend_defer', label: 'Phát thẻ tích điểm trả thưởng cuối tháng (0đ + 4M)', detail: 'Trả 4M khuyến mãi tại Xuất Phát · +8% khách tháng.', obligation: 4_000_000, impactChips: ['+8% khách'] },
            { id: 'hold_firm', label: 'Giữ nguyên giá, tập trung chất lượng (0đ)', detail: 'Mất nhẹ −8% khách tháng này.', impactChips: ['−8% khách'] },
          ]),
        }
      }
      if (rollRand < 0.64) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Mất Điện Cục Bộ Khu Phố',
          description: 'Khu vực quán bị cắt điện bảo trì 5 tiếng vào buổi chiều nắng nóng.',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'ev_generator', label: 'Thuê máy phát điện dự phòng (−3.5M)', detail: 'Giữ trọn 100% khách & +0,1★ chuyên nghiệp.', cost: 3_500_000, impactChips: ['+0,1★', 'Giữ trọn khách'] },
            { id: 'ev_coldbrew', label: 'Đẩy bán Cold Brew đóng chai (0đ)', detail: 'Giữ được phần lớn khách, chỉ giảm nhẹ −5% khách tháng.', impactChips: ['−5% khách'] },
            { id: 'ev_close_early', label: 'Tạm đóng cửa nửa ngày (0đ)', detail: 'Khách quen hụt hẫng: −0,2★ & −12% khách tháng.', impactChips: ['−0,2★', '−12% khách'] },
          ]),
        }
      }
      if (rollRand < 0.80) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Giá Hạt Cà Phê Tăng Đột Biến',
          description: 'Nguồn cung cà phê tăng giá 15%. Bạn có thể chốt sớm lô dự trữ trước khi giá tăng thêm.',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'ev_lock_beans', label: 'Chốt giá sỉ giữ hàng (−4M · +300 ly)', detail: 'Nhập ngay +300 ly kho với giá ổn định.', cost: 4_000_000, impactChips: ['+300 ly kho'] },
            { id: 'ev_defer_beans', label: 'Ký nhận +250 ly · Trả cuối tháng (0đ + 4.5M)', detail: 'Giữ tiền mặt ngay lúc này, thanh toán 4.5M tại Xuất Phát.', obligation: 4_500_000, impactChips: ['+250 ly kho'] },
            { id: 'ev_trim_menu', label: 'Tạm cắt món tốn nhiều hạt (0đ)', detail: 'Bảo toàn kho hiện có nhưng −6% khách tháng.', impactChips: ['−6% khách'] },
          ]),
        }
      }
      if (rollRand < 0.90) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Kiểm Tra Vệ Sinh An Toàn Thực Phẩm',
          description: 'Đoàn kiểm tra liên ngành ghé rà soát hồ sơ bảo quản và vệ sinh khu pha chế.',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'ev_audit_prep', label: 'Tổng vệ sinh & hoàn thiện hồ sơ chuẩn (−3M)', detail: 'Đạt chuẩn xuất sắc: +0,2★ đánh giá quán.', cost: 3_000_000, impactChips: ['+0,2★'] },
            { id: 'ev_audit_fine', label: 'Thiếu giấy tờ, chấp nhận biên bản cuối tháng (0đ + 3.8M)', detail: 'Không tốn tiền ngay nhưng phạt 3.8M tại Xuất Phát & −0,15★.', obligation: 3_800_000, impactChips: ['−0,15★'] },
          ]),
        }
      }
      return {
        id,
        tileId,
        kind: 'event',
        title: 'App Giao Đồ Ăn Đòi Tăng Chiết Khấu',
        description: 'Nền tảng giao hàng đề xuất gói hiển thị ưu tiên nhưng tăng phí dịch vụ.',
        facts: buildCoffeeFacts(state),
        choices: enrichChoices(state, [
          { id: 'ev_app_promo', label: 'Bật gói hiển thị đẩy đơn Online (−3M)', detail: '+14% lượng khách đặt tháng này.', cost: 3_000_000, impactChips: ['+14% khách'] },
          { id: 'ev_app_own_ship', label: 'Chuyển khách đặt trực tiếp qua Zalo (0đ)', detail: '+1.000đ giá thực thu/ly nhưng −4% lượng khách tháng.', impactChips: ['+1k/ly', '−4% khách'] },
          { id: 'ev_app_drop', label: 'Giữ nguyên không chạy gói đẩy đơn (0đ)', detail: 'Hiển thị giảm: −10% khách tháng này.', impactChips: ['−10% khách'] },
        ]),
      }
    }
  }
}

function settleCompletedMonth(state: CoffeeRunState, nextPos: number, dice: number, nextRng: number): CoffeeRunState {
  const pnl = computeProjectedMonthPnl(state)
  const obligationsPaid = state.pendingObligations ?? 0
  const netProfit = pnl.projectedProfit
  let nextCash = state.cash + netProfit - obligationsPaid
  let nextSavings = state.savings
  let nextDebt = state.debt
  let nextRating = clamp(
    pnl.missedCups > 0 ? Number((state.rating - 0.25).toFixed(2)) : Number((state.rating + 0.05).toFixed(2)),
    1.0,
    5.0,
  )
  const nextStock = Math.max(0, state.stockCups - pnl.cupsSold)

  if (nextCash < 0 && nextSavings > 0) {
    const draw = Math.min(nextSavings, -nextCash)
    nextSavings -= draw
    nextCash += draw
  }
  if (nextCash < 0) {
    const shortfall = -nextCash
    nextCash = 0
    nextDebt += shortfall
  }

  const netCashAfter = nextCash + nextSavings - nextDebt
  const isBankrupt = netCashAfter < -50_000_000
  if (isBankrupt) nextRating = Math.max(1.0, nextRating)

  const advisorNote = pnl.missedCups > 0
    ? `Thiếu kho làm lỡ mất ${pnl.missedCups.toLocaleString('vi-VN')} ly khách mua và giảm 0,25★. Nhớ nhập kho trước khi hết tháng!`
    : netProfit >= 0
      ? `Vượt Điểm Hòa Vốn Tháng ${state.month}! Lãi ròng +${netProfit.toLocaleString('vi-VN')} VND giúp tiền mặt dày thêm.`
      : `Tháng ${state.month} tạm lỗ ${Math.abs(netProfit).toLocaleString('vi-VN')} VND. Tăng giá trị ly hoặc kéo thêm khách ở tháng tới.`

  const report: MonthlyPnlReport = {
    month: state.month,
    seasonLabel: pnl.seasonLabel,
    demandCups: pnl.demandCups,
    cupsSold: pnl.cupsSold,
    missedCups: pnl.missedCups,
    revenue: pnl.revenue,
    fixedCost: pnl.fixedCost,
    variableCost: pnl.variableCost,
    loanInterest: pnl.loanInterest,
    savingsInterest: pnl.savingsInterest,
    obligationsPaid,
    netProfit,
    cashAfter: nextCash,
    ratingAfter: nextRating,
    stockAfter: nextStock,
    advisorNote,
  }

  const nextState: CoffeeRunState = {
    ...state,
    rng: nextRng,
    position: nextPos,
    lastDice: dice,
    turnsInMonth: state.turnsInMonth + 1,
    cash: nextCash,
    savings: nextSavings,
    debt: nextDebt,
    pendingObligations: 0,
    rating: nextRating,
    stockCups: nextStock,
    marketingBoostPct: 0,
    pendingEncounter: null,
    lastMonthReport: report,
    reports: [...state.reports, report],
    phase: 'month_report',
    outcome: isBankrupt ? 'bankrupt' : state.outcome,
    feed: addFeed(
      state,
      `Qua ô Xuất Phát · Chốt Tháng ${state.month}: ${netProfit >= 0 ? 'Lãi' : 'Lỗ'} ${shortM(Math.abs(netProfit))}${obligationsPaid > 0 ? ` · Trả nghĩa vụ −${shortM(obligationsPaid)}` : ''}.`,
    ),
  }

  return appendLedger(state, nextState, {
    tileName: 'Xuất Phát',
    kind: 'month_close',
    title: `Chốt Sổ Tháng ${state.month}`,
    decision: `Bán ${pnl.cupsSold}/${pnl.demandCups} ly · Lãi ${netProfit >= 0 ? '+' : ''}${shortM(netProfit)}`,
    note: obligationsPaid > 0
      ? `Đã trừ ${vnd(obligationsPaid)} nghĩa vụ hoãn trả · Kho còn ${nextStock} ly.`
      : `Kho còn ${nextStock} ly · Đánh giá ${nextRating.toFixed(1)}★.`,
  })
}

export function reduceCoffeeRun(state: CoffeeRunState, action: CoffeeAction): CoffeeRunState {
  if (state.phase === 'finished') return state

  switch (action.type) {
    case 'select_model': {
      if (state.phase !== 'setup') return state
      const model = COFFEE_MODELS.find(m => m.id === action.modelId)
      if (!model) return state
      if (state.cash < model.setupCost && model.id !== 'cart') return state

      let nextCash = state.cash - model.setupCost
      let nextDebt = state.debt
      if (nextCash < 0) {
        nextDebt += -nextCash
        nextCash = 0
      }

      const after: CoffeeRunState = {
        ...state,
        phase: 'rolling',
        cash: nextCash,
        debt: nextDebt,
        modelId: model.id,
        modelName: model.name,
        baseDemandCups: model.baseDemandCups,
        avgTicket: model.avgTicket,
        fixedCost: model.fixedCost,
        cogsPerCup: model.cogsPerCup,
        maxCapacityCups: model.maxCapacityCups,
        stockCups: model.startingStockCups,
        feed: addFeed(state, `Khai trương "${model.name}" (${model.setupCost.toLocaleString('vi-VN')} VND · Tồn kho đầu ${model.startingStockCups.toLocaleString('vi-VN')} ly).`),
      }
      return appendLedger(state, after, {
        tileName: 'Khai Trương',
        kind: 'setup',
        title: `Mở ${model.name}`,
        decision: `Vốn mở quán −${shortM(model.setupCost)}`,
        note: `Kho đầu ${model.startingStockCups} ly · Định phí ${shortM(model.fixedCost)}/tháng.`,
      })
    }

    case 'roll_dice': {
      if (state.phase !== 'rolling') return state
      const [r1, rng1] = random(state.rng)
      const [r2, rng2] = random(rng1)
      const dice = 1 + Math.floor(r1 * 6)
      const rawPos = state.position + dice
      const nextPos = rawPos % COFFEE_TILES.length
      const passedStart = rawPos >= COFFEE_TILES.length

      if (passedStart) {
        return settleCompletedMonth(state, nextPos, dice, rng2)
      }

      const tile = COFFEE_TILES[nextPos] ?? COFFEE_TILES[0]
      const encounter = buildTileEncounter(state, nextPos, r2)
      return {
        ...state,
        rng: rng2,
        position: nextPos,
        lastDice: dice,
        turnsInMonth: state.turnsInMonth + 1,
        phase: 'encounter',
        pendingEncounter: encounter,
        feed: addFeed(state, `Tung được ${dice} → Ghé ô "${tile.shortName}" (Tháng ${state.month}/${state.totalMonths}).`),
      }
    }

    case 'resolve_encounter': {
      if (state.phase !== 'encounter' || !state.pendingEncounter) return state
      const enc = state.pendingEncounter
      const choice = enc.choices.find(c => c.id === action.choiceId)
      if (!choice) return state

      const tileName = COFFEE_TILES[enc.tileId]?.shortName ?? 'Quán'
      const curObl = state.pendingObligations ?? 0
      const next: CoffeeRunState = {
        ...state,
        pendingObligations: curObl,
        ledger: state.ledger ?? [],
        pendingEncounter: null,
        phase: 'rolling',
      }
      let note = choice.detail

      switch (choice.id) {
        case 'sup_promo_bulk':
        case 'sup_promo_mid':
        case 'pack_small':
        case 'pack_bulk': {
          const cupsMap: Record<string, number> = {
            sup_promo_bulk: 1_200,
            sup_promo_mid: 650,
            pack_bulk: 1_100,
            pack_small: 600,
          }
          const cups = cupsMap[choice.id] ?? 600
          const cost = choice.cost ?? 4_000_000
          if (next.cash < cost) return state
          next.cash -= cost
          next.stockCups += cups
          note = `Nhập +${cups.toLocaleString('vi-VN')} ly (Kho: ${next.stockCups.toLocaleString('vi-VN')} ly).`
          next.feed = addFeed(next, `Nhập thêm ${cups.toLocaleString('vi-VN')} ly (−${cost.toLocaleString('vi-VN')} VND).`)
          break
        }
        case 'upgrade_pro':
        case 'upgrade_light':
        case 'upgrade_lease': {
          const isPro = choice.id === 'upgrade_pro'
          const isLease = choice.id === 'upgrade_lease'
          const cost = choice.cost ?? (isPro ? 10_000_000 : isLease ? 3_000_000 : 3_500_000)
          const obl = choice.obligation ?? 0
          if (next.cash < cost) return state
          next.cash -= cost
          next.pendingObligations += obl
          next.avgTicket += isPro ? 3_000 : isLease ? 2_000 : 1_000
          next.maxCapacityCups += isPro ? 250 : isLease ? 180 : 100
          next.rating = clamp(Number((next.rating + (isPro ? 0.2 : isLease ? 0.15 : 0.1)).toFixed(2)), 1, 5)
          next.upgradeLevel += 1
          note = `Giá ly ${(next.avgTicket / 1000).toFixed(0)}k · Công suất ${next.maxCapacityCups} ly · ${next.rating.toFixed(1)}★.`
          next.feed = addFeed(next, `Nâng cấp quán: giá ly lên ${(next.avgTicket / 1000).toFixed(0)}k, đánh giá ${next.rating.toFixed(1)}★.`)
          break
        }
        case 'mkt_big':
        case 'mkt_small':
        case 'mkt_kol':
        case 'mkt_kol_defer': {
          const boostMap: Record<string, number> = { mkt_big: 18, mkt_small: 9, mkt_kol: 22, mkt_kol_defer: 15 }
          const boost = boostMap[choice.id] ?? 9
          const cost = choice.cost ?? 3_000_000
          const obl = choice.obligation ?? 0
          if (next.cash < cost) return state
          next.cash -= cost
          next.pendingObligations += obl
          next.marketingBoostPct += boost
          if (choice.id === 'mkt_kol') next.rating = clamp(Number((next.rating + 0.15).toFixed(2)), 1, 5)
          note = `Khách tháng này +${boost}%${obl > 0 ? ` · Hoãn ${shortM(obl)} tại Xuất Phát` : ''}.`
          next.feed = addFeed(next, `Marketing (−${cost.toLocaleString('vi-VN')} VND): khách tháng này +${boost}%.`)
          break
        }
        case 'staff_train':
        case 'staff_bonus':
        case 'staff_temp_hire':
        case 'staff_split_hire': {
          const cost = choice.cost ?? 2_000_000
          const obl = choice.obligation ?? 0
          if (next.cash < cost) return state
          next.cash -= cost
          next.pendingObligations += obl
          if (choice.id === 'staff_train') {
            next.rating = clamp(Number((next.rating + 0.3).toFixed(2)), 1, 5)
            next.maxCapacityCups += 200
            next.staffLevel += 1
          } else if (choice.id === 'staff_temp_hire') {
            next.rating = clamp(Number((next.rating + 0.1).toFixed(2)), 1, 5)
            next.maxCapacityCups += 100
          } else if (choice.id === 'staff_bonus') {
            next.rating = clamp(Number((next.rating + 0.15).toFixed(2)), 1, 5)
          }
          note = `Đánh giá ${next.rating.toFixed(1)}★ · Công suất ${next.maxCapacityCups} ly.`
          next.feed = addFeed(next, `Nhân sự quán: đánh giá đạt ${next.rating.toFixed(1)}★.`)
          break
        }
        case 'staff_overload':
          next.maxCapacityCups = Math.max(400, next.maxCapacityCups - 120)
          next.rating = clamp(Number((next.rating - 0.15).toFixed(2)), 1, 5)
          note = `Công suất còn ${next.maxCapacityCups} ly · ${next.rating.toFixed(1)}★.`
          next.feed = addFeed(next, 'Quá tải nhân sự cuối tuần: −120 ly công suất, −0,15★.')
          break
        case 'accept_group':
        case 'small_group': {
          const needCups = choice.id === 'accept_group' ? 120 : 50
          const gain = choice.gain ?? (choice.id === 'accept_group' ? 6_000_000 : 2_600_000)
          if (next.stockCups < needCups) return state
          next.stockCups -= needCups
          next.cash += gain
          if (choice.id === 'accept_group') next.rating = clamp(Number((next.rating + 0.1).toFixed(2)), 1, 5)
          note = `Xuất −${needCups} ly kho, nhận +${vnd(gain)}.`
          next.feed = addFeed(next, `Giao đơn nhóm (−${needCups} ly kho): thu +${gain.toLocaleString('vi-VN')} VND.`)
          break
        }
        case 'trend_launch':
        case 'trend_trial':
        case 'trend_workshop':
        case 'trend_workshop_sponsor':
        case 'trend_combo':
        case 'trend_combo_defer': {
          const cost = choice.cost ?? 0
          const obl = choice.obligation ?? 0
          if (cost > 0 && next.cash < cost) return state
          next.cash -= cost
          next.pendingObligations += obl
          if (choice.id === 'trend_launch' || choice.id === 'trend_combo') {
            next.marketingBoostPct += choice.id === 'trend_launch' ? 15 : 14
            next.avgTicket += 2_000
          } else if (choice.id === 'trend_trial' || choice.id === 'trend_combo_defer') {
            next.marketingBoostPct += choice.id === 'trend_trial' ? 8 : 12
            next.avgTicket += 1_000
          } else if (choice.id === 'trend_workshop') {
            next.marketingBoostPct += 16
            next.rating = clamp(Number((next.rating + 0.25).toFixed(2)), 1, 5)
          } else {
            next.marketingBoostPct += 6
            next.rating = clamp(Number((next.rating + 0.1).toFixed(2)), 1, 5)
          }
          note = `Giá ly ${(next.avgTicket / 1000).toFixed(0)}k · Boost +${next.marketingBoostPct}% · ${next.rating.toFixed(1)}★.`
          next.feed = addFeed(next, `Cập nhật xu hướng: ${choice.label}.`)
          break
        }
        case 'pay_tax': {
          const cost = choice.cost ?? 3_500_000
          if (next.cash >= cost) {
            next.cash -= cost
            next.rating = clamp(Number((next.rating + 0.05).toFixed(2)), 1, 5)
          } else {
            const shortfall = cost - next.cash
            next.cash = 0
            next.debt += shortfall
          }
          note = `Hoàn tất thuế đúng hạn (+0,05★ nếu đủ tiền mặt).`
          next.feed = addFeed(next, `Đã hoàn tất thuế & phí kinh doanh (−${cost.toLocaleString('vi-VN')} VND).`)
          break
        }
        case 'tax_split':
        case 'tax_defer': {
          const cost = choice.cost ?? 0
          const obl = choice.obligation ?? 4_200_000
          if (cost > 0 && next.cash < cost) return state
          next.cash -= cost
          next.pendingObligations += obl
          if (choice.id === 'tax_defer') next.rating = clamp(Number((next.rating - 0.05).toFixed(2)), 1, 5)
          note = `Nghĩa vụ hoãn trả tại Xuất Phát: ${vnd(next.pendingObligations)}.`
          next.feed = addFeed(next, `Hoãn ${shortM(obl)} thuế về ô Xuất Phát.`)
          break
        }
        case 'bank_save': {
          const amt = Math.min(next.cash, choice.cost ?? 15_000_000)
          if (amt <= 0) return state
          next.cash -= amt
          next.savings += amt
          note = `Quỹ dự phòng đạt ${vnd(next.savings)}.`
          next.feed = addFeed(next, `Gửi ${amt.toLocaleString('vi-VN')} VND vào Quỹ dự phòng.`)
          break
        }
        case 'bank_loan': {
          const amt = choice.gain ?? 20_000_000
          if (next.debt + amt > 120_000_000) return state
          next.cash += amt
          next.debt += amt
          note = `Dư nợ mới: ${vnd(next.debt)} (2%/tháng).`
          next.feed = addFeed(next, `Vay vốn lưu động +${amt.toLocaleString('vi-VN')} VND (lãi 2%/tháng).`)
          break
        }
        case 'bank_repay': {
          const amt = Math.min(next.cash, next.debt, choice.cost ?? 15_000_000)
          if (amt <= 0) return state
          next.cash -= amt
          next.debt -= amt
          note = `Nợ còn lại: ${vnd(next.debt)}.`
          next.feed = addFeed(next, `Trả bớt ${amt.toLocaleString('vi-VN')} VND nợ vay.`)
          break
        }
        case 'bank_clear_obl': {
          const amt = Math.min(next.cash, next.pendingObligations)
          if (amt <= 0) return state
          next.cash -= amt
          next.pendingObligations -= amt
          note = `Nghĩa vụ còn lại: ${vnd(next.pendingObligations)}.`
          next.feed = addFeed(next, `Tất toán sớm ${amt.toLocaleString('vi-VN')} VND nghĩa vụ cuối tháng.`)
          break
        }
        case 'fix_fast':
        case 'fix_rent':
        case 'defend_combo':
        case 'defend_defer':
        case 'ev_generator':
        case 'ev_audit_prep':
        case 'ev_audit_fine': {
          const cost = choice.cost ?? 0
          const obl = choice.obligation ?? 0
          if (cost > 0 && next.cash < cost) return state
          next.cash -= cost
          next.pendingObligations += obl
          if (choice.id === 'fix_rent') next.rating = clamp(Number((next.rating - 0.05).toFixed(2)), 1, 5)
          if (choice.id === 'defend_combo' || choice.id === 'ev_generator') next.rating = clamp(Number((next.rating + 0.1).toFixed(2)), 1, 5)
          if (choice.id === 'defend_defer') next.marketingBoostPct += 8
          if (choice.id === 'ev_audit_prep') next.rating = clamp(Number((next.rating + 0.2).toFixed(2)), 1, 5)
          if (choice.id === 'ev_audit_fine') next.rating = clamp(Number((next.rating - 0.15).toFixed(2)), 1, 5)
          note = `${enc.title} · Đánh giá ${next.rating.toFixed(1)}★.`
          next.feed = addFeed(next, `${enc.title}: ${choice.label}.`)
          break
        }
        case 'ev_lock_beans':
        case 'ev_defer_beans': {
          const cost = choice.cost ?? 0
          const obl = choice.obligation ?? 0
          const cups = choice.id === 'ev_lock_beans' ? 300 : 250
          if (cost > 0 && next.cash < cost) return state
          next.cash -= cost
          next.pendingObligations += obl
          next.stockCups += cups
          note = `Bổ sung +${cups} ly (Kho: ${next.stockCups} ly).`
          next.feed = addFeed(next, `Nhập dự phòng +${cups} ly hạt (${choice.label}).`)
          break
        }
        case 'ev_app_promo':
          if (next.cash < (choice.cost ?? 3_000_000)) return state
          next.cash -= choice.cost ?? 3_000_000
          next.marketingBoostPct += 14
          next.feed = addFeed(next, 'Đẩy gói hiển thị App giao đồ (+14% khách tháng).')
          break
        case 'ev_app_own_ship':
          next.marketingBoostPct -= 4
          next.avgTicket += 1_000
          next.feed = addFeed(next, 'Chuyển đơn trực tiếp: +1k/ly thực thu, −4% khách.')
          break
        case 'ev_coldbrew':
          next.marketingBoostPct -= 5
          next.feed = addFeed(next, 'Bán Cold Brew qua buổi mất điện (−5% khách tháng).')
          break
        case 'ev_close_early':
          next.rating = clamp(Number((next.rating - 0.2).toFixed(2)), 1, 5)
          next.marketingBoostPct -= 12
          next.feed = addFeed(next, 'Đóng cửa do mất điện: −0,2★ & −12% khách.')
          break
        case 'ev_trim_menu':
          next.marketingBoostPct -= 6
          next.feed = addFeed(next, 'Tạm cắt món ít lãi để giữ kho (−6% khách tháng).')
          break
        case 'ev_app_drop':
          next.marketingBoostPct -= 10
          next.feed = addFeed(next, 'Giảm hiển thị trên App (−10% khách tháng).')
          break
        case 'delay_fix':
          next.rating = clamp(Number((next.rating - 0.25).toFixed(2)), 1, 5)
          next.feed = addFeed(next, 'Xử lý chậm giờ cao điểm: đánh giá giảm −0,25★.')
          break
        case 'thank_voucher': {
          const cost = choice.cost ?? 2_000_000
          if (next.cash < cost) return state
          next.cash -= cost
          next.rating = clamp(Number((next.rating + 0.3).toFixed(2)), 1, 5)
          next.marketingBoostPct += 12
          next.feed = addFeed(next, 'Tri ân khách: +0,3★ và +12% khách tháng này.')
          break
        }
        case 'thank_free':
          next.rating = clamp(Number((next.rating + 0.15).toFixed(2)), 1, 5)
          next.feed = addFeed(next, 'Nhận đánh giá tích cực: +0,15★.')
          break
        case 'hold_firm':
          next.marketingBoostPct -= 8
          next.feed = addFeed(next, 'Đối thủ giảm giá mạnh khiến khách tháng này giảm nhẹ −8%.')
          break
        case 'skip':
        default:
          if (enc.kind === 'staff') {
            if (enc.title.includes('Nghỉ Đột Xuất')) {
              next.maxCapacityCups = Math.max(400, next.maxCapacityCups - 120)
              next.rating = clamp(Number((next.rating - 0.15).toFixed(2)), 1, 5)
              note = `Quá tải ca: còn ${next.maxCapacityCups} ly · ${next.rating.toFixed(1)}★.`
              next.feed = addFeed(next, 'Tự gồng ca thiếu người: −120 ly công suất, −0,15★.')
              break
            }
            next.rating = clamp(Number((next.rating + 0.05).toFixed(2)), 1, 5)
          }
          next.feed = addFeed(next, `Tiếp tục hành trình tại "${tileName}".`)
          break
      }

      return appendLedger(state, next, {
        tileName,
        kind: 'encounter',
        title: enc.title,
        decision: choice.label,
        note,
      })
    }

    case 'buy_supply_pack': {
      if (state.phase !== 'rolling' || action.cups <= 0 || action.cost <= 0 || state.cash < action.cost) return state
      const after: CoffeeRunState = {
        ...state,
        cash: state.cash - action.cost,
        stockCups: state.stockCups + action.cups,
        feed: addFeed(state, `Nhập nhanh +${action.cups.toLocaleString('vi-VN')} ly vào kho (−${action.cost.toLocaleString('vi-VN')} VND).`),
      }
      return appendLedger(state, after, {
        tileName: 'Quán & Kho',
        kind: 'shop',
        title: 'Nhập Kho Nhanh',
        decision: `+${action.cups.toLocaleString('vi-VN')} ly`,
        note: `Kho sau nhập: ${after.stockCups.toLocaleString('vi-VN')} ly.`,
      })
    }

    case 'deposit_savings': {
      const amount = Math.min(state.cash, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amount <= 0) return state
      const after: CoffeeRunState = {
        ...state,
        cash: state.cash - amount,
        savings: state.savings + amount,
        feed: addFeed(state, `Gửi ${amount.toLocaleString('vi-VN')} VND vào Quỹ dự phòng.`),
      }
      return appendLedger(state, after, {
        tileName: 'Ngân Hàng',
        kind: 'bank',
        title: 'Gửi Quỹ Dự Phòng',
        decision: `+${shortM(amount)} vào quỹ`,
        note: `Quỹ dự phòng đạt ${vnd(after.savings)}.`,
      })
    }

    case 'withdraw_savings': {
      const amount = Math.min(state.savings, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amount <= 0) return state
      const after: CoffeeRunState = {
        ...state,
        savings: state.savings - amount,
        cash: state.cash + amount,
        feed: addFeed(state, `Rút ${amount.toLocaleString('vi-VN')} VND từ Quỹ dự phòng về tiền mặt.`),
      }
      return appendLedger(state, after, {
        tileName: 'Ngân Hàng',
        kind: 'bank',
        title: 'Rút Quỹ Dự Phòng',
        decision: `Rút ${shortM(amount)}`,
        note: `Quỹ dự phòng còn ${vnd(after.savings)}.`,
      })
    }

    case 'take_loan': {
      const amount = Math.max(0, Math.round(action.amount))
      if (state.phase !== 'rolling' || amount <= 0 || state.debt + amount > 120_000_000) return state
      const after: CoffeeRunState = {
        ...state,
        cash: state.cash + amount,
        debt: state.debt + amount,
        feed: addFeed(state, `Vay bổ sung vốn lưu động +${amount.toLocaleString('vi-VN')} VND (2%/tháng).`),
      }
      return appendLedger(state, after, {
        tileName: 'Ngân Hàng',
        kind: 'bank',
        title: 'Vay Vốn Lưu Động',
        decision: `Vay +${shortM(amount)} (2%/tháng)`,
        note: `Tổng nợ: ${vnd(after.debt)}.`,
      })
    }

    case 'repay_loan': {
      const amount = Math.min(state.cash, state.debt, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amount <= 0) return state
      const after: CoffeeRunState = {
        ...state,
        cash: state.cash - amount,
        debt: state.debt - amount,
        feed: addFeed(state, `Trả nợ vay ${amount.toLocaleString('vi-VN')} VND.`),
      }
      return appendLedger(state, after, {
        tileName: 'Ngân Hàng',
        kind: 'bank',
        title: 'Trả Nợ Ngân Hàng',
        decision: `Trả ${shortM(amount)}`,
        note: `Dư nợ còn lại: ${vnd(after.debt)}.`,
      })
    }

    case 'continue_month': {
      if (state.phase !== 'month_report') return state
      if (state.outcome === 'bankrupt' || state.month >= state.totalMonths) {
        const netCash = computeNetCash(state)
        const month6Profit = state.lastMonthReport?.netProfit ?? 0
        const won = state.outcome !== 'bankrupt' && month6Profit > 0 && netCash >= COFFEE_WIN_GOALS.minNetCash
        const stars: 0 | 1 | 2 | 3 = !won
          ? 0
          : state.rating >= 4.4 && state.debt === 0
            ? 3
            : state.rating >= 4.0 || netCash >= 150_000_000
              ? 2
              : 1
        const rankTitle = state.outcome === 'bankrupt'
          ? 'Mất Thanh Khoản F&B'
          : !won
            ? 'Chưa Vượt Mốc 120M & Hòa Vốn'
            : stars === 3
              ? 'Chủ Chuỗi Cà Phê Mẫu Mực'
              : stars === 2
                ? 'Chủ Quán Bản Lĩnh'
                : 'Khởi Nghiệp Thành Công'

        return {
          ...state,
          phase: 'finished',
          outcome: state.outcome === 'bankrupt' ? 'bankrupt' : won ? 'won' : 'failed',
          stars,
          rankTitle,
          feed: addFeed(state, won ? `Hoàn thành Chương 2 (${rankTitle} · ${stars}★)!` : 'Kết thúc 6 tháng Chương 2.'),
        }
      }

      const nextMonth = state.month + 1
      const season = COFFEE_SEASONS[nextMonth - 1] ?? COFFEE_SEASONS[0]
      return {
        ...state,
        month: nextMonth,
        turnsInMonth: 0,
        phase: 'rolling',
        feed: addFeed(state, `Bắt đầu ${season.label}: ${season.headline}`),
      }
    }

    default:
      return state
  }
}

export function getCoffeeCoachBrief(state: CoffeeRunState) {
  return analyzeCoffeeState(state, computeProjectedMonthPnl(state))
}

export function isCoffeeRunState(value: unknown): value is CoffeeRunState {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<CoffeeRunState>
  return candidate.schemaVersion === 1
    && candidate.chapterId === 'chapter-2'
    && typeof candidate.seed === 'string'
    && typeof candidate.modelId !== 'undefined'
    && Number.isInteger(candidate.month)
    && candidate.month! >= 1
    && candidate.month! <= 6
    && Number.isInteger(candidate.position)
    && candidate.position! >= 0
    && candidate.position! < COFFEE_TILES.length
    && Number.isSafeInteger(candidate.cash)
}
