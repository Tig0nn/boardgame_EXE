import { hashSeed, random } from '../random.ts'
import { generateGameSeed } from '../seed.ts'
import { analyzeCoffeeState } from './coach.ts'
import { COFFEE_MODELS, COFFEE_SEASONS, COFFEE_TILES, COFFEE_WIN_GOALS } from './data.ts'
import type {
  CoffeeAction,
  CoffeeEncounter,
  CoffeeEncounterChoice,
  CoffeeRunState,
  MonthlyPnlReport,
} from './types.ts'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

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
    outcome: null,
    stars: 0,
    rankTitle: '',
  }
}

function buildTileEncounter(state: CoffeeRunState, tileId: number, rollRand: number): CoffeeEncounter {
  const tile = COFFEE_TILES[tileId] ?? COFFEE_TILES[0]
  const id = `enc-m${state.month}-t${tileId}-${state.turnsInMonth}`

  switch (tile.kind) {
    case 'supply': {
      return {
        id,
        tileId,
        kind: tile.kind,
        title: tile.name,
        description: `Kho hiện còn ${state.stockCups.toLocaleString('vi-VN')} ly. Nhập nguyên liệu kịp lúc giúp không mất khách giờ cao điểm.`,
        choices: [
          { id: 'pack_small', label: 'Nhập gói Tiêu Chuẩn (+600 ly)', detail: 'Chi 4.000.000 VND tiền mặt.', cost: 4_000_000 },
          { id: 'pack_bulk', label: 'Nhập gói Sỉ Tiết Kiệm (+1.100 ly)', detail: 'Chi 6.500.000 VND · Tiết kiệm ~15%/ly.', cost: 6_500_000 },
          { id: 'skip', label: 'Kho vẫn đủ, đi tiếp', detail: 'Không tốn tiền mặt lúc này.' },
        ],
      }
    }

    case 'upgrade': {
      return {
        id,
        tileId,
        kind: tile.kind,
        title: tile.name,
        description: 'Nâng cấp thiết bị, menu signature hoặc không gian giúp tăng giá bán mỗi ly và điểm đánh giá quán.',
        choices: [
          { id: 'upgrade_pro', label: `Đầu tư ${tile.shortName}`, detail: '−10.000.000 VND · +3.000đ/ly · +250 ly công suất · +0,2★.', cost: 10_000_000 },
          { id: 'upgrade_light', label: 'Chỉnh trang nhẹ', detail: '−3.500.000 VND · +1.000đ/ly · +0,1★.', cost: 3_500_000 },
          { id: 'skip', label: 'Để tháng sau, giữ tiền mặt', detail: 'Không phát sinh chi phí.' },
        ],
      }
    }

    case 'marketing': {
      return {
        id,
        tileId,
        kind: tile.kind,
        title: tile.name,
        description: 'Đẩy truyền thông kéo thêm khách mới ghé quán ngay trong tháng này.',
        choices: [
          { id: 'mkt_big', label: 'Chiến dịch Combo + Review (−6M)', detail: '+18% lượng khách tháng này.', cost: 6_000_000 },
          { id: 'mkt_small', label: 'Phát voucher khu vực (−3M)', detail: '+9% lượng khách tháng này.', cost: 3_000_000 },
          { id: 'skip', label: 'Giữ khách tự nhiên', detail: 'Không chi thêm ngân sách marketing.' },
        ],
      }
    }

    case 'staff': {
      return {
        id,
        tileId,
        kind: tile.kind,
        title: tile.name,
        description: 'Nhân viên pha chế nhanh nhẹn giúp khách hài lòng hơn và phục vụ tốt giờ cao điểm.',
        choices: [
          { id: 'staff_train', label: 'Đào tạo Barista chuyên sâu (−5M)', detail: '+0,3★ đánh giá · +200 ly công suất phục vụ.', cost: 5_000_000 },
          { id: 'staff_bonus', label: 'Thưởng động viên cuối tuần (−2M)', detail: '+0,15★ đánh giá quán.', cost: 2_000_000 },
          { id: 'skip', label: 'Họp nhanh đầu ca (0đ)', detail: '+0,05★ giữ tinh thần.' },
        ],
      }
    }

    case 'trend': {
      if (rollRand < 0.5) {
        return {
          id,
          tileId,
          kind: tile.kind,
          title: 'Đơn Nhóm Văn Phòng Quanh Khu',
          description: 'Một công ty gần quán đặt đơn giao 120 ly cà phê sáng với giá ưu đãi.',
          choices: [
            { id: 'accept_group', label: 'Nhận đơn giao ngay (−120 ly kho)', detail: 'Thu ngay +6.000.000 VND tiền mặt · +0,1★.', gain: 6_000_000 },
            { id: 'small_group', label: 'Nhận đơn nhỏ (−50 ly kho)', detail: 'Thu +2.600.000 VND tiền mặt.', gain: 2_600_000 },
            { id: 'skip', label: 'Từ chối để giữ kho bán tại quán', detail: 'Không trừ nguyên liệu.' },
          ],
        }
      }
      return {
        id,
        tileId,
        kind: tile.kind,
        title: 'Trend Đồ Uống Mới Đang Hot',
        description: 'Cà phê muối / matcha đang lên xu hướng! Nhanh tay đưa vào menu sẽ tăng giá bán.',
        choices: [
          { id: 'trend_launch', label: 'Ra mắt món Trend ngay (−5M)', detail: '+15% khách tháng này · +2.000đ giá ly trung bình.', cost: 5_000_000 },
          { id: 'skip', label: 'Giữ menu truyền thống', detail: 'An toàn vốn lưu động.' },
        ],
      }
    }

    case 'tax': {
      return {
        id,
        tileId,
        kind: tile.kind,
        title: 'Thuế & Phí Vận Hành Định Kỳ',
        description: 'Đến hạn đóng thuế hộ kinh doanh & phí vệ sinh môi trường.',
        choices: [
          { id: 'pay_tax', label: 'Hoàn tất nghĩa vụ thuế (−3.5M)', detail: 'Tránh phạt chậm nộp & giữ +0,05★ uy tín.', cost: 3_500_000 },
        ],
      }
    }

    case 'bank': {
      const choices: CoffeeEncounterChoice[] = [
        { id: 'bank_save', label: 'Gửi Quỹ dự phòng +15.000.000 VND', detail: 'Sinh lãi 0,8%/tháng, rút lúc nào cũng được.', cost: 15_000_000 },
        { id: 'bank_loan', label: 'Vay vốn lưu động +20.000.000 VND', detail: 'Lãi suất 2%/tháng, giải ngân ngay.', gain: 20_000_000 },
      ]
      if (state.debt > 0) {
        choices.push({ id: 'bank_repay', label: 'Trả bớt 15.000.000 VND nợ', detail: 'Giảm gánh nặng lãi hàng tháng.', cost: Math.min(state.debt, 15_000_000) })
      }
      choices.push({ id: 'skip', label: 'Không giao dịch, đi tiếp', detail: 'Quay lại tung xúc xắc.' })
      return {
        id,
        tileId,
        kind: tile.kind,
        title: 'Ngân Hàng · Hỗ Trợ Quán F&B',
        description: `Tiền mặt: ${state.cash.toLocaleString('vi-VN')} VND · Nợ: ${state.debt.toLocaleString('vi-VN')} VND · Dự phòng: ${state.savings.toLocaleString('vi-VN')} VND.`,
        choices,
      }
    }

    case 'event':
    default: {
      if (rollRand < 0.34) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Hỏng Máy Xay Giữa Giờ Cao Điểm',
          description: 'Máy xay hạt kẹt trục đúng lúc khách xếp hàng. Xử lý nhanh kẻo mất đánh giá ★!',
          choices: [
            { id: 'fix_fast', label: 'Gọi thợ sửa lấy liền (−4.5M)', detail: 'Quán hoạt động lại ngay, giữ vững điểm ★.', cost: 4_500_000 },
            { id: 'delay_fix', label: 'Tự xử lý tạm (0đ)', detail: 'Khách đợi lâu: −0,25★ đánh giá quán.' },
          ],
        }
      }
      if (rollRand < 0.68) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Khách Review Khen Quán Quá Ngon',
          description: 'Một bài chia sẻ khen ly cà phê đậm vị và không gian sạch sẽ đang được nhiều người xem.',
          choices: [
            { id: 'thank_voucher', label: 'Tặng kèm bánh nhỏ tri ân (−2M)', detail: '+0,3★ đánh giá & +12% khách tháng này.', cost: 2_000_000 },
            { id: 'thank_free', label: 'Gửi lời cảm ơn chân thành (0đ)', detail: '+0,15★ đánh giá quán.' },
          ],
        }
      }
      return {
        id,
        tileId,
        kind: 'event',
        title: 'Đối Thủ Mới Khai Trương Gần Đó',
        description: 'Một quán mới mở cách 200m giảm giá 30% tuần đầu để kéo khách.',
        choices: [
          { id: 'defend_combo', label: 'Tung ưu đãi giữ khách quen (−3.5M)', detail: 'Giữ nguyên lượng khách & +0,1★.', cost: 3_500_000 },
          { id: 'hold_firm', label: 'Giữ nguyên giá, tập trung chất lượng (0đ)', detail: 'Mất nhẹ −8% khách tháng này.' },
        ],
      }
    }
  }
}

