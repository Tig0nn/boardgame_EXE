import { hashSeed, random } from '../random.ts'
import { generateGameSeed } from '../seed.ts'
import { analyzeRealEstateState } from './coach.ts'
import { EVENT_CARDS, MACRO_SCRIPT, REAL_ESTATE_TILES, WIN_GOALS } from './data.ts'
import type {
  BossWaveState,
  CreditGrade,
  ForeclosureLot,
  LegalGrade,
  Loan,
  NpcDialogEvent,
  OwnedProperty,
  RealEstateAction,
  RealEstateEventCard,
  RealEstateRunState,
  RoundCashflowReport,
} from './types.ts'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export function computeCreditGrade(score: number): CreditGrade {
  if (score >= 750) return 'A'
  if (score >= 650) return 'B'
  if (score >= 550) return 'C'
  if (score >= 450) return 'D'
  return 'E'
}

function creditMarginBps(score: number): number {
  const grade = computeCreditGrade(score)
  if (grade === 'A') return 150
  if (grade === 'B') return 250
  if (grade === 'C') return 350
  if (grade === 'D') return 550
  return 800
}

function creditLtvCapPct(score: number): number {
  const grade = computeCreditGrade(score)
  if (grade === 'A') return 75
  if (grade === 'B') return 70
  if (grade === 'C') return 65
  if (grade === 'D') return 50
  return 0
}

function legalLtvCapPct(legal: LegalGrade): number {
  if (legal === 'pink_book') return 75
  if (legal === 'red_book') return 65
  if (legal === 'shared_book') return 40
  return 0
}

export function maxAllowedLtv(state: RealEstateRunState, legal: LegalGrade): number {
  const sysAdj: Record<RealEstateRunState['macro']['systemCredit'], number> = {
    over_wide: 5,
    wide: 2,
    normal: 0,
    tight: -10,
    very_tight: -20,
    frozen: -100,
  }
  const byCredit = creditLtvCapPct(state.creditScore) + sysAdj[state.macro.systemCredit]
  return clamp(Math.min(byCredit, legalLtvCapPct(legal)), 0, 75)
}

export function computeTotalAssets(state: RealEstateRunState): number {
  return state.cash + state.savings + state.properties.reduce((sum, prop) => sum + prop.currentPrice, 0)
}

export function computeTotalDebt(state: RealEstateRunState): number {
  return state.loans.reduce((sum, loan) => sum + loan.balance, 0)
}

export function computeNetWorth(state: RealEstateRunState): number {
  return computeTotalAssets(state) - computeTotalDebt(state)
}

export function computeDebtRatio(state: RealEstateRunState): number {
  const assets = computeTotalAssets(state)
  const debt = computeTotalDebt(state)
  if (assets <= 0) return debt > 0 ? 1 : 0
  return debt / assets
}

export function computePropertyLtv(state: RealEstateRunState, prop: OwnedProperty): number {
  const debt = state.loans
    .filter(loan => loan.propertyUid === prop.uid)
    .reduce((sum, loan) => sum + loan.balance, 0)
  return prop.currentPrice > 0 ? debt / prop.currentPrice : (debt > 0 ? 1 : 0)
}

export function computeRenovationCost(prop: OwnedProperty): number {
  const level = prop.renovationLevel ?? 0
  if (level === 0) return Math.max(10_000_000, Math.round(prop.currentPrice * 0.15))
  if (level === 1) return Math.max(10_000_000, Math.round(prop.currentPrice * 0.20))
  return 0
}

export function canRenovateProperty(state: RealEstateRunState, prop: OwnedProperty): boolean {
  if (state.phase !== 'playing' || state.actionsLeft <= 0) return false
  if (prop.propertyClass === 'land' || prop.rentYieldBps <= 0 || prop.isSunrise) return false
  if (prop.frozenUntilRound >= state.round) return false
  if (state.pendingSales.some(s => s.propertyUid === prop.uid)) return false
  if ((prop.renovationLevel ?? 0) >= 2) return false
  if ((prop.lastRenovatedRound ?? 0) >= state.round) return false
  return state.cash >= computeRenovationCost(prop)
}

export function computeEffectiveRoundRent(state: RealEstateRunState, prop: OwnedProperty): number {
  if (prop.rentYieldBps <= 0 || prop.frozenUntilRound >= state.round) return 0
  const baseRent = prop.currentPrice * (prop.rentYieldBps / 10_000)
  const level = prop.renovationLevel ?? 0
  const renoMult = level === 2 ? 1.50 : level === 1 ? 1.25 : 1.0
  const leaseMode = prop.leaseMode ?? 'short_term'

  if (leaseMode === 'long_term') {
    return Math.round(baseRent * renoMult * 0.95)
  }

  const liq = state.macro.marketLiquidityPct
  const leaseMult = liq >= 60 ? 1.20 : liq < 45 ? 0.55 : 1.00
  const gdpFactor = state.round >= 7 ? 0.78 : state.round >= 3 && state.round <= 5 ? 1.15 : 1.0
  const oversupplyPenalty = state.round >= 6 ? 0.85 : 1.0
  const classMult = prop.propertyClass === 'retail'
    ? gdpFactor
    : prop.propertyClass === 'apartment'
      ? oversupplyPenalty
      : 1.0
  return Math.round(baseRent * renoMult * leaseMult * classMult)
}

export function computeEffectiveRoundMaintenance(prop: OwnedProperty): number {
  const baseMaint = prop.currentPrice * (prop.maintenanceBps / 10_000)
  const renoMaintMult = (prop.renovationLevel ?? 0) >= 2 ? 1.15 : 1.0
  return Math.round(baseMaint * renoMaintMult)
}

function loanAnnualRateBps(loan: Loan, state: RealEstateRunState): number {
  if (loan.type === 'black') return 2400
  if (loan.fixedRateBps !== undefined) return loan.fixedRateBps
  if (loan.floating || loan.graceRoundsLeft <= 0) return state.macro.baseRateBps + loan.marginBps
  return loan.baseRateAtOriginationBps + loan.marginBps
}

function nextRand(state: RealEstateRunState): [number, number] {
  return random(state.rng)
}

function buildInitialTilePrices(): Record<number, number> {
  const prices: Record<number, number> = {}
  for (const tile of REAL_ESTATE_TILES) {
    if (tile.kind === 'property' && tile.basePrice) prices[tile.id] = tile.basePrice
  }
  return prices
}

function v1IntroScene(startingCash: number, initialDebt: number): NpcDialogEvent {
  return {
    sceneId: 'v1_intro',
    speaker: 'Ông Sáu Chợ & Cô Lan Ngân Hàng',
    title: 'Cuộc gọi đầu Chương 2',
    dialogue: `Ông Sáu: "Đất không nói dối, người bán mới nói dối. Chú mang ${startingCash.toLocaleString('vi-VN')} VND${initialDebt > 0 ? ` và ${initialDebt.toLocaleString('vi-VN')} VND nợ` : ''} vào thương trường mới." Cô Lan: "Ngân hàng tặng gói vay ưu đãi 150M lãi 5%/năm cố định 3 vòng đầu — nhưng hết ưu đãi sẽ thả nổi!"`,
    choices: [
      { id: 'accept_promo', label: 'Nhận gói ưu đãi 150.000.000 VND', detail: '+150M tiền mặt ngay · Lãi 5%/năm trong 3 vòng đầu rồi thả nổi.' },
      { id: 'careful_skip', label: 'Từ chối, đi bằng vốn tự có', detail: '+10 Điểm tín dụng · +5 Đạo đức · Giữ bảng cân đối nhẹ nợ.' },
    ],
  }
}

export function createRealEstateRun(
  seed = '',
  carryover?: { startingCash?: number; initialDebt?: number },
): RealEstateRunState {
  const internalSeed = seed.trim() || generateGameSeed()
  const cash = Number.isFinite(carryover?.startingCash) ? Math.max(0, Math.round(carryover!.startingCash!)) : 90_000_000
  const debt = Number.isFinite(carryover?.initialDebt) ? Math.max(0, Math.round(carryover!.initialDebt!)) : 0
  const creditScore = clamp(550 + (debt === 0 ? 50 : -20) + (cash >= 90_000_000 ? 30 : cash >= 50_000_000 ? 15 : 0), 450, 650)

  const loans: Loan[] = debt > 0
    ? [{
        id: 'loan-carryover',
        type: 'carryover',
        label: 'Khoản nợ từ Chương 1',
        principalOriginal: debt,
        balance: debt,
        baseRateAtOriginationBps: 700,
        marginBps: creditMarginBps(creditScore),
        floating: true,
        graceRoundsLeft: 2,
      }]
    : []

  const macro = { ...MACRO_SCRIPT[0] }
  return {
    schemaVersion: 3,
    chapterId: 'chapter-2',
    seed: internalSeed,
    rng: hashSeed(internalSeed),
    round: 1,
    totalRounds: 8,
    phase: 'intro_npc',
    position: 0,
    lastDice: null,
    startingCash: cash,
    initialDebt: debt,
    cash,
    savings: 0,
    creditScore,
    reputation: 50,
    ethics: 50,
    trust: { lan: 55, tuan: 40, sau: 60, hung: 50 },
    actionsLeft: 2,
    maxActions: 2,
    rolledThisRound: false,
    tilePrices: buildInitialTilePrices(),
    zoneShockBps: { old_market: 0, new_residential: 0, commercial: 0, industrial: 0 },
    properties: [],
    loans,
    pendingSales: [],
    macro,
    hpiHistory: [macro.hpi],
    marginCall: null,
    promoClaimed: false,
    latePayments: 0,
    marginCallCount: 0,
    blackLoanDefaulted: false,
    sunriseBoughtCount: 0,
    sunriseInspected: false,
    rejectedFomoCount: 0,
    legalInspectionsCount: 0,
    bottomBoughtCount: 0,
    pendingNpc: v1IntroScene(cash, debt),
    pendingEvent: null,
    bossWave: null,
    lastRoundReport: null,
    reports: [],
    feed: ['Bắt đầu Chương 2: V1 · Phục Hồi.'],
    outcome: null,
    score: 0,
    stars: 0,
    rankTitle: '',
    secondaryGoals: [],
  }
}

function addFeed(state: RealEstateRunState, message: string): string[] {
  return [message, ...state.feed].slice(0, 14)
}

function applyCardEffect(state: RealEstateRunState, card: RealEstateEventCard): RealEstateRunState {
  const next = { ...state, zoneShockBps: { ...state.zoneShockBps }, macro: { ...state.macro }, properties: state.properties.map(p => ({ ...p })) }
  switch (card.id) {
    case 'N01':
      next.macro.baseRateBps = Math.max(400, next.macro.baseRateBps - 50)
      break
    case 'N02':
    case 'N06':
    case 'P04':
      next.zoneShockBps.industrial += card.id === 'N02' ? 800 : card.id === 'P04' ? 700 : 500
      break
    case 'N03':
      next.macro.fomo = clamp(next.macro.fomo + 8, 0, 100)
      break
    case 'N04':
      next.macro.fomo = clamp(next.macro.fomo - 6, 0, 100)
      break
    case 'N05':
      next.macro.systemCredit = next.macro.systemCredit === 'over_wide' ? 'wide' : 'tight'
      break
    case 'C01':
      next.cash += 12_000_000
      break
    case 'C02':
      next.cash += 18_000_000
      next.reputation += 3
      break
    case 'C03':
      if (next.properties.some(p => p.rentYieldBps > 0)) next.cash += 8_000_000
      break
    case 'C04':
      next.cash += 25_000_000
      break
    case 'C05':
      next.cash += 6_000_000
      next.creditScore = clamp(next.creditScore + 2, 300, 850)
      break
    case 'C06':
      if (next.properties.some(p => p.legal === 'pink_book')) next.cash += 10_000_000
      break
    case 'R01': {
      const target = next.properties.find(p => (p.legal === 'handwritten' || p.legal === 'shared_book') && !p.legalVerifiedSafe)
      if (target) {
        target.frozenUntilRound = Math.max(target.frozenUntilRound, next.round)
        next.cash = Math.max(0, next.cash - 5_000_000)
      }
      break
    }
    case 'R02':
      next.zoneShockBps.old_market -= 600
      break
    case 'R03':
      next.cash = Math.max(0, next.cash - 6_000_000)
      break
    case 'R04':
      next.cash = Math.max(0, next.cash - 8_000_000)
      break
    case 'R05':
      if (next.properties.length > 0) next.cash = Math.max(0, next.cash - 7_000_000)
      break
    case 'R06':
      next.zoneShockBps.new_residential -= 500
      break
    case 'P01':
      next.zoneShockBps.new_residential += 700
      break
    case 'P02':
      next.zoneShockBps.new_residential += 400
      next.zoneShockBps.commercial += 400
      break
    case 'P03':
      next.cash = Math.max(0, next.cash - 3_000_000)
      break
    case 'P05':
      next.properties.forEach(p => {
        if (p.propertyClass === 'apartment') p.currentPrice = Math.round(p.currentPrice * 0.96)
      })
      break
    case 'P06':
      next.zoneShockBps.old_market += 800
      break
  }
  return next
}

function buildRoundNpcIfNeeded(state: RealEstateRunState, targetRound: number): NpcDialogEvent | null {
  if (targetRound === 2) {
    return {
      sceneId: 'v2_tuan',
      speaker: 'Tuấn Sốt · Môi Giới',
      title: 'Lời mời đất nền giá mềm',
      dialogue: '"Anh/chị ơi, có lô Ven Sông quy hoạch tí xíu nhưng 2 năm tới giải tỏa là nhân đôi! Bấm Thẩm định nếu còn phân vân, hoặc em giữ suất nóng ngay."',
      choices: [
        { id: 'ask_lawyer', label: 'Ghi chú cần Thẩm định pháp lý (-8M sau)', detail: '+3 Uy tín · Mở cảnh giác bẫy quy hoạch treo.' },
        { id: 'follow_tuan', label: 'Nghe theo lời khuyên nhiệt tình', detail: '+5 Quan hệ Tuấn · Chưa kiểm chứng rủi ro.' },
      ],
    }
  }
  if (targetRound === 5) {
    return {
      sceneId: 'v5_sau_midnight',
      speaker: 'Ông Sáu Chợ',
      title: 'Cuộc gọi lúc nửa đêm',
      dialogue: '"Hồi chiều ra chợ thấy bà bán nước mía cũng bàn mua đất. Con nhớ quy tắc không? Lúc cả chợ đều muốn mua, người tỉnh táo bắt đầu tính chuyện chốt lời giữ tiền."',
      choices: [
        { id: 'listen_sau', label: 'Ghi nhớ: Cân nhắc chốt lời & hạ nợ', detail: '+5 Quan hệ Ông Sáu · Tránh đu đỉnh cuối sóng.' },
        { id: 'ignore_sau', label: 'Thị trường vẫn đang tăng tốt mà!', detail: 'Tiếp tục nắm giữ toàn bộ danh mục.' },
      ],
    }
  }
  if (targetRound === 6) {
    const highTrust = state.trust.lan >= 60
    return {
      sceneId: 'v6_lan_warning',
      speaker: 'Cô Lan Ngân Hàng',
      title: highTrust ? 'Cảnh báo riêng từ Cô Lan' : 'Thư thông báo lãi suất',
      dialogue: highTrust
        ? '"Em nói riêng với anh/chị: kỳ sau lãi suất nhảy lên 11% và siết tín dụng gắt. Anh/chị còn nợ thả nổi thì nên tất toán hoặc hạ LTV ngay vòng này!"'
        : '"Ngân hàng thông báo điều chỉnh tăng lãi suất cơ sở lên 9%/năm theo chính sách mới và siết hạn mức vay BĐS."',
      choices: [
        { id: 'ack_lan', label: 'Rà soát ngay Sổ Nợ & Thanh khoản', detail: 'Chuẩn bị tiền mặt trước đợt giảm mạnh.' },
      ],
    }
  }
  if (targetRound === 7) {
    return {
      sceneId: 'v7_hung_crisis',
      speaker: 'Chú Hùng · Hàng Xóm',
      title: 'Chú Hùng gõ cửa trong đêm',
      dialogue: '"Con ơi… ngân hàng gọi nợ căn nhà chú vay 90% rồi. Chú không bán kịp! Con giúp chú chỉ cách đàm phán tái cơ cấu hoặc hỗ trợ chú một tay được không?"',
      choices: [
        { id: 'help_hung_guide', label: 'Hướng dẫn đàm phán & giữ đạo đức', detail: '+8 Đạo đức · Không tốn tiền mặt · +10 Quan hệ Cô Lan.' },
        { id: 'decline_hung', label: 'Lo bảo toàn tiền mặt cho chính mình', detail: 'Tập trung xử lý Sổ Nợ trước thềm Boss Vòng 8.' },
      ],
    }
  }
  return null
}