function settleCompletedMonth(state: CoffeeRunState, nextPos: number, dice: number, nextRng: number): CoffeeRunState {
  const pnl = computeProjectedMonthPnl(state)
  const netProfit = pnl.projectedProfit
  let nextCash = state.cash + netProfit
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
    netProfit,
    cashAfter: nextCash,
    ratingAfter: nextRating,
    stockAfter: nextStock,
    advisorNote,
  }

  return {
    ...state,
    rng: nextRng,
    position: nextPos,
    lastDice: dice,
    turnsInMonth: state.turnsInMonth + 1,
    cash: nextCash,
    savings: nextSavings,
    debt: nextDebt,
    rating: nextRating,
    stockCups: nextStock,
    marketingBoostPct: 0,
    pendingEncounter: null,
    lastMonthReport: report,
    reports: [...state.reports, report],
    phase: 'month_report',
    outcome: isBankrupt ? 'bankrupt' : state.outcome,
    feed: addFeed(state, `Qua ô Xuất Phát · Chốt Tháng ${state.month}: ${netProfit >= 0 ? 'Lãi' : 'Lỗ'} ${Math.abs(netProfit).toLocaleString('vi-VN')} VND.`),
  }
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

      return {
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
      const choice = state.pendingEncounter.choices.find(c => c.id === action.choiceId)
      if (!choice) return state
      const next = { ...state, pendingEncounter: null, phase: 'rolling' as const }

      switch (choice.id) {
        case 'pack_small':
        case 'pack_bulk': {
          const cups = choice.id === 'pack_bulk' ? 1_100 : 600
          const cost = choice.cost ?? 4_000_000
          if (next.cash < cost) return state
          next.cash -= cost
          next.stockCups += cups
          next.feed = addFeed(next, `Nhập thêm ${cups.toLocaleString('vi-VN')} ly (−${cost.toLocaleString('vi-VN')} VND).`)
          return next
        }
        case 'upgrade_pro':
        case 'upgrade_light': {
          const isPro = choice.id === 'upgrade_pro'
          const cost = choice.cost ?? (isPro ? 10_000_000 : 3_500_000)
          if (next.cash < cost) return state
          next.cash -= cost
          next.avgTicket += isPro ? 3_000 : 1_000
          next.maxCapacityCups += isPro ? 250 : 100
          next.rating = clamp(Number((next.rating + (isPro ? 0.2 : 0.1)).toFixed(2)), 1, 5)
          next.upgradeLevel += 1
          next.feed = addFeed(next, `Nâng cấp quán: giá ly lên ${(next.avgTicket / 1000).toFixed(0)}k, đánh giá ${next.rating.toFixed(1)}★.`)
          return next
        }
        case 'mkt_big':
        case 'mkt_small': {
          const boost = choice.id === 'mkt_big' ? 18 : 9
          const cost = choice.cost ?? (choice.id === 'mkt_big' ? 6_000_000 : 3_000_000)
          if (next.cash < cost) return state
          next.cash -= cost
          next.marketingBoostPct += boost
          next.feed = addFeed(next, `Chạy Marketing (−${cost.toLocaleString('vi-VN')} VND): lượng khách tháng này +${boost}%.`)
          return next
        }
        case 'staff_train':
        case 'staff_bonus': {
          const cost = choice.cost ?? 2_000_000
          if (next.cash < cost) return state
          next.cash -= cost
          if (choice.id === 'staff_train') {
            next.rating = clamp(Number((next.rating + 0.3).toFixed(2)), 1, 5)
            next.maxCapacityCups += 200
            next.staffLevel += 1
          } else {
            next.rating = clamp(Number((next.rating + 0.15).toFixed(2)), 1, 5)
          }
          next.feed = addFeed(next, `Đào tạo/thưởng nhân sự: đánh giá đạt ${next.rating.toFixed(1)}★.`)
          return next
        }
        case 'accept_group':
        case 'small_group': {
          const needCups = choice.id === 'accept_group' ? 120 : 50
          const gain = choice.gain ?? (choice.id === 'accept_group' ? 6_000_000 : 2_600_000)
          if (next.stockCups < needCups) return state
          next.stockCups -= needCups
          next.cash += gain
          if (choice.id === 'accept_group') next.rating = clamp(Number((next.rating + 0.1).toFixed(2)), 1, 5)
          next.feed = addFeed(next, `Giao đơn nhóm (−${needCups} ly kho): thu +${gain.toLocaleString('vi-VN')} VND.`)
          return next
        }
        case 'trend_launch': {
          const cost = choice.cost ?? 5_000_000
          if (next.cash < cost) return state
          next.cash -= cost
          next.marketingBoostPct += 15
          next.avgTicket += 2_000
          next.feed = addFeed(next, 'Ra mắt món Trend (+15% khách tháng này, +2k/ly).')
          return next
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
          next.feed = addFeed(next, `Đã hoàn tất thuế & phí kinh doanh (−${cost.toLocaleString('vi-VN')} VND).`)
          return next
        }
        case 'bank_save': {
          const amt = Math.min(next.cash, choice.cost ?? 15_000_000)
          if (amt <= 0) return state
          next.cash -= amt
          next.savings += amt
          next.feed = addFeed(next, `Gửi ${amt.toLocaleString('vi-VN')} VND vào Quỹ dự phòng.`)
          return next
        }
        case 'bank_loan': {
          const amt = choice.gain ?? 20_000_000
          if (next.debt + amt > 120_000_000) return state
          next.cash += amt
          next.debt += amt
          next.feed = addFeed(next, `Vay vốn lưu động +${amt.toLocaleString('vi-VN')} VND (lãi 2%/tháng).`)
          return next
        }
        case 'bank_repay': {
          const amt = Math.min(next.cash, next.debt, choice.cost ?? 15_000_000)
          if (amt <= 0) return state
          next.cash -= amt
          next.debt -= amt
          next.feed = addFeed(next, `Trả bớt ${amt.toLocaleString('vi-VN')} VND nợ vay.`)
          return next
        }
        case 'fix_fast':
        case 'defend_combo': {
          const cost = choice.cost ?? 3_500_000
          if (next.cash < cost) return state
          next.cash -= cost
          if (choice.id === 'defend_combo') next.rating = clamp(Number((next.rating + 0.1).toFixed(2)), 1, 5)
          next.feed = addFeed(next, `Xử lý sự cố kịp thời (−${cost.toLocaleString('vi-VN')} VND).`)
          return next
        }
        case 'delay_fix':
          next.rating = clamp(Number((next.rating - 0.25).toFixed(2)), 1, 5)
          next.feed = addFeed(next, 'Xử lý chậm giờ cao điểm: đánh giá giảm −0,25★.')
          return next
        case 'thank_voucher': {
          const cost = choice.cost ?? 2_000_000
          if (next.cash < cost) return state
          next.cash -= cost
          next.rating = clamp(Number((next.rating + 0.3).toFixed(2)), 1, 5)
          next.marketingBoostPct += 12
          next.feed = addFeed(next, 'Tri ân khách: +0,3★ và +12% khách tháng này.')
          return next
        }
        case 'thank_free':
          next.rating = clamp(Number((next.rating + 0.15).toFixed(2)), 1, 5)
          next.feed = addFeed(next, 'Nhận đánh giá tích cực: +0,15★.')
          return next
        case 'hold_firm':
          next.marketingBoostPct -= 8
          next.feed = addFeed(next, 'Đối thủ giảm giá mạnh khiến khách tháng này giảm nhẹ −8%.')
          return next
        case 'skip':
        default:
          if (state.pendingEncounter.kind === 'staff') {
            next.rating = clamp(Number((next.rating + 0.05).toFixed(2)), 1, 5)
          }
          next.feed = addFeed(next, `Tiếp tục hành trình tại "${COFFEE_TILES[state.position]?.shortName ?? 'quán'}".`)
          return next
      }
    }

    case 'buy_supply_pack': {
      if (state.phase !== 'rolling' || action.cups <= 0 || action.cost <= 0 || state.cash < action.cost) return state
      return {
        ...state,
        cash: state.cash - action.cost,
        stockCups: state.stockCups + action.cups,
        feed: addFeed(state, `Nhập nhanh +${action.cups.toLocaleString('vi-VN')} ly vào kho (−${action.cost.toLocaleString('vi-VN')} VND).`),
      }
    }

    case 'deposit_savings': {
      const amount = Math.min(state.cash, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amount <= 0) return state
      return {
        ...state,
        cash: state.cash - amount,
        savings: state.savings + amount,
        feed: addFeed(state, `Gửi ${amount.toLocaleString('vi-VN')} VND vào Quỹ dự phòng.`),
      }
    }

    case 'withdraw_savings': {
      const amount = Math.min(state.savings, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amount <= 0) return state
      return {
        ...state,
        savings: state.savings - amount,
        cash: state.cash + amount,
        feed: addFeed(state, `Rút ${amount.toLocaleString('vi-VN')} VND từ Quỹ dự phòng về tiền mặt.`),
      }
    }

    case 'take_loan': {
      const amount = Math.max(0, Math.round(action.amount))
      if (state.phase !== 'rolling' || amount <= 0 || state.debt + amount > 120_000_000) return state
      return {
        ...state,
        cash: state.cash + amount,
        debt: state.debt + amount,
        feed: addFeed(state, `Vay bổ sung vốn lưu động +${amount.toLocaleString('vi-VN')} VND (2%/tháng).`),
      }
    }

    case 'repay_loan': {
      const amount = Math.min(state.cash, state.debt, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amount <= 0) return state
      return {
        ...state,
        cash: state.cash - amount,
        debt: state.debt - amount,
        feed: addFeed(state, `Trả nợ vay ${amount.toLocaleString('vi-VN')} VND.`),
      }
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