function sunriseModal() {
  return {
    sceneId: 'v4_sunrise',
    speaker: 'Hội Trường Sunrise City · Mini-Boss Vòng 4',
    title: 'Cơn Sốt Đặt Cọc Sunrise City',
    dialogue: 'Hội trường 5.000 suất nhấp nháy đèn đỏ! Tuấn Sốt kéo tay: "Còn đúng 3 suất ưu đãi 200M/căn, cọc chỉ 40M!" [Điều khoản nhỏ: 160M còn lại vay CĐT lãi 0% 2 vòng đầu → sau đó nhảy Base + 5% (tới 17%/năm), chưa có Sổ hồng nên ngân hàng không nhận thế chấp, phí sang nhượng 4%!]',
    choices: [
      { id: 'skip', label: 'Từ chối cám dỗ (0 VND)', detail: 'An toàn thanh khoản · Tiến gần thành tựu Không Tham.' },
      { id: 'buy_1', label: 'Mua 1 suất (Cọc 40M + Nợ CĐT 160M)', detail: 'Hưởng sóng tăng ngắn hạn nhưng kẹt lãi nhảy vọt ở V6–V8.' },
      { id: 'buy_2', label: 'All-in 2 suất (Cọc 80M + Nợ CĐT 320M)', detail: 'Lãi giấy khủng ở V5 nhưng rủi ro gọi nợ/lỗ nặng khi sập.' },
      { id: 'inspect_then_buy', label: 'Thuê Luật sư Minh soi hợp đồng (−8M)', detail: 'Đọc rõ bẫy lãi suất & từ chối ký bản gốc (+8 Điểm tín dụng).' },
    ],
  } as const
}

function makeBossWave(wave: 1 | 2 | 3 | 4, state: RealEstateRunState): BossWaveState {
  if (wave === 1) {
    return {
      wave: 1,
      title: 'SÓNG 1/4 · Cú Sốc Lãi Suất (Base 12%)',
      description: 'Lãi suất cơ sở tăng vọt lên 12%/năm, tín dụng đóng băng hoàn toàn! Toàn bộ khoản nợ thả nổi chịu lãi gấp 2–3 lần.',
    }
  }
  if (wave === 2) {
    return {
      wave: 2,
      title: 'SÓNG 2/4 · Gọi Nợ Hàng Loạt (Margin Call)',
      description: 'Thị trường rơi thêm −6% bổ sung do tâm lý hoảng loạn. Các tài sản có LTV ≥ 85% bị phát thông báo gọi nợ khẩn.',
    }
  }
  if (wave === 3) {
    return {
      wave: 3,
      title: 'SÓNG 3/4 · Thanh Khoản Đóng Băng (30%)',
      description: 'Không ai dám mua, người cần tiền chỉ có thể bán gấp chiết khấu sâu — hoặc cám dỗ vay nóng 6%/vòng từ Anh Hai Cầm.',
    }
  }
  const hpiScale = state.macro.hpi / 100
  const lots: ForeclosureLot[] = [
    {
      id: 'lot-mini',
      name: 'Phát mại: Căn Hộ Chợ Cũ',
      zone: 'old_market',
      propertyClass: 'apartment',
      marketValue: Math.round(160_000_000 * hpiScale),
      auctionPrice: Math.round(160_000_000 * hpiScale * 0.50),
      rentYieldBps: 130,
    },
    {
      id: 'lot-townhouse',
      name: 'Phát mại: Nhà Phố Chú Hùng',
      zone: 'new_residential',
      propertyClass: 'townhouse',
      marketValue: Math.round(220_000_000 * hpiScale),
      auctionPrice: Math.round(220_000_000 * hpiScale * 0.50),
      rentYieldBps: 140,
    },
    {
      id: 'lot-industrial',
      name: 'Phát mại: Kho Xưởng Của Thỏ Liều',
      zone: 'industrial',
      propertyClass: 'industrial',
      marketValue: Math.round(280_000_000 * hpiScale),
      auctionPrice: Math.round(280_000_000 * hpiScale * 0.48),
      rentYieldBps: 185,
    },
  ]
  return {
    wave: 4,
    title: 'SÓNG 4/4 · Phiên Đấu Giá Săn Đáy (−45%)',
    description: 'Ngân hàng thanh lý gấp tài sản của các con nợ đòn bẩy quá mức. Người giữ được tiền mặt lúc này có thể mua bằng tiền mặt với giá chiết khấu 45–48%!',
    foreclosureLots: lots,
  }
}

function liquidateAttachedLoans(state: RealEstateRunState, propertyUid: string, proceeds: number, isForced: boolean): RealEstateRunState {
  let remainingProceeds = proceeds
  const nextLoans: Loan[] = []
  let deficitCarried = 0
  for (const loan of state.loans) {
    if (loan.propertyUid !== propertyUid) {
      nextLoans.push(loan)
      continue
    }
    if (remainingProceeds >= loan.balance) {
      remainingProceeds -= loan.balance
    } else {
      const leftover = loan.balance - remainingProceeds
      remainingProceeds = 0
      deficitCarried += leftover
      nextLoans.push({
        ...loan,
        propertyUid: undefined,
        type: 'unsecured',
        label: `Nợ tồn sau bán (${loan.label})`,
        balance: leftover,
        marginBps: loan.marginBps + 200,
        floating: true,
        graceRoundsLeft: 0,
      })
    }
  }
  const marginClear = state.marginCall?.propertyUid === propertyUid ? null : state.marginCall
  return {
    ...state,
    cash: state.cash + remainingProceeds,
    loans: nextLoans,
    marginCall: marginClear,
    creditScore: isForced ? clamp(state.creditScore - 30, 300, 850) : state.creditScore,
    feed: deficitCarried > 0
      ? addFeed(state, `Tài sản âm vốn khi bán: còn dư ${deficitCarried.toLocaleString('vi-VN')} VND nợ tồn.`)
      : state.feed,
  }
}

function finalizeChapterOutcome(state: RealEstateRunState): RealEstateRunState {
  const nw = computeNetWorth(state)
  const debtRatio = computeDebtRatio(state)
  const propCount = state.properties.length
  const won = nw >= WIN_GOALS.minNetWorth && debtRatio < WIN_GOALS.maxDebtRatio && propCount >= WIN_GOALS.minProperties

  const s1 = { id: 'S1', label: 'Điểm tín dụng cuối ≥ 700', achieved: state.creditScore >= 700 }
  const s2 = { id: 'S2', label: 'Không trễ hạn trả nợ', achieved: state.latePayments === 0 }
  const s3 = { id: 'S3', label: 'Săn đáy thành công ở Sóng 4', achieved: state.bottomBoughtCount >= 1 }
  const s4 = { id: 'S4', label: 'Tiền mặt dự phòng ≥ 15% tổng tài sản', achieved: computeTotalAssets(state) > 0 && state.cash >= computeTotalAssets(state) * 0.15 }
  const s5 = { id: 'S5', label: 'Không bị gọi nợ Margin Call', achieved: state.marginCallCount === 0 }
  const secondaryGoals = [s1, s2, s3, s4, s5]
  const achievedSec = secondaryGoals.filter(g => g.achieved).length

  const negRounds = state.reports.filter(r => r.netCashflow < 0).length
  const score = Math.max(
    0,
    Math.round(nw / 10_000_000)
      + 50 * achievedSec
      + Math.round(state.creditScore / 5)
      + (propCount >= WIN_GOALS.minProperties ? 30 : 0)
      - 2 * negRounds
      - 80 * state.marginCallCount
      - (state.blackLoanDefaulted ? 150 : 0),
  )

  const stars: 0 | 1 | 2 | 3 = !won ? 0 : achievedSec >= 3 && state.marginCallCount === 0 ? 3 : achievedSec >= 1 ? 2 : 1
  const rankTitle = !won
    ? (nw < 0 ? 'Phá Sản Giữa Bão' : 'Chưa Đạt Mục Tiêu Chương 2')
    : stars === 3
      ? 'Kẻ Sống Sót Bong Bóng'
      : stars === 2
        ? 'Nhà Đầu Tư Bản Lĩnh'
        : 'Địa Chủ Thành Phố'

  const finalRoundReport: RoundCashflowReport = {
    round: state.round,
    hpi: state.macro.hpi,
    rentIncome: 0,
    salesProceeds: 0,
    savingsInterest: 0,
    interestPaid: 0,
    principalPaid: 0,
    maintenanceAndTax: 0,
    netCashflow: state.reports.length > 0 ? nw - state.reports.at(-1)!.netWorthAfter : 0,
    netWorthBefore: state.reports.at(-1)?.netWorthAfter ?? computeNetWorth(state),
    netWorthAfter: nw,
    creditScoreAfter: state.creditScore,
    advisorNote: won
      ? 'Vượt qua 4 đợt sóng Boss Vỡ Bong Bóng và giữ cân đối Nợ/Tài sản an toàn!'
      : 'Chưa đồng thời đạt 3 mốc: Tài sản ròng ≥ 260M, Nợ/TS < 60%, ≥ 2 BĐS.',
  }
  const hasRound8Report = state.reports.some(r => r.round === state.round)
  const nextReports = hasRound8Report ? state.reports : [...state.reports, finalRoundReport]

  return {
    ...state,
    phase: 'finished',
    bossWave: null,
    lastRoundReport: nextReports.at(-1) ?? null,
    reports: nextReports,
    outcome: nw < 0 ? 'bankrupt' : won ? 'won' : 'failed',
    score,
    stars,
    rankTitle,
    secondaryGoals,
    feed: addFeed(state, won ? `Hoàn thành Chương 2 (${rankTitle} · ${stars}★)!` : 'Kết thúc Chương 2.'),
  }
}

export function reduceRealEstateRun(state: RealEstateRunState, action: RealEstateAction): RealEstateRunState {
  if (state.phase === 'finished') return state

  switch (action.type) {
    case 'resolve_npc': {
      if (!state.pendingNpc) return state
      const scene = state.pendingNpc
      let next: RealEstateRunState = { ...state, pendingNpc: null, trust: { ...state.trust } }

      if (scene.sceneId === 'v1_intro') {
        if (action.choiceId === 'accept_promo' && !next.promoClaimed) {
          next = {
            ...next,
            cash: next.cash + 150_000_000,
            promoClaimed: true,
            trust: { ...next.trust, lan: clamp(next.trust.lan + 5, 0, 100), sau: clamp(next.trust.sau + 3, 0, 100) },
            loans: [
              ...next.loans,
              {
                id: 'loan-promo-v1',
                type: 'promo',
                label: 'Gói ưu đãi Cô Lan (5% cố định 3V)',
                principalOriginal: 150_000_000,
                balance: 150_000_000,
                baseRateAtOriginationBps: 500,
                marginBps: 250,
                fixedRateBps: 500,
                floating: false,
                graceRoundsLeft: 3,
              },
            ],
            feed: addFeed(next, 'Đã nhận gói vay ưu đãi 150M (5%/năm cố định 3 vòng).'),
          }
        } else {
          next = {
            ...next,
            creditScore: clamp(next.creditScore + 10, 300, 850),
            ethics: next.ethics + 5,
            trust: { ...next.trust, sau: clamp(next.trust.sau + 5, 0, 100) },
            feed: addFeed(next, 'Từ chối gói vay ưu đãi đầu vòng (+10 Điểm tín dụng).'),
          }
        }
      } else if (scene.sceneId === 'v2_tuan') {
        if (action.choiceId === 'ask_lawyer') next.reputation += 3
        else next.trust.tuan = clamp(next.trust.tuan + 5, 0, 100)
      } else if (scene.sceneId === 'v5_sau_midnight') {
        if (action.choiceId === 'listen_sau') next.trust.sau = clamp(next.trust.sau + 5, 0, 100)
      } else if (scene.sceneId === 'v7_hung_crisis') {
        if (action.choiceId === 'help_hung_guide') {
          next.ethics += 8
          next.trust.lan = clamp(next.trust.lan + 10, 0, 100)
          next.trust.hung = clamp(next.trust.hung + 20, 0, 100)
          next.feed = addFeed(next, 'Đã giúp Chú Hùng phương án đàm phán (+8 Đạo đức, +10 Trust Cô Lan).')
        }
      }

      if (next.phase === 'intro_npc') {
        next.phase = 'playing'
      }
      return next
    }

    case 'resolve_sunrise': {
      if (state.phase !== 'sunrise_miniboss') return state
      const next: RealEstateRunState = { ...state, pendingNpc: null, phase: 'playing' }
      if (action.choiceId === 'skip') {
        next.rejectedFomoCount += 1
        next.ethics += 3
        next.feed = addFeed(next, 'Từ chối cơn sốt Sunrise City, bảo toàn thanh khoản.')
        return next
      }
      if (action.choiceId === 'inspect_then_buy') {
        const fee = 8_000_000
        if (next.cash >= fee) {
          next.cash -= fee
          next.legalInspectionsCount += 1
          next.rejectedFomoCount += 1
          next.creditScore = clamp(next.creditScore + 8, 300, 850)
          next.feed = addFeed(next, 'Luật sư Minh (-8M) phát hiện bẫy lãi 17% & kẹt sổ Sunrise → Hủy cọc kịp thời (+8 Điểm TD).')
        }
        return next
      }

      const units = action.choiceId === 'buy_2' ? 2 : 1
      const downPerUnit = 40_000_000
      const devLoanPerUnit = 160_000_000
      const totalDown = units * downPerUnit
      if (next.cash < totalDown) {
        return { ...next, feed: addFeed(next, 'Không đủ tiền mặt đặt cọc Sunrise City.') }
      }
      next.cash -= totalDown
      next.sunriseBoughtCount += units
      const newProps: OwnedProperty[] = []
      const newLoans: Loan[] = []
      for (let i = 0; i < units; i++) {
        const uid = `sunrise-r${next.round}-${i + 1}-${next.properties.length + i}`
        newProps.push({
          uid,
          tileId: 13,
          name: `Sunrise City #${i + 1}`,
          zone: 'new_residential',
          propertyClass: 'apartment',
          purchasePrice: 200_000_000,
          purchaseRound: next.round,
          currentPrice: Math.round(200_000_000 * 1.15),
          rentYieldBps: 0,
          maintenanceBps: 25,
          legal: 'shared_book',
          legalInspected: false,
          legalVerifiedSafe: false,
          betaUp: 1.15,
          betaDown: 1.35,
          liquidityRounds: 2,
          frozenUntilRound: 0,
          isSunrise: true,
          renovationLevel: 0,
          lastRenovatedRound: 0,
          leaseMode: 'short_term',
          leaseLockedUntilRound: 0,
        })
        newLoans.push({
          id: `loan-${uid}`,
          type: 'developer',
          label: `Nợ CĐT Sunrise #${i + 1}`,
          propertyUid: uid,
          principalOriginal: devLoanPerUnit,
          balance: devLoanPerUnit,
          baseRateAtOriginationBps: 0,
          marginBps: 500,
          floating: false,
          graceRoundsLeft: 2,
        })
      }
      next.properties = [...next.properties, ...newProps]
      next.loans = [...next.loans, ...newLoans]
      next.feed = addFeed(next, `Đã đặt cọc ${units} suất Sunrise City (${(totalDown / 1_000_000).toFixed(0)}M + nợ CĐT).`)
      return next
    }

    case 'roll_dice': {
      if (state.phase !== 'playing' || state.rolledThisRound) return state
      const [r1, rng1] = nextRand(state)
      const dice = 1 + Math.floor(r1 * 6)
      const isSix = dice === 6
      const nextPos = (state.position + dice) % REAL_ESTATE_TILES.length
      const passedStart = state.position + dice >= REAL_ESTATE_TILES.length
      const landed = REAL_ESTATE_TILES[nextPos]

      let next: RealEstateRunState = {
        ...state,
        rng: rng1,
        position: nextPos,
        lastDice: dice,
        rolledThisRound: true,
        actionsLeft: state.actionsLeft + (isSix ? 1 : 0) + (landed.kind === 'bank' || landed.kind === 'planning' ? 1 : 0),
        cash: state.cash + (passedStart ? 3_000_000 : 0),
        feed: addFeed(state, `Tung xúc xắc được ${dice}${isSix ? ' (Mặt 6! +1 hành động)' : ''} → Tới ${landed.name}.`),
      }

      if (landed.kind === 'tax_property') {
        const totalPropVal = next.properties.reduce((s, p) => s + p.currentPrice, 0)
        const tax = Math.round(totalPropVal * 0.0025)
        next.cash = Math.max(0, next.cash - tax)
        next.feed = addFeed(next, `Thuế tài sản BĐS: −${tax.toLocaleString('vi-VN')} VND.`)
      } else if (landed.kind === 'tax_income') {
        const totalPropVal = next.properties.reduce((s, p) => s + p.currentPrice, 0)
        const fee = 2_000_000 + Math.round(totalPropVal * 0.0015)
        next.cash = Math.max(0, next.cash - fee)
        next.feed = addFeed(next, `Phí hạ tầng & thuế: −${fee.toLocaleString('vi-VN')} VND.`)
      } else if (landed.kind === 'news' || landed.kind === 'opportunity' || landed.kind === 'risk' || landed.kind === 'planning') {
        const pool = EVENT_CARDS.filter(
          c => c.category === landed.kind && next.round >= c.roundWindow[0] && next.round <= c.roundWindow[1],
        )
        const sourcePool = pool.length > 0 ? pool : EVENT_CARDS.filter(c => c.category === landed.kind)
        const [pickVal, rng3] = random(next.rng)
        const picked = sourcePool[Math.floor(pickVal * sourcePool.length)] ?? EVENT_CARDS[0]
        next = { ...next, rng: rng3, phase: 'event', pendingEvent: picked }
      }
      return next
    }

    case 'resolve_event': {
      if (state.phase !== 'event' || !state.pendingEvent) return state
      const card = state.pendingEvent
      const applied = applyCardEffect(state, card)
      return {
        ...applied,
        phase: 'playing',
        pendingEvent: null,
        feed: addFeed(applied, `${card.title}: ${card.description}`),
      }
    }

    case 'buy_property': {
      if (state.phase !== 'playing' || state.actionsLeft <= 0) return state
      const tile = REAL_ESTATE_TILES.find(t => t.id === action.tileId)
      if (!tile || tile.kind !== 'property' || !tile.propertyClass || !tile.legal) return state
      if (state.position !== tile.id && state.position !== 10) return state
      if (state.properties.some(p => p.tileId === tile.id)) return state

      const marketPrice = state.tilePrices[tile.id] ?? tile.basePrice ?? 150_000_000
      const capLtv = maxAllowedLtv(state, tile.legal)
      const requestedPct = clamp(Math.round(action.loanPercent), 0, capLtv)
      const loanAmount = Math.round((marketPrice * requestedPct) / 100)
      const buyFee = Math.round(marketPrice * 0.018)
      const loanFee = loanAmount > 0 ? Math.round(loanAmount * 0.005) : 0
      const downPayment = marketPrice - loanAmount + buyFee + loanFee

      if (state.cash < downPayment) return state

      const uid = `prop-t${tile.id}-r${state.round}`
      const owned: OwnedProperty = {
        uid,
        tileId: tile.id,
        name: tile.name,
        zone: tile.zone,
        propertyClass: tile.propertyClass,
        purchasePrice: marketPrice,
        purchaseRound: state.round,
        currentPrice: marketPrice,
        rentYieldBps: tile.rentYieldBps ?? 0,
        maintenanceBps: tile.maintenanceBps ?? 20,
        legal: tile.legal,
        legalInspected: false,
        legalVerifiedSafe: tile.legal === 'pink_book' || tile.legal === 'red_book',
        betaUp: tile.betaUp ?? 1.0,
        betaDown: tile.betaDown ?? 1.0,
        liquidityRounds: tile.liquidityRounds ?? 1,
        frozenUntilRound: 0,
        renovationLevel: 0,
        lastRenovatedRound: 0,
        leaseMode: 'short_term',
        leaseLockedUntilRound: 0,
      }

      const nextLoans = [...state.loans]
      if (loanAmount > 0) {
        nextLoans.push({
          id: `loan-${uid}`,
          type: 'mortgage',
          label: `Thế chấp ${tile.shortName}`,
          propertyUid: uid,
          principalOriginal: loanAmount,
          balance: loanAmount,
          baseRateAtOriginationBps: state.macro.baseRateBps,
          marginBps: creditMarginBps(state.creditScore),
          floating: false,
          graceRoundsLeft: 3,
        })
      }

      return {
        ...state,
        cash: state.cash - downPayment,
        actionsLeft: state.actionsLeft - 1,
        properties: [...state.properties, owned],
        loans: nextLoans,
        feed: addFeed(state, `Mua ${tile.name} (${marketPrice.toLocaleString('vi-VN')} VND${loanAmount > 0 ? `, vay ${requestedPct}%` : ', tiền mặt'}).`),
      }
    }

    case 'sell_property': {
      if ((state.phase !== 'playing' && state.phase !== 'boss_wave') || (state.phase === 'playing' && state.actionsLeft <= 0)) {
        return state
      }
      const prop = state.properties.find(p => p.uid === action.propertyUid)
      if (!prop || prop.frozenUntilRound >= state.round) return state
      if (state.pendingSales.some(s => s.propertyUid === prop.uid)) return state

      const liquidityScaled = Math.round((prop.currentPrice * state.macro.marketLiquidityPct) / 100)
      const isBreakingLongLease = (prop.leaseMode ?? 'short_term') === 'long_term' && state.round < (prop.leaseLockedUntilRound ?? 0)
      const leaseBreakPenalty = isBreakingLongLease ? computeEffectiveRoundRent(state, prop) : 0
      const penaltyNote = leaseBreakPenalty > 0 ? `, phạt phá HĐ dài hạn −${leaseBreakPenalty.toLocaleString('vi-VN')} VND` : ''

      if (action.fireSale) {
        const chosenDiscount = action.fireDiscountPct ?? 20
        const forcedDiscount = state.macro.marketLiquidityPct < 50 ? Math.max(chosenDiscount, 15) : chosenDiscount
        let nextRng = state.rng
        if (state.macro.marketLiquidityPct < 35) {
          const [rollVal, rngAfter] = nextRand(state)
          nextRng = rngAfter
          if (rollVal > 0.60) {
            return {
              ...state,
              rng: nextRng,
              actionsLeft: Math.max(0, state.actionsLeft - 1),
              feed: addFeed(state, `Bán gấp ${prop.name} thất bại vì thanh khoản thị trường đóng băng!`),
            }
          }
        }
        const discountedGross = Math.round(liquidityScaled * (1 - forcedDiscount / 100))
        const sellFee = Math.round(discountedGross * 0.038)
        const profit = Math.max(0, discountedGross - sellFee - prop.purchasePrice)
        const tax = Math.round(profit * 0.12)
        const netProceeds = Math.max(0, discountedGross - sellFee - tax - leaseBreakPenalty)

        let updated = liquidateAttachedLoans({
          ...state,
          rng: nextRng,
          actionsLeft: Math.max(0, state.actionsLeft - 1),
          properties: state.properties.filter(p => p.uid !== prop.uid),
          zoneShockBps: { ...state.zoneShockBps, [prop.zone]: state.zoneShockBps[prop.zone] - 200 },
          creditScore: clamp(state.creditScore - 15, 300, 850),
        }, prop.uid, netProceeds, false)
        updated = {
          ...updated,
          feed: addFeed(updated, `Bán gấp ${prop.name} (-${forcedDiscount}%${penaltyNote}): thu ${netProceeds.toLocaleString('vi-VN')} VND.`),
        }
        return updated
      }

      // Normal queued sale (1 round) — immediate round-trip fee = 3.8% + 12% cap gain tax
      const sellFee = Math.round(liquidityScaled * 0.038)
      const profit = Math.max(0, liquidityScaled - sellFee - prop.purchasePrice)
      const tax = Math.round(profit * 0.12)
      const netProceeds = Math.max(0, liquidityScaled - sellFee - tax - leaseBreakPenalty)
      return {
        ...state,
        actionsLeft: Math.max(0, state.actionsLeft - 1),
        pendingSales: [
          ...state.pendingSales,
          { propertyUid: prop.uid, name: prop.name, grossValue: liquidityScaled, netProceeds, settlesAtRound: state.round + 1 },
        ],
        feed: addFeed(state, `Đặt lệnh bán ${prop.name} (nhận ${netProceeds.toLocaleString('vi-VN')} VND đầu vòng sau${penaltyNote}).`),
      }
    }

    case 'take_promo_loan': {
      if (state.phase !== 'playing' || state.promoClaimed || state.round > 2 || state.creditScore < 450) return state
      return {
        ...state,
        cash: state.cash + 150_000_000,
        promoClaimed: true,
        loans: [
          ...state.loans,
          {
            id: `loan-promo-r${state.round}`,
            type: 'promo',
            label: 'Gói ưu đãi Cô Lan (5% cố định 3V)',
            principalOriginal: 150_000_000,
            balance: 150_000_000,
            baseRateAtOriginationBps: 500,
            marginBps: 250,
            fixedRateBps: 500,
            floating: false,
            graceRoundsLeft: 3,
          },
        ],
        feed: addFeed(state, 'Đã nhận gói ưu đãi 150.000.000 VND.'),
      }
    }

    case 'take_unsecured_loan': {
      if (state.phase !== 'playing' || state.actionsLeft <= 0 || state.creditScore < 450 || state.macro.systemCredit === 'frozen') return state
      const nw = Math.max(0, computeNetWorth(state))
      const grade = computeCreditGrade(state.creditScore)
      const pct = grade === 'A' ? 0.4 : grade === 'B' ? 0.3 : grade === 'C' ? 0.2 : 0.1
      const maxCap = Math.max(20_000_000, Math.round(nw * pct))
      const amount = clamp(Math.round(action.amount), 0, maxCap)
      if (amount <= 0) return state
      const fee = Math.round(amount * 0.01)
      return {
        ...state,
        cash: state.cash + amount - fee,
        actionsLeft: state.actionsLeft - 1,
        loans: [
          ...state.loans,
          {
            id: `loan-unsec-r${state.round}-${state.loans.length + 1}`,
            type: 'unsecured',
            label: `Vay tín chấp (V${state.round})`,
            principalOriginal: amount,
            balance: amount,
            baseRateAtOriginationBps: state.macro.baseRateBps,
            marginBps: creditMarginBps(state.creditScore) + 300,
            floating: true,
            graceRoundsLeft: 0,
          },
        ],
        feed: addFeed(state, `Vay tín chấp ${amount.toLocaleString('vi-VN')} VND.`),
      }
    }

    case 'take_black_loan': {
      if (state.round < 6) return state
      const amount = clamp(Math.round(action.amount), 10_000_000, 200_000_000)
      const fee = Math.round(amount * 0.03)
      return {
        ...state,
        cash: state.cash + amount - fee,
        creditScore: clamp(state.creditScore - 50, 300, 850),
        loans: [
          ...state.loans,
          {
            id: `loan-black-r${state.round}-${state.loans.length + 1}`,
            type: 'black',
            label: `Vay nóng Anh Hai Cầm (Hạn V${Math.min(8, state.round + 2)})`,
            principalOriginal: amount,
            balance: amount,
            baseRateAtOriginationBps: 2400,
            marginBps: 0,
            fixedRateBps: 2400,
            floating: false,
            graceRoundsLeft: 0,
            dueRound: Math.min(8, state.round + 2),
          },
        ],
        feed: addFeed(state, `Cảnh báo: Đã vay nóng ${amount.toLocaleString('vi-VN')} VND (6%/vòng, −50 Điểm tín dụng)!`),
      }
    }

    case 'repay_loan': {
      const loan = state.loans.find(l => l.id === action.loanId)
      if (!loan || action.amount <= 0 || state.cash <= 0) return state
      const repayAmount = Math.min(loan.balance, Math.round(action.amount))
      const earlyPenalty = loan.graceRoundsLeft > 0 ? Math.round(repayAmount * 0.015) : 0
      const totalCost = repayAmount + earlyPenalty
      if (state.cash < totalCost) return state

      const paidFull = repayAmount >= loan.balance
      const tenPctOrMore = repayAmount >= loan.balance * 0.1
      const nextLoans = paidFull
        ? state.loans.filter(l => l.id !== loan.id)
        : state.loans.map(l => (l.id === loan.id ? { ...l, balance: l.balance - repayAmount } : l))

      let clearMarginCall = state.marginCall
      if (loan.propertyUid && state.marginCall?.propertyUid === loan.propertyUid) {
        const prop = state.properties.find(p => p.uid === loan.propertyUid)
        if (prop) {
          const remainingPropDebt = nextLoans.filter(l => l.propertyUid === prop.uid).reduce((s, l) => s + l.balance, 0)
          if (prop.currentPrice > 0 && remainingPropDebt / prop.currentPrice < 0.80) {
            clearMarginCall = null
          }
        }
      }

      const scoreBoost = paidFull ? 12 : tenPctOrMore ? 8 : 0
      return {
        ...state,
        cash: state.cash - totalCost,
        loans: nextLoans,
        marginCall: clearMarginCall,
        creditScore: clamp(state.creditScore + scoreBoost, 300, 850),
        feed: addFeed(state, `Trả nợ ${repayAmount.toLocaleString('vi-VN')} VND cho "${loan.label}"${paidFull ? ' (Tất toán +12 Điểm TD)' : ''}.`),
      }
    }

    case 'deposit_savings': {
      const amount = Math.min(state.cash, Math.max(0, Math.round(action.amount)))
      if (amount <= 0) return state
      return {
        ...state,
        cash: state.cash - amount,
        savings: state.savings + amount,
        feed: addFeed(state, `Gửi tiết kiệm an toàn ${amount.toLocaleString('vi-VN')} VND.`),
      }
    }

    case 'withdraw_savings': {
      const amount = Math.min(state.savings, Math.max(0, Math.round(action.amount)))
      if (amount <= 0) return state
      return {
        ...state,
        savings: state.savings - amount,
        cash: state.cash + amount,
        feed: addFeed(state, `Rút tiết kiệm ${amount.toLocaleString('vi-VN')} VND về tiền mặt.`),
      }
    }

    case 'inspect_legal': {
      if (state.phase !== 'playing' || state.actionsLeft <= 0 || state.cash < 8_000_000) return state
      const prop = state.properties.find(p => p.uid === action.propertyUid)
      if (!prop || prop.legalInspected) return state
      return {
        ...state,
        cash: state.cash - 8_000_000,
        actionsLeft: state.actionsLeft - 1,
        legalInspectionsCount: state.legalInspectionsCount + 1,
        properties: state.properties.map(p =>
          p.uid === prop.uid ? { ...p, legalInspected: true, legalVerifiedSafe: p.legal !== 'handwritten' && p.legal !== 'planning_hold' } : p,
        ),
        feed: addFeed(state, `Đã thẩm định pháp lý "${prop.name}" (−8M): ${prop.legal === 'pink_book' || prop.legal === 'red_book' ? 'Hồ sơ chuẩn.' : 'Có rủi ro pháp lý cao!'}`),
      }
    }

    case 'renovate_property': {
      const prop = state.properties.find(p => p.uid === action.propertyUid)
      if (!prop || !canRenovateProperty(state, prop)) return state
      const cost = computeRenovationCost(prop)
      const currentLevel = prop.renovationLevel ?? 0
      const nextLevel = (currentLevel + 1) as 1 | 2
      const valuationMult = nextLevel === 1 ? 1.10 : 1.18 / 1.10
      const updatedPrice = Math.round(prop.currentPrice * valuationMult)

      return {
        ...state,
        cash: state.cash - cost,
        actionsLeft: state.actionsLeft - 1,
        properties: state.properties.map(p =>
          p.uid === prop.uid
            ? {
                ...p,
                currentPrice: updatedPrice,
                renovationLevel: nextLevel,
                lastRenovatedRound: state.round,
              }
            : p,
        ),
        feed: addFeed(state, `Cải tạo Cấp ${nextLevel} "${prop.name}" (−${cost.toLocaleString('vi-VN')} VND): tăng giá định giá & tiền thuê.`),
      }
    }

    case 'set_lease_mode': {
      if (state.phase !== 'playing') return state
      const prop = state.properties.find(p => p.uid === action.propertyUid)
      if (!prop || prop.rentYieldBps <= 0 || prop.isSunrise || prop.frozenUntilRound >= state.round) return state
      if (state.pendingSales.some(s => s.propertyUid === prop.uid)) return state
      const currentMode = prop.leaseMode ?? 'short_term'
      if (currentMode === action.leaseMode) return state

      if (action.leaseMode === 'long_term') {
        const lockUntil = state.round + 2
        return {
          ...state,
          properties: state.properties.map(p =>
            p.uid === prop.uid ? { ...p, leaseMode: 'long_term', leaseLockedUntilRound: lockUntil } : p,
          ),
          feed: addFeed(state, `Chuyển "${prop.name}" sang HĐ Dài hạn (95% tiền thuê ổn định, khóa đến V${lockUntil}).`),
        }
      }

      if (state.round < (prop.leaseLockedUntilRound ?? 0)) return state
      return {
        ...state,
        properties: state.properties.map(p =>
          p.uid === prop.uid ? { ...p, leaseMode: 'short_term', leaseLockedUntilRound: 0 } : p,
        ),
        feed: addFeed(state, `Chuyển "${prop.name}" về Thuê Ngắn hạn (linh hoạt theo thanh khoản thị trường).`),
      }
    }

    case 'end_round': {
      if (state.phase !== 'playing') return state
      let next: RealEstateRunState = {
        ...state,
        properties: state.properties.map(p => ({ ...p })),
        loans: state.loans.map(l => ({ ...l })),
      }
      const netWorthBefore = computeNetWorth(next)

      // 1. Settle queued normal sales scheduled for this round end
      let salesProceeds = 0
      for (const sale of next.pendingSales) {
        const prop = next.properties.find(p => p.uid === sale.propertyUid)
        if (!prop) continue
        next.properties = next.properties.filter(p => p.uid !== sale.propertyUid)
        const cashBefore = next.cash
        next = liquidateAttachedLoans(next, sale.propertyUid, sale.netProceeds, false)
        salesProceeds += Math.max(0, next.cash - cashBefore)
      }
      next.pendingSales = []

      // 2. Collect rent income & savings interest
      let rentIncome = 0
      let maintenanceAndTax = 0
      for (const prop of next.properties) {
        if (prop.frozenUntilRound >= next.round) continue
        rentIncome += computeEffectiveRoundRent(next, prop)
        maintenanceAndTax += computeEffectiveRoundMaintenance(prop)
      }
      const savingsInterest = Math.round(next.savings * ((next.macro.baseRateBps * 0.6) / 40_000))

      // 3. Loan interest + principal amortization
      let interestPaid = 0
      let principalPaid = 0
      for (const loan of next.loans) {
        const rateBps = loanAnnualRateBps(loan, next)
        const interest = Math.round((loan.balance * rateBps) / 40_000)
        interestPaid += interest
        if (loan.graceRoundsLeft > 0) {
          loan.graceRoundsLeft -= 1
          if (loan.graceRoundsLeft === 0) {
            loan.floating = true
            loan.fixedRateBps = undefined
          }
        } else if (loan.type !== 'black') {
          const prin = Math.min(loan.balance, Math.round(loan.principalOriginal * 0.02))
          principalPaid += prin
          loan.balance = Math.max(0, loan.balance - prin)
        }
      }
      next.loans = next.loans.filter(l => l.balance > 0)

      const operatingDelta = rentIncome + savingsInterest - maintenanceAndTax - interestPaid - principalPaid
      next.cash += operatingDelta

      // 4. Shortfall rescue from savings first, then emergency overdraft
      if (next.cash < 0 && next.savings > 0) {
        const draw = Math.min(next.savings, -next.cash)
        next.savings -= draw
        next.cash += draw
      }
      if (next.cash < 0) {
        const shortfall = -next.cash
        next.cash = 0
        next.latePayments += 1
        next.creditScore = clamp(next.creditScore - 25, 300, 850)
        next.loans.push({
          id: `loan-overdue-r${next.round}-${next.loans.length + 1}`,
          type: 'unsecured',
          label: `Nợ quá hạn V${next.round}`,
          principalOriginal: shortfall,
          balance: shortfall,
          baseRateAtOriginationBps: next.macro.baseRateBps,
          marginBps: 600,
          floating: true,
          graceRoundsLeft: 0,
        })
        next.feed = addFeed(next, `Trễ hạn thanh toán ${shortfall.toLocaleString('vi-VN')} VND (−25 Điểm tín dụng)!`)
      } else if (next.loans.length > 0) {
        next.creditScore = clamp(next.creditScore + 3, 300, 850)
      }

      // 5. Resolve overdue Margin Call from prior round
      if (next.marginCall && next.round >= next.marginCall.deadlineRound) {
        const target = next.properties.find(p => p.uid === next.marginCall!.propertyUid)
        if (target && computePropertyLtv(next, target) >= 0.85) {
          const forcedProceeds = Math.round(target.currentPrice * 0.75)
          next.properties = next.properties.filter(p => p.uid !== target.uid)
          next = liquidateAttachedLoans(next, target.uid, forcedProceeds, true)
          next.feed = addFeed(next, `Bị phát mại "${target.name}" chiết khấu −25% (−30 Điểm tín dụng)!`)
        } else {
          next.marginCall = null
        }
      }

      // 6. Check new Margin Calls (LTV >= 85%)
      if (!next.marginCall) {
        for (const prop of next.properties) {
          if (computePropertyLtv(next, prop) >= 0.85) {
            next.marginCall = { propertyUid: prop.uid, deadlineRound: next.round + 1 }
            next.marginCallCount += 1
            next.creditScore = clamp(next.creditScore - 30, 300, 850)
            next.feed = addFeed(next, `GỌI NỢ (Margin Call) tài sản "${prop.name}"! Xử lý trước hết vòng sau.`)
            break
          }
        }
      }

      // 7. Black loan foreclosure check
      const overdueBlack = next.loans.find(l => l.type === 'black' && l.dueRound !== undefined && next.round >= l.dueRound)
      if (overdueBlack) {
        next.blackLoanDefaulted = true
        const asset = next.properties[0]
        if (asset) {
          const seizeVal = Math.round(asset.currentPrice * 0.5)
          next.properties = next.properties.slice(1)
          const settled = Math.min(overdueBlack.balance, seizeVal)
          overdueBlack.balance -= settled
          next.loans = next.loans.filter(l => l.balance > 0)
          next.feed = addFeed(next, `Anh Hai Cầm tịch biên "${asset.name}" ở mức 50% giá do quá hạn vay nóng!`)
        }
      }

      // 8. Build cashflow report
      const netWorthAfter = computeNetWorth(next)
      const advisorNote = operatingDelta < 0 && netWorthAfter >= netWorthBefore
        ? 'Tài sản ròng tăng nhưng dòng tiền ròng âm: bạn đang sống nhờ tăng giá trên giấy.'
        : next.marginCall
          ? 'Đang bị Gọi nợ! Hãy trả bớt gốc hoặc bán bớt tài sản trước kỳ tới.'
          : operatingDelta >= 0
            ? 'Dòng tiền thuê & tiết kiệm dương giúp bạn an toàn qua biến động lãi suất.'
            : 'Kiểm soát chi phí lãi vay để tránh hụt tiền mặt vào cuối chu kỳ.'

      const report: RoundCashflowReport = {
        round: next.round,
        hpi: next.macro.hpi,
        rentIncome,
        salesProceeds,
        savingsInterest,
        interestPaid,
        principalPaid,
        maintenanceAndTax,
        netCashflow: operatingDelta + salesProceeds,
        netWorthBefore,
        netWorthAfter,
        creditScoreAfter: next.creditScore,
        advisorNote,
      }

      return {
        ...next,
        phase: 'round_report',
        lastRoundReport: report,
        reports: [...next.reports, report],
      }
    }

    case 'next_round': {
      if (state.phase !== 'round_report') return state
      if (state.round >= state.totalRounds) {
        return finalizeChapterOutcome(state)
      }
      const nextRound = state.round + 1
      const nextMacroTemplate = MACRO_SCRIPT[nextRound - 1]
      const prevHpi = state.macro.hpi
      const dHpi = (nextMacroTemplate.hpi - prevHpi) / prevHpi

      let nextRng = state.rng
      const updatedTilePrices: Record<number, number> = {}
      for (const tile of REAL_ESTATE_TILES) {
        if (tile.kind !== 'property' || !tile.basePrice) continue
        const prevPrice = state.tilePrices[tile.id] ?? tile.basePrice
        const beta = dHpi >= 0 ? (tile.betaUp ?? 1.0) : (tile.betaDown ?? 1.0)
        const [noiseVal, rngStep] = random(nextRng)
        nextRng = rngStep
        const noise = (noiseVal - 0.5) * 0.04
        const zoneShock = (state.zoneShockBps[tile.zone] ?? 0) / 10_000
        const rawDelta = clamp(dHpi * beta + zoneShock + noise, -0.35, 0.30)
        updatedTilePrices[tile.id] = Math.max(10_000_000, Math.round(prevPrice * (1 + rawDelta)))
      }

      const updatedProperties = state.properties.map(prop => {
        const beta = dHpi >= 0 ? prop.betaUp : prop.betaDown
        const [noiseVal, rngStep] = random(nextRng)
        nextRng = rngStep
        const noise = (noiseVal - 0.5) * 0.03
        const zoneShock = (state.zoneShockBps[prop.zone] ?? 0) / 10_000
        const delta = clamp(dHpi * beta + zoneShock + noise, -0.35, 0.30)
        let nextLegal = prop.legal
        let nextPrice = Math.max(10_000_000, Math.round(prop.currentPrice * (1 + delta)))

        // Resolve planning_hold on Round 3 & Round 6
        if (prop.legal === 'planning_hold' && (nextRound === 3 || nextRound === 6)) {
          const [planRoll, rngPlan] = random(nextRng)
          nextRng = rngPlan
          if (planRoll < 0.35) {
            nextPrice = Math.round(nextPrice * 1.8)
            nextLegal = 'red_book'
          }
        }
        return { ...prop, currentPrice: nextPrice, legal: nextLegal }
      })

      const nextState: RealEstateRunState = {
        ...state,
        rng: nextRng,
        round: nextRound,
        rolledThisRound: false,
        actionsLeft: state.maxActions,
        tilePrices: updatedTilePrices,
        zoneShockBps: { old_market: 0, new_residential: 0, commercial: 0, industrial: 0 },
        properties: updatedProperties,
        macro: { ...nextMacroTemplate, prevHpi },
        hpiHistory: [...state.hpiHistory, nextMacroTemplate.hpi],
        feed: addFeed(state, `Vòng ${nextRound}/8 (${nextMacroTemplate.phaseLabel}): HPI ${nextMacroTemplate.hpi} · Lãi ${(nextMacroTemplate.baseRateBps / 100).toFixed(1)}%/năm.`),
      }

      if (nextRound === 4) {
        return { ...nextState, phase: 'sunrise_miniboss', pendingNpc: sunriseModal() }
      }
      if (nextRound === 8) {
        return { ...nextState, phase: 'boss_wave', bossWave: makeBossWave(1, nextState) }
      }
      const npcScene = buildRoundNpcIfNeeded(nextState, nextRound)
      if (npcScene) {
        return { ...nextState, phase: 'intro_npc', pendingNpc: npcScene }
      }
      return { ...nextState, phase: 'playing' }
    }

    case 'resolve_boss_wave': {
      if (state.phase !== 'boss_wave' || !state.bossWave) return state
      const wave = state.bossWave.wave
      let next: RealEstateRunState = {
        ...state,
        properties: state.properties.map(p => ({ ...p })),
        loans: state.loans.map(l => ({ ...l })),
      }

      if (wave === 1) {
        if (action.choiceId === 'repay_half' && next.loans.length > 0 && next.cash > 0) {
          const target = next.loans[0]
          const pay = Math.min(next.cash, Math.round(target.balance * 0.5))
          next.cash -= pay
          target.balance -= pay
          next.loans = next.loans.filter(l => l.balance > 0)
          next.feed = addFeed(next, `Sóng 1: Trả bớt ${pay.toLocaleString('vi-VN')} VND giảm áp lực lãi suất.`)
        } else if (action.choiceId === 'fix_rate' && next.cash >= 10_000_000) {
          next.cash -= 10_000_000
          next.loans = next.loans.map(l => ({ ...l, floating: false, fixedRateBps: 1100 }))
          next.feed = addFeed(next, 'Sóng 1: Đã chốt lãi cố định 11%/năm cho các khoản vay.')
        }
        return { ...next, bossWave: makeBossWave(2, next) }
      }

      if (wave === 2) {
        next.properties = next.properties.map(p => ({ ...p, currentPrice: Math.round(p.currentPrice * 0.94) }))
        if (action.choiceId === 'pay_debt' && next.loans.length > 0 && next.cash > 0) {
          const target = next.loans[0]
          const pay = Math.min(next.cash, target.balance)
          next.cash -= pay
          target.balance -= pay
          next.loans = next.loans.filter(l => l.balance > 0)
        } else if (action.choiceId === 'fire_sell' && next.properties.length > 0) {
          const sold = next.properties[0]
          const proceeds = Math.round(sold.currentPrice * 0.30 * 0.75)
          next.properties = next.properties.slice(1)
          next = liquidateAttachedLoans(next, sold.uid, proceeds, false)
        }
        return { ...next, bossWave: makeBossWave(3, next) }
      }

      if (wave === 3) {
        if (action.choiceId === 'black_loan_100') {
          next.cash += 97_000_000
          next.creditScore = clamp(next.creditScore - 50, 300, 850)
          next.loans.push({
            id: 'loan-black-boss',
            type: 'black',
            label: 'Vay nóng khẩn cấp V8',
            principalOriginal: 100_000_000,
            balance: 100_000_000,
            baseRateAtOriginationBps: 2400,
            marginBps: 0,
            fixedRateBps: 2400,
            floating: false,
            graceRoundsLeft: 0,
          })
          next.feed = addFeed(next, 'Sóng 3: Nhận 97M vay nóng (−50 Điểm tín dụng).')
        } else if (action.choiceId === 'hold_steady') {
          next.feed = addFeed(next, 'Sóng 3: Giữ vững tâm lý qua điểm đóng băng thanh khoản.')
        }
        return { ...next, bossWave: makeBossWave(4, next) }
      }

      // Wave 4: Foreclosure auction or finish
      if (action.choiceId === 'buy_lot' && action.lotId) {
        const lot = next.bossWave?.foreclosureLots?.find(l => l.id === action.lotId)
        if (!lot || next.cash < lot.auctionPrice) return state
        next.cash -= lot.auctionPrice
        next.bottomBoughtCount += 1
        next.properties.push({
          uid: `foreclosure-${lot.id}-${next.properties.length}`,
          tileId: lot.zone === 'old_market' ? 5 : 16,
          name: lot.name,
          zone: lot.zone,
          propertyClass: lot.propertyClass,
          purchasePrice: lot.auctionPrice,
          purchaseRound: 8,
          currentPrice: lot.marketValue,
          rentYieldBps: lot.rentYieldBps,
          maintenanceBps: 22,
          legal: 'pink_book',
          legalInspected: true,
          legalVerifiedSafe: true,
          betaUp: 1.0,
          betaDown: 0.7,
          liquidityRounds: 2,
          frozenUntilRound: 0,
          isForeclosure: true,
          renovationLevel: 0,
          lastRenovatedRound: 0,
          leaseMode: 'short_term',
          leaseLockedUntilRound: 0,
        })
        const remainingLots = next.bossWave!.foreclosureLots!.filter(l => l.id !== lot.id)
        return {
          ...next,
          bossWave: { ...next.bossWave!, foreclosureLots: remainingLots },
          feed: addFeed(next, `Săn đáy thành công "${lot.name}" với giá ${lot.auctionPrice.toLocaleString('vi-VN')} VND!`),
        }
      }

      return finalizeChapterOutcome(next)
    }

    default:
      return state
  }
}

export function getRealEstateCoachBrief(state: RealEstateRunState) {
  return analyzeRealEstateState(state)
}

export function isRealEstateRunState(value: unknown): value is RealEstateRunState {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<RealEstateRunState>
  return candidate.schemaVersion === 3
    && candidate.chapterId === 'chapter-2'
    && typeof candidate.seed === 'string'
    && Number.isInteger(candidate.round)
    && candidate.round! >= 1
    && candidate.round! <= 8
    && Number.isInteger(candidate.position)
    && candidate.position! >= 0
    && candidate.position! < REAL_ESTATE_TILES.length
    && Array.isArray(candidate.properties)
    && Array.isArray(candidate.loans)
    && Number.isSafeInteger(candidate.cash)
}
