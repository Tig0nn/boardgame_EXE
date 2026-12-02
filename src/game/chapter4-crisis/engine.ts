import { hashSeed, random } from '../random.ts'
import { generateGameSeed } from '../seed.ts'
import { analyzeCrisisState } from './coach.ts'
import { CRISIS_RATES, CRISIS_ROUND_SCRIPTS, CRISIS_STANCES, CRISIS_TILES, CRISIS_WIN_GOALS } from './data.ts'
import type {
  CrisisAction,
  CrisisEncounter,
  CrisisEncounterChoice,
  CrisisLedgerEntry,
  CrisisRoundReport,
  CrisisRunState,
  CrisisTile,
} from './types.ts'

const STARTING_DEFAULT_CASH = 185_000_000

const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`
const shortM = (value: number) => {
  const m = value / 1_000_000
  return `${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '')}M`
}

export function computeCrisisGrossAssets(
  state: Pick<CrisisRunState, 'cash' | 'termDeposit' | 'treasuryBond' | 'usdReserve' | 'goldChi' | 'illiquidAsset' | 'usdRateVnd' | 'goldPriceVnd'>,
): number {
  return (
    state.cash
    + state.termDeposit
    + state.treasuryBond
    + Math.round(state.usdReserve * state.usdRateVnd)
    + Math.round(state.goldChi * state.goldPriceVnd)
    + state.illiquidAsset
  )
}

export function computeCrisisNetWorth(
  state: Pick<
    CrisisRunState,
    'cash' | 'termDeposit' | 'treasuryBond' | 'usdReserve' | 'goldChi' | 'illiquidAsset' | 'usdRateVnd' | 'goldPriceVnd' | 'debt' | 'pendingObligations'
  >,
): number {
  return computeCrisisGrossAssets(state) - state.debt - (state.pendingObligations ?? 0)
}

export function computeCrisisDebtRatio(
  state: Pick<
    CrisisRunState,
    'cash' | 'termDeposit' | 'treasuryBond' | 'usdReserve' | 'goldChi' | 'illiquidAsset' | 'usdRateVnd' | 'goldPriceVnd' | 'debt'
  >,
): number {
  const gross = computeCrisisGrossAssets(state)
  if (gross <= 0) return state.debt > 0 ? 1 : 0
  return Math.min(2, state.debt / gross)
}

export function computeCrisisGoalNetWorth(state: Pick<CrisisRunState, 'startingNetWorth'>): number {
  return Math.max(
    CRISIS_WIN_GOALS.minNetWorthFloor,
    Math.round(Math.max(0, state.startingNetWorth) * CRISIS_WIN_GOALS.minGrowthRatio),
  )
}

export function computeCrisisLiquidationCash(
  state: Pick<
    CrisisRunState,
    'cash' | 'termDeposit' | 'treasuryBond' | 'usdReserve' | 'goldChi' | 'illiquidAsset' | 'usdRateVnd' | 'goldPriceVnd' | 'illiquidDiscountPct'
  >,
): number {
  const usdNet = Math.round(state.usdReserve * state.usdRateVnd * (1 - CRISIS_RATES.usdSellSpreadPct))
  const goldNet = Math.round(state.goldChi * state.goldPriceVnd * (1 - CRISIS_RATES.goldSellSpreadPct))
  const illiquidNet = Math.round(state.illiquidAsset * (1 - state.illiquidDiscountPct / 100))
  return state.cash + state.termDeposit + state.treasuryBond + usdNet + goldNet + illiquidNet
}

export function computeCrisisBridgeLoanLimit(
  state: Pick<CrisisRunState, 'cash' | 'termDeposit' | 'treasuryBond' | 'usdReserve' | 'goldChi' | 'illiquidAsset' | 'usdRateVnd' | 'goldPriceVnd'>,
): number {
  return Math.max(0, Math.round(computeCrisisGrossAssets(state) * CRISIS_RATES.bridgeLoanMaxLtv))
}

function addFeed(state: CrisisRunState, msg: string): string[] {
  return [msg, ...state.feed].slice(0, 8)
}

function appendLedger(
  before: CrisisRunState,
  after: CrisisRunState,
  meta: {
    tileName: string
    kind: CrisisLedgerEntry['kind']
    title: string
    decision: string
    note: string
  },
): CrisisRunState {
  const prevLedger = after.ledger ?? before.ledger ?? []
  const seq = (prevLedger[0]?.seq ?? 0) + 1
  const entry: CrisisLedgerEntry = {
    seq,
    round: after.round,
    tileName: meta.tileName,
    kind: meta.kind,
    title: meta.title,
    decision: meta.decision,
    cashBefore: before.cash,
    cashAfter: after.cash,
    cashDelta: after.cash - before.cash,
    debtAfter: after.debt,
    netWorthAfter: computeCrisisNetWorth(after),
    note: meta.note,
  }
  return {
    ...after,
    ledger: [entry, ...prevLedger].slice(0, 40),
  }
}

function makeRng(seed: string, salt: string) {
  return hashSeed(`${seed}|ch4-crisis|${salt}`)
}

export function createCrisisRun(
  seed = '',
  carryover?: { startingCash?: number; initialDebt?: number },
): CrisisRunState {
  const internalSeed = seed.trim() || generateGameSeed()
  const cash = Number.isFinite(carryover?.startingCash)
    ? Math.max(0, Math.round(carryover!.startingCash!))
    : STARTING_DEFAULT_CASH
  const debt = Number.isFinite(carryover?.initialDebt)
    ? Math.max(0, Math.round(carryover!.initialDebt!))
    : 20_000_000
  const script1 = CRISIS_ROUND_SCRIPTS[0]
  const startingIlliquid = 30_000_000
  const startingNetWorth = cash + startingIlliquid - debt

  return {
    schemaVersion: 2,
    chapterId: 'chapter-4',
    seed: internalSeed,
    rollCount: 0,
    stanceId: null,
    stanceName: '',
    round: 1,
    totalRounds: CRISIS_WIN_GOALS.totalRounds,
    position: 0,
    lastDice: null,
    phase: 'setup',
    outcome: null,
    rankTitle: '',
    score: 0,
    startingNetWorth,
    cash,
    termDeposit: 0,
    treasuryBond: 0,
    usdReserve: 0,
    goldChi: 0,
    illiquidAsset: startingIlliquid,
    debt,
    debtFixedRate: false,
    pendingObligations: 0,
    missedObligations: 0,
    usdRateVnd: script1.usdRateVnd,
    goldPriceVnd: script1.goldPriceVnd,
    floatingRatePct: script1.floatingRatePct,
    illiquidDiscountPct: script1.illiquidDiscountPct,
    reports: [],
    lastRoundReport: null,
    pendingEncounter: null,
    ledger: [],
    feed: [`Khởi đầu Chương 4 với ${vnd(cash)} tiền mặt, ${vnd(startingIlliquid)} tài sản góp vốn & ${vnd(debt)} nợ mang theo.`],
    clues: [script1.clue],
  }
}

export function isCrisisRunState(value: unknown): value is CrisisRunState {
  if (!value || typeof value !== 'object') return false
  const s = value as Partial<CrisisRunState>
  return (
    s.schemaVersion === 2
    && s.chapterId === 'chapter-4'
    && typeof s.seed === 'string'
    && typeof s.round === 'number'
    && typeof s.position === 'number'
    && typeof s.cash === 'number'
    && typeof s.debt === 'number'
    && typeof s.phase === 'string'
    && Array.isArray(s.reports)
    && Array.isArray(s.ledger)
  )
}

function buildTileEncounter(state: CrisisRunState, tile: CrisisTile): CrisisEncounter {
  const rng = makeRng(state.seed, `tile-${state.round}-${state.rollCount}-${tile.id}`)
  const encId = `${tile.kind}-${state.round}-${state.rollCount}-${tile.id}`
  const script = CRISIS_ROUND_SCRIPTS[state.round - 1] ?? CRISIS_ROUND_SCRIPTS[0]
  const debtRatio = computeCrisisDebtRatio(state)

  switch (tile.kind) {
    case 'gold': {
      const price = state.goldPriceVnd
      const cost2 = price * 2
      const halfChi = Math.max(1, Math.floor(state.goldChi / 2))
      const choices: CrisisEncounterChoice[] = [
        {
          id: 'buy_2chi',
          label: `Mua 2 chỉ Vàng SJC (−${shortM(cost2)})`,
          detail: 'Tài sản trú ẩn thực tế, 0% phí khi giao dịch tại ô.',
          cost: cost2,
          impactChips: ['+2 chỉ Vàng', '0% phí'],
        },
      ]
      if (state.goldChi >= 1) {
        const sellNet = Math.round(halfChi * price * (1 - CRISIS_RATES.goldSellSpreadPct))
        choices.push({
          id: 'sell_half',
          label: `Bán ${halfChi} chỉ Vàng lấy tiền mặt (+${shortM(sellNet)})`,
          detail: 'Chốt lời phòng thủ tăng đệm thanh khoản VND (spread 1,5%).',
          gain: sellNet,
          impactChips: [`−${halfChi} chỉ Vàng`, 'Tăng tiền mặt'],
        })
      }
      choices.push({ id: 'skip', label: 'Giữ nguyên vị thế Vàng', detail: 'Đi tiếp không giao dịch.', impactChips: ['Giữ nguyên'] })
      return {
        id: encId,
        tileId: tile.id,
        kind: 'gold',
        title: tile.name,
        description: `Giá Vàng SJC hiện ở ${(price / 1_000_000).toFixed(2).replace('.', ',')}M/chỉ giữa bối cảnh lạm phát ${script.cpiPct}%. Bạn tự chọn số chỉ cần mua hoặc bán.`,
        facts: [
          { label: 'Giá SJC', value: `${(price / 1_000_000).toFixed(2).replace('.', ',')}M/chỉ` },
          { label: 'Đang giữ', value: `${state.goldChi} chỉ` },
          { label: 'Tiền mặt', value: shortM(state.cash), tone: state.cash >= 30_000_000 ? 'positive' : 'negative' },
        ],
        choices,
      }
    }

    case 'usd': {
      const rate = state.usdRateVnd
      const cost500 = 500 * rate
      const sellUnits = state.usdReserve >= 200 ? Math.floor(state.usdReserve / 2) : state.usdReserve
      const choices: CrisisEncounterChoice[] = [
        {
          id: 'buy_500usd',
          label: `Mua 500 USD phòng thủ tỷ giá (−${shortM(cost500)})`,
          detail: `Tỷ giá ${rate.toLocaleString('vi-VN')} đ/USD · 0% phí tại ô.`,
          cost: cost500,
          impactChips: ['+500 USD', '0% phí'],
        },
      ]
      if (sellUnits >= 100) {
        const net = Math.round(sellUnits * rate * (1 - CRISIS_RATES.usdSellSpreadPct))
        choices.push({
          id: 'sell_half',
          label: `Bán ${sellUnits.toLocaleString('vi-VN')} USD về VND (+${shortM(net)})`,
          detail: 'Chuyển đổi về VND thanh khoản (spread 1%).',
          gain: net,
          impactChips: [`−${sellUnits} USD`, 'Tăng VND'],
        })
      }
      choices.push({ id: 'skip', label: 'Không đổi ngoại tệ', detail: 'Giữ nguyên cơ cấu tiền tệ.', impactChips: ['Giữ nguyên'] })
      return {
        id: encId,
        tileId: tile.id,
        kind: 'usd',
        title: tile.name,
        description: `Tỷ giá USD đang ở ${rate.toLocaleString('vi-VN')} VND/USD. Dự trữ ngoại tệ giúp phòng vệ khi VND mất giá.`,
        facts: [
          { label: 'Tỷ giá USD', value: `${rate.toLocaleString('vi-VN')}đ` },
          { label: 'Đang giữ', value: `${state.usdReserve.toLocaleString('vi-VN')} USD` },
          { label: 'Tiền mặt', value: shortM(state.cash) },
        ],
        choices,
      }
    }

    case 'treasury': {
      const choices: CrisisEncounterChoice[] = [
        {
          id: 'buy_20m',
          label: 'Mua 20M Trái Phiếu Kho Bạc (2,1%/quý)',
          detail: 'Lãi suất an toàn bậc cao ~8,4%/năm, rút thanh khoản 0% phí.',
          cost: 20_000_000,
          impactChips: ['Kho bạc +20M', '+420k/quý'],
        },
      ]
      if (state.treasuryBond > 0) {
        choices.push({
          id: 'sell_all',
          label: `Thanh khoản toàn bộ Kho Bạc (+${shortM(state.treasuryBond)})`,
          detail: 'Chuyển ngay về tiền mặt VND 0% phí.',
          gain: state.treasuryBond,
          impactChips: ['Thanh khoản 100%'],
        })
      }
      choices.push({ id: 'skip', label: 'Đi tiếp không giao dịch', detail: 'Giữ nguyên Kho Bạc hiện tại.', impactChips: ['Giữ nguyên'] })
      return {
        id: encId,
        tileId: tile.id,
        kind: 'treasury',
        title: tile.name,
        description: 'Trái phiếu Kho bạc là công cụ trú ẩn vừa sinh lãi 2,1%/quý vừa giữ được thanh khoản nhanh khi thiếu tiền mặt.',
        facts: [
          { label: 'Kho bạc hiện có', value: shortM(state.treasuryBond), tone: 'positive' },
          { label: 'Lợi suất/quý', value: '2,1%' },
          { label: 'Tiền mặt', value: shortM(state.cash) },
        ],
        choices,
      }
    }

    case 'illiquid': {
      const discount = state.illiquidDiscountPct
      const choices: CrisisEncounterChoice[] = [
        {
          id: 'buy_20m_disc',
          label: `Mua gom chiết khấu ${discount}% (chi 20M)`,
          detail: `Ghi nhận giá trị sổ sách +${shortM(Math.round(20_000_000 / (1 - discount / 100)))} nếu đủ đệm tiền giữ qua bão.`,
          cost: 20_000_000,
          impactChips: [`Chiết khấu ${discount}%`, 'Kém thanh khoản'],
        },
      ]
      if (state.illiquidAsset > 0) {
        const halfBook = Math.min(state.illiquidAsset, Math.max(10_000_000, Math.round(state.illiquidAsset / 2)))
        const net = Math.round(halfBook * (1 - discount / 100))
        choices.push({
          id: 'sell_half_illiquid',
          label: `Bán gấp ${shortM(halfBook)} tài sản kẹt vốn (+${shortM(net)})`,
          detail: `Chịu chiết khấu thanh khoản ${discount}% để giải phóng tiền mặt trả nợ/chi phí.`,
          gain: net,
          impactChips: [`−${discount}% chiết khấu`, `+${shortM(net)} cash`],
        })
      }
      choices.push({ id: 'skip', label: 'Giữ nguyên tài sản hiện tại', detail: 'Không mua thêm hay cắt lỗ.', impactChips: ['Giữ nguyên'] })
      return {
        id: encId,
        tileId: tile.id,
        kind: 'illiquid',
        title: tile.name,
        description: `Thị trường đóng băng khiến việc bán gấp tài sản kẹt vốn chịu chiết khấu ${discount}%. Hãy cân nhắc giữa giữ dài hạn hay cắt lỗ lấy tiền mặt.`,
        facts: [
          { label: 'TS kẹt vốn', value: shortM(state.illiquidAsset) },
          { label: 'Chiết khấu bán gấp', value: `${discount}%`, tone: 'negative' },
          { label: 'Đệm tiền mặt', value: shortM(state.cash), tone: state.cash >= 30_000_000 ? 'positive' : 'negative' },
        ],
        choices,
      }
    }

    case 'bank': {
      const room = Math.max(0, computeCrisisBridgeLoanLimit(state) - state.debt)
      const choices: CrisisEncounterChoice[] = [
        {
          id: 'bank_deposit',
          label: 'Gửi Kỳ Hạn +20M (1,8%/quý)',
          detail: 'Sinh lãi 1,8%/quý; rút trước hạn trong quý chịu phí 2%.',
          cost: 20_000_000,
          impactChips: ['Kỳ hạn +20M'],
        },
      ]
      if (state.termDeposit > 0) {
        choices.push({
          id: 'bank_withdraw',
          label: `Rút hết Kỳ Hạn (+${shortM(Math.round(state.termDeposit * (1 - CRISIS_RATES.termEarlyPenaltyPct)))})`,
          detail: 'Rút trước hạn chịu phí phá kỳ 2% để bổ sung tiền mặt khẩn cấp.',
          gain: Math.round(state.termDeposit * (1 - CRISIS_RATES.termEarlyPenaltyPct)),
          impactChips: ['Phí rút sớm 2%'],
        })
      }
      if (state.debt > 0) {
        const rp = Math.min(state.debt, 15_000_000)
        choices.push({
          id: 'bank_repay',
          label: `Trả bớt nợ gốc −${shortM(rp)}`,
          detail: `Giảm áp lực lãi ${state.debtFixedRate ? '1,9%' : `${state.floatingRatePct.toFixed(1)}%`}/quý và hạ tỷ lệ nợ.`,
          cost: rp,
          impactChips: [`Nợ −${shortM(rp)}`],
        })
      }
      if (!state.debtFixedRate && state.debt > 0) {
        choices.push({
          id: 'bank_fix_rate',
          label: 'Chốt lãi suất cố định 1,9%/quý (phí 3M)',
          detail: 'Chặn đứng rủi ro lãi suất thả nổi leo thang trong các quý tiếp theo.',
          cost: CRISIS_RATES.restructureFeeVnd,
          impactChips: ['Khóa lãi 1,9%', '−3M phí'],
        })
      }
      if (room >= 10_000_000) {
        choices.push({
          id: 'bank_bridge_loan',
          label: 'Vay cầu nối thanh khoản +15M',
          detail: 'Chỉ nên dùng nếu thật sự thiếu tiền mặt vượt nghĩa vụ đáo hạn.',
          gain: Math.min(15_000_000, room),
          impactChips: ['Nợ tăng', 'Thanh khoản ngay'],
        })
      }
      if ((state.pendingObligations ?? 0) > 0) {
        choices.push({
          id: 'bank_clear_obl',
          label: `Tất toán nghĩa vụ hoãn (${shortM(state.pendingObligations)})`,
          detail: 'Thanh toán xong nghĩa vụ trước Chốt Quý.',
          cost: state.pendingObligations,
          impactChips: ['Xóa nghĩa vụ'],
        })
      }
      choices.push({ id: 'skip', label: 'Không giao dịch Ngân hàng', detail: 'Giữ nguyên cấu trúc nợ & tiền gửi.', impactChips: ['Giữ nguyên'] })
      return {
        id: encId,
        tileId: tile.id,
        kind: 'bank',
        title: tile.name,
        description: `Ngân hàng Đảo Nợ cho phép bạn tự nhập số tiền (Triệu VND) để trả gốc, gửi/rút kỳ hạn, vay cầu nối hoặc khóa lãi suất cố định 1,9%/quý.`,
        facts: [
          { label: 'Lãi suất hiện tại', value: state.debtFixedRate ? 'Cố định 1,9%' : `Thả nổi ${state.floatingRatePct.toFixed(1)}%`, tone: state.debtFixedRate ? 'positive' : 'negative' },
          { label: 'Dư nợ / TS', value: `${(debtRatio * 100).toFixed(0)}%`, tone: debtRatio <= 0.4 ? 'positive' : 'negative' },
          { label: 'Kỳ hạn', value: shortM(state.termDeposit) },
        ],
        choices,
      }
    }

    case 'obligation': {
      const due = 10_000_000 + Math.round(random(rng)[0] * 3) * 2_000_000
      return {
        id: encId,
        tileId: tile.id,
        kind: 'obligation',
        title: tile.name,
        description: `Đến hạn thanh toán ${vnd(due)} chi phí vận hành & hợp đồng dịch vụ thiết yếu trong khủng hoảng.`,
        facts: [
          { label: 'Khoản phải trả', value: vnd(due), tone: 'negative' },
          { label: 'Tiền mặt hiện có', value: vnd(state.cash), tone: state.cash >= due ? 'positive' : 'negative' },
        ],
        choices: [
          {
            id: 'obl_pay_now',
            label: `Thanh toán ngay ${shortM(due)}`,
            detail: 'Giữ hồ sơ tín dụng sạch (0 lần trễ nghĩa vụ).',
            cost: due,
            impactChips: ['Đúng hạn', '0 phạt'],
          },
          {
            id: 'obl_defer',
            label: `Khất nợ về Chốt Quý (+${shortM(Math.round(due * 1.15))})`,
            detail: 'Phải gánh thêm 15% phí trễ hạn và ghi nhận 1 lần chậm nghĩa vụ.',
            impactChips: ['+1 lần trễ hạn', 'Phí 15%'],
          },
        ],
      }
    }

    case 'stress_test': {
      const passBuffer = state.cash >= CRISIS_WIN_GOALS.minCashBuffer
      const passDebt = debtRatio <= CRISIS_WIN_GOALS.maxDebtRatio
      return {
        id: encId,
        tileId: tile.id,
        kind: 'stress_test',
        title: tile.name,
        description: 'Kiểm định sức khỏe thanh khoản giữa chu kỳ khủng hoảng: cần giữ Đệm tiền mặt ≥ 30M và Tỷ lệ Nợ/Tài sản ≤ 40%.',
        facts: [
          { label: 'Đệm tiền mặt', value: `${shortM(state.cash)} / 30M`, tone: passBuffer ? 'positive' : 'negative' },
          { label: 'Tỷ lệ Nợ/TS', value: `${(debtRatio * 100).toFixed(0)}% / 40%`, tone: passDebt ? 'positive' : 'negative' },
        ],
        choices: [
          passBuffer && passDebt
            ? {
                id: 'stress_claim_bonus',
                label: `Đạt chuẩn kiểm định (+${shortM(CRISIS_RATES.stressTestBonusVnd)} hỗ trợ lãi)`,
                detail: 'Quỹ dự phòng thưởng thanh khoản cho danh mục an toàn.',
                gain: CRISIS_RATES.stressTestBonusVnd,
                impactChips: [`+${shortM(CRISIS_RATES.stressTestBonusVnd)}`],
              }
            : {
                id: 'stress_sell_treasury',
                label: state.treasuryBond >= 15_000_000
                  ? 'Thanh khoản nhanh 15M Kho bạc bổ sung đệm'
                  : 'Thanh lý bớt 15M tài sản kẹt vốn lấy tiền mặt',
                detail: 'Ưu tiên nâng đệm tiền mặt qua ngưỡng an toàn.',
                impactChips: ['Bổ sung tiền mặt'],
              },
          { id: 'skip', label: 'Ghi nhận báo cáo kiểm định', detail: 'Tiếp tục vòng cờ.', impactChips: ['Theo dõi'] },
        ],
      }
    }

    case 'macro_shock':
    default: {
      const rateJump = random(rng)[0] > 0.45
      if (rateJump) {
        return {
          id: encId,
          tileId: tile.id,
          kind: 'macro_shock',
          title: 'Biến Động Lãi Suất & Chi Phí',
          description: `Áp lực lạm phát đẩy lãi suất thả nổi tăng thêm +0,3%/quý. Bạn chọn tự bảo vệ chi phí bằng 5M hay chấp nhận mặt bằng lãi mới?`,
          facts: [
            { label: 'Lãi hiện tại', value: state.debtFixedRate ? 'Cố định 1,9%' : `${state.floatingRatePct.toFixed(1)}%` },
            { label: 'Dư nợ', value: shortM(state.debt) },
          ],
          choices: [
            {
              id: 'macro_hedge_5m',
              label: 'Chi 5M tái cấu trúc hợp đồng cung ứng (−5M)',
              detail: 'Chặn đà tăng lãi thả nổi + tăng giá trị Kho bạc +3M.',
              cost: 5_000_000,
              impactChips: ['Chặn tăng lãi', 'Kho bạc +3M'],
            },
            {
              id: 'macro_absorb',
              label: 'Chấp nhận mặt bằng lãi mới (+0,3%/quý)',
              detail: state.debtFixedRate ? 'Bạn đã khóa lãi cố định nên miễn nhiễm với cú tăng này.' : 'Áp lực lãi vay tăng lên vào cuối quý.',
              impactChips: [state.debtFixedRate ? 'Miễn nhiễm lãi' : 'Lãi +0,3%'],
            },
          ],
        }
      }
      const usdGain = Math.round(state.usdReserve * 300)
      return {
        id: encId,
        tileId: tile.id,
        kind: 'macro_shock',
        title: 'Sóng Tỷ Giá & Giá Vàng Biến Động',
        description: 'Đồng USD tăng +300đ/USD và Vàng SJC nhích thêm +250k/chỉ theo diễn biến quốc tế.',
        facts: [
          { label: 'Tác động USD', value: usdGain > 0 ? `+${shortM(usdGain)}` : '0đ', tone: usdGain > 0 ? 'positive' : 'neutral' },
          { label: 'Vàng giữ', value: `${state.goldChi} chỉ` },
        ],
        choices: [
          {
            id: 'macro_reprice',
            label: 'Cập nhật giá thị trường USD & Vàng mới',
            detail: 'USD +300đ/USD và Vàng SJC +250k/chỉ ngay lập tức.',
            impactChips: ['USD +300đ', 'Vàng +250k/chỉ'],
          },
          { id: 'skip', label: 'Đi tiếp trên bàn cờ', detail: 'Giữ nhịp quan sát.', impactChips: ['Tiếp tục'] },
        ],
      }
    }
  }
}

function settleQuarter(before: CrisisRunState): CrisisRunState {
  const script = CRISIS_ROUND_SCRIPTS[before.round - 1] ?? CRISIS_ROUND_SCRIPTS[0]
  const termYield = Math.round(before.termDeposit * CRISIS_RATES.termDepositQuarterlyRate)
  const treasuryYield = Math.round(before.treasuryBond * CRISIS_RATES.treasuryQuarterlyRate)
  const effectiveDebtRate = before.debtFixedRate
    ? CRISIS_RATES.fixedDebtQuarterlyRate
    : before.floatingRatePct / 100
  const debtInterestPaid = Math.round(before.debt * effectiveDebtRate)
  const obligationsPaid = before.pendingObligations ?? 0

  let cash = before.cash + script.operatingIncomeVnd + termYield + treasuryYield - script.operatingCostVnd - debtInterestPaid - obligationsPaid
  let treasuryBond = before.treasuryBond
  let termDeposit = before.termDeposit
  let illiquidAsset = before.illiquidAsset
  let debt = before.debt
  let missedThisRound = false

  if (cash < 0) {
    missedThisRound = true
    let need = -cash
    if (treasuryBond > 0) {
      const pull = Math.min(treasuryBond, need)
      treasuryBond -= pull
      need -= pull
    }
    if (need > 0 && termDeposit > 0) {
      const maxNet = Math.round(termDeposit * (1 - CRISIS_RATES.termEarlyPenaltyPct))
      const pullNet = Math.min(maxNet, need)
      const pullGross = Math.min(termDeposit, Math.ceil(pullNet / (1 - CRISIS_RATES.termEarlyPenaltyPct)))
      termDeposit -= pullGross
      need -= pullNet
    }
    if (need > 0 && illiquidAsset > 0) {
      const disc = 1 - before.illiquidDiscountPct / 100
      const maxNet = Math.round(illiquidAsset * disc)
      const pullNet = Math.min(maxNet, need)
      const pullBook = Math.min(illiquidAsset, Math.ceil(pullNet / disc))
      illiquidAsset -= pullBook
      need -= pullNet
    }
    if (need > 0) {
      debt += need
    }
    cash = 0
  }

  const nextStateBase: CrisisRunState = {
    ...before,
    cash,
    treasuryBond,
    termDeposit,
    illiquidAsset,
    debt,
    pendingObligations: 0,
    missedObligations: before.missedObligations + (missedThisRound ? 1 : 0),
    pendingEncounter: null,
  }

  const netWorthAfter = computeCrisisNetWorth(nextStateBase)
  const debtRatioAfter = computeCrisisDebtRatio(nextStateBase)
  const goalNetWorth = computeCrisisGoalNetWorth(nextStateBase)
  const brief = analyzeCrisisState(nextStateBase, netWorthAfter, debtRatioAfter, goalNetWorth)

  const report: CrisisRoundReport = {
    round: before.round,
    label: script.label,
    operatingIncome: script.operatingIncomeVnd,
    operatingCosts: script.operatingCostVnd,
    termYield,
    treasuryYield,
    debtInterestPaid,
    obligationsPaid,
    missedObligationThisRound: missedThisRound,
    netWorthAfter,
    debtRatioAfter,
    advisorSummary: `${brief.headline}: ${brief.bullets[0] ?? ''}`,
  }

  const isLastRound = before.round >= before.totalRounds
  const bankrupt = netWorthAfter < 0 || (missedThisRound && debtRatioAfter > 0.85)

  let phase: CrisisRunState['phase'] = 'round_report'
  let outcome: CrisisRunState['outcome'] = null
  let rankTitle = ''
  let score = before.score

  if (bankrupt || isLastRound) {
    phase = 'finished'
    const won = !bankrupt
      && nextStateBase.missedObligations === 0
      && netWorthAfter >= goalNetWorth
      && cash >= CRISIS_WIN_GOALS.minCashBuffer
      && debtRatioAfter <= CRISIS_WIN_GOALS.maxDebtRatio
    outcome = bankrupt ? 'bankrupt' : won ? 'won' : 'survived'
    rankTitle = bankrupt
      ? 'Mất Thanh Khoản Giữa Bão'
      : won
        ? 'Chiến Lược Gia Phòng Thủ Xuất Sắc'
        : 'Vượt Khủng Hoảng (Chưa Đạt Mốc An Toàn)'
    score = Math.max(0, Math.round(netWorthAfter / 1_000_000) + (won ? 100 : 20) - nextStateBase.missedObligations * 30)
  }

  const settled: CrisisRunState = {
    ...nextStateBase,
    phase,
    outcome,
    rankTitle,
    score,
    reports: [...before.reports, report],
    lastRoundReport: report,
    feed: addFeed(
      before,
      `Chốt ${script.label}: Tài sản ròng ${vnd(netWorthAfter)} · Đệm tiền ${vnd(cash)} (${missedThisRound ? 'Có thanh khoản khẩn cấp' : 'An toàn'}).`,
    ),
  }

  return appendLedger(before, settled, {
    tileName: CRISIS_TILES[0].shortName,
    kind: 'round_settlement',
    title: `Tổng kết ${script.label}`,
    decision: missedThisRound ? 'Bán/vay cưỡng bức bù thiếu hụt' : 'Chốt quý đúng hạn',
    note: `Lãi thu +${vnd(termYield + treasuryYield)} · Lãi nợ −${vnd(debtInterestPaid)} · Ròng ${vnd(netWorthAfter)}.`,
  })
}

export function reduceCrisisRun(state: CrisisRunState, action: CrisisAction): CrisisRunState {
  if (state.phase === 'finished') return state

  switch (action.type) {
    case 'select_stance': {
      if (state.phase !== 'setup') return state
      const spec = CRISIS_STANCES.find(s => s.id === action.stanceId)
      if (!spec) return state

      let next: CrisisRunState = {
        ...state,
        stanceId: spec.id,
        stanceName: spec.name,
        phase: 'rolling',
      }

      if (spec.id === 'balanced_shield') {
        const buyTreasury = Math.min(next.cash, 35_000_000)
        const buyTerm = Math.min(next.cash - buyTreasury, 25_000_000)
        next = {
          ...next,
          cash: next.cash - buyTreasury - buyTerm,
          treasuryBond: next.treasuryBond + buyTreasury,
          termDeposit: next.termDeposit + buyTerm,
        }
      } else if (spec.id === 'gold_usd_hedge') {
        const buyGoldChi = Math.min(3, Math.floor(next.cash / next.goldPriceVnd))
        const cashAfterGold = next.cash - buyGoldChi * next.goldPriceVnd
        const buyUsd = cashAfterGold >= 1000 * next.usdRateVnd ? 1000 : Math.floor(cashAfterGold / next.usdRateVnd / 100) * 100
        next = {
          ...next,
          cash: cashAfterGold - buyUsd * next.usdRateVnd,
          goldChi: next.goldChi + buyGoldChi,
          usdReserve: next.usdReserve + buyUsd,
        }
      }

      const withStartingNet: CrisisRunState = {
        ...next,
        startingNetWorth: computeCrisisNetWorth(next),
        feed: addFeed(next, `Chọn thế phòng thủ: ${spec.name}.`),
      }
      return appendLedger(state, withStartingNet, {
        tileName: 'Khai Chu Kỳ',
        kind: 'setup',
        title: 'Chiến lược phòng thủ ban đầu',
        decision: spec.name,
        note: spec.allocationSummary,
      })
    }

    case 'roll_dice': {
      if (state.phase !== 'rolling') return state
      const rollCount = state.rollCount + 1
      const rng = makeRng(state.seed, `dice-${rollCount}`)
      const dice = Math.floor(random(rng)[0] * 6) + 1
      const nextRaw = state.position + dice
      const crossedStart = nextRaw >= CRISIS_TILES.length
      const nextPos = nextRaw % CRISIS_TILES.length
      const movedState: CrisisRunState = {
        ...state,
        rollCount,
        lastDice: dice,
        position: nextPos,
      }

      if (crossedStart) {
        return settleQuarter(movedState)
      }

      const tile = CRISIS_TILES[nextPos] ?? CRISIS_TILES[0]
      if (tile.kind === 'start') {
        return settleQuarter(movedState)
      }
      const enc = buildTileEncounter(movedState, tile)
      return {
        ...movedState,
        phase: 'encounter',
        pendingEncounter: enc,
        feed: addFeed(movedState, `Gieo ${dice}: Dừng tại ${tile.name}.`),
      }
    }

    case 'resolve_encounter': {
      if (state.phase !== 'encounter' || !state.pendingEncounter) return state
      const enc = state.pendingEncounter
      const tileName = CRISIS_TILES[enc.tileId]?.shortName ?? 'Bàn cờ'
      const base: CrisisRunState = {
        ...state,
        pendingEncounter: null,
        phase: 'rolling',
      }
      const customAmt =
        typeof action.amountVnd === 'number' && Number.isFinite(action.amountVnd) && action.amountVnd > 0
          ? Math.round(action.amountVnd)
          : null
      const customUnits =
        typeof action.units === 'number' && Number.isFinite(action.units) && action.units > 0
          ? Math.floor(action.units)
          : null

      const finish = (after: CrisisRunState, decision: string, note: string): CrisisRunState =>
        appendLedger(state, after, {
          tileName,
          kind: enc.kind,
          title: enc.title,
          decision,
          note,
        })

      // Custom actions on interactive numeric tiles
      if (action.choiceId === 'custom_buy') {
        if (enc.kind === 'gold') {
          const units = customUnits ?? 0
          const cost = units * state.goldPriceVnd
          if (units < 1 || cost > base.cash) return state
          return finish(
            { ...base, cash: base.cash - cost, goldChi: base.goldChi + units, feed: addFeed(base, `Mua ${units} chỉ Vàng SJC (−${vnd(cost)}).`) },
            `Mua ${units} chỉ Vàng SJC (−${shortM(cost)})`,
            `Nắm giữ ${base.goldChi + units} chỉ Vàng.`,
          )
        }
        if (enc.kind === 'usd') {
          const units = customUnits ?? 0
          const cost = units * state.usdRateVnd
          if (units < 1 || cost > base.cash) return state
          return finish(
            { ...base, cash: base.cash - cost, usdReserve: base.usdReserve + units, feed: addFeed(base, `Mua ${units.toLocaleString('vi-VN')} USD (−${vnd(cost)}).`) },
            `Mua ${units.toLocaleString('vi-VN')} USD (−${shortM(cost)})`,
            `Dự trữ đạt ${(base.usdReserve + units).toLocaleString('vi-VN')} USD.`,
          )
        }
        if (enc.kind === 'treasury') {
          const amt = Math.min(base.cash, customAmt ?? 0)
          if (amt <= 0) return state
          return finish(
            { ...base, cash: base.cash - amt, treasuryBond: base.treasuryBond + amt, feed: addFeed(base, `Mua ${vnd(amt)} Trái phiếu Kho bạc (2,1%/quý).`) },
            `Mua Kho Bạc ${vnd(amt)}`,
            `Kho bạc đạt ${vnd(base.treasuryBond + amt)}.`,
          )
        }
        if (enc.kind === 'illiquid') {
          const amt = Math.min(base.cash, customAmt ?? 0)
          if (amt <= 0) return state
          const bookAdded = Math.round(amt / (1 - state.illiquidDiscountPct / 100))
          return finish(
            { ...base, cash: base.cash - amt, illiquidAsset: base.illiquidAsset + bookAdded, feed: addFeed(base, `Mua tài sản chiết khấu −${vnd(amt)} (ghi sổ +${vnd(bookAdded)}).`) },
            `Mua chiết khấu ${vnd(amt)}`,
            `Tài sản góp vốn đạt ${vnd(base.illiquidAsset + bookAdded)}.`,
          )
        }
        return state
      }

      if (action.choiceId === 'custom_sell') {
        if (enc.kind === 'gold') {
          const units = Math.min(base.goldChi, customUnits ?? 0)
          if (units < 1) return state
          const proceeds = Math.round(units * state.goldPriceVnd * (1 - CRISIS_RATES.goldSellSpreadPct))
          return finish(
            { ...base, cash: base.cash + proceeds, goldChi: base.goldChi - units, feed: addFeed(base, `Bán ${units} chỉ Vàng (+${vnd(proceeds)} sau spread 1,5%).`) },
            `Bán ${units} chỉ Vàng (+${shortM(proceeds)})`,
            `Còn lại ${base.goldChi - units} chỉ Vàng.`,
          )
        }
        if (enc.kind === 'usd') {
          const units = Math.min(base.usdReserve, customUnits ?? 0)
          if (units < 1) return state
          const proceeds = Math.round(units * state.usdRateVnd * (1 - CRISIS_RATES.usdSellSpreadPct))
          return finish(
            { ...base, cash: base.cash + proceeds, usdReserve: base.usdReserve - units, feed: addFeed(base, `Bán ${units.toLocaleString('vi-VN')} USD (+${vnd(proceeds)} sau spread 1%).`) },
            `Bán ${units.toLocaleString('vi-VN')} USD (+${shortM(proceeds)})`,
            `Dự trữ còn ${(base.usdReserve - units).toLocaleString('vi-VN')} USD.`,
          )
        }
        if (enc.kind === 'treasury') {
          const amt = Math.min(base.treasuryBond, customAmt ?? 0)
          if (amt <= 0) return state
          return finish(
            { ...base, cash: base.cash + amt, treasuryBond: base.treasuryBond - amt, feed: addFeed(base, `Thanh khoản ${vnd(amt)} Trái phiếu Kho bạc về tiền mặt.`) },
            `Thanh khoản Kho Bạc +${vnd(amt)}`,
            `Kho bạc còn ${vnd(base.treasuryBond - amt)}.`,
          )
        }
        if (enc.kind === 'illiquid') {
          const bookSell = Math.min(base.illiquidAsset, customAmt ?? 0)
          if (bookSell <= 0) return state
          const net = Math.round(bookSell * (1 - state.illiquidDiscountPct / 100))
          return finish(
            { ...base, cash: base.cash + net, illiquidAsset: base.illiquidAsset - bookSell, feed: addFeed(base, `Giải phóng ${vnd(bookSell)} tài sản kẹt vốn (+${vnd(net)} cash).`) },
            `Bán kẹt vốn −${shortM(bookSell)} (+${shortM(net)})`,
            `Chiết khấu ${state.illiquidDiscountPct}% · Kẹt vốn còn ${vnd(base.illiquidAsset - bookSell)}.`,
          )
        }
        return state
      }

      const foundChoice = enc.choices.find(c => c.id === action.choiceId)
      const isCustomBank = enc.kind === 'bank' && (
        action.choiceId === 'bank_repay'
        || action.choiceId === 'bank_deposit'
        || action.choiceId === 'bank_withdraw'
        || action.choiceId === 'bank_bridge_loan'
      )
      if (!foundChoice && !isCustomBank) return state

      const choiceLabel = foundChoice?.label ?? action.choiceId

      switch (action.choiceId) {
        case 'buy_2chi': {
          const cost = state.goldPriceVnd * 2
          if (cost > base.cash) return state
          return finish(
            { ...base, cash: base.cash - cost, goldChi: base.goldChi + 2, feed: addFeed(base, `Mua 2 chỉ Vàng SJC (−${vnd(cost)}).`) },
            choiceLabel,
            `Nắm ${base.goldChi + 2} chỉ Vàng.`,
          )
        }
        case 'buy_500usd': {
          const cost = state.usdRateVnd * 500
          if (cost > base.cash) return state
          return finish(
            { ...base, cash: base.cash - cost, usdReserve: base.usdReserve + 500, feed: addFeed(base, `Mua 500 USD (−${vnd(cost)}).`) },
            choiceLabel,
            `Dự trữ đạt ${base.usdReserve + 500} USD.`,
          )
        }
        case 'sell_half': {
          if (enc.kind === 'gold') {
            const qty = Math.max(1, Math.floor(base.goldChi / 2))
            if (qty > base.goldChi || base.goldChi <= 0) return state
            const proceeds = Math.round(qty * state.goldPriceVnd * (1 - CRISIS_RATES.goldSellSpreadPct))
            return finish(
              { ...base, cash: base.cash + proceeds, goldChi: base.goldChi - qty, feed: addFeed(base, `Bán ${qty} chỉ Vàng (+${vnd(proceeds)}).`) },
              choiceLabel,
              `Vàng còn ${base.goldChi - qty} chỉ.`,
            )
          }
          const qtyUsd = base.usdReserve >= 200 ? Math.floor(base.usdReserve / 2) : base.usdReserve
          if (qtyUsd <= 0) return state
          const proceeds = Math.round(qtyUsd * state.usdRateVnd * (1 - CRISIS_RATES.usdSellSpreadPct))
          return finish(
            { ...base, cash: base.cash + proceeds, usdReserve: base.usdReserve - qtyUsd, feed: addFeed(base, `Bán ${qtyUsd} USD (+${vnd(proceeds)}).`) },
            choiceLabel,
            `USD còn ${base.usdReserve - qtyUsd}.`,
          )
        }
        case 'buy_20m': {
          const amt = Math.min(base.cash, foundChoice?.cost ?? 20_000_000)
          if (amt <= 0) return state
          return finish(
            { ...base, cash: base.cash - amt, treasuryBond: base.treasuryBond + amt, feed: addFeed(base, `Mua ${vnd(amt)} Trái phiếu Kho bạc.`) },
            choiceLabel,
            `Kho bạc đạt ${vnd(base.treasuryBond + amt)}.`,
          )
        }
        case 'sell_all': {
          if (base.treasuryBond <= 0) return state
          const amt = base.treasuryBond
          return finish(
            { ...base, cash: base.cash + amt, treasuryBond: 0, feed: addFeed(base, `Thanh khoản toàn bộ ${vnd(amt)} Kho bạc.`) },
            choiceLabel,
            `Đã rút toàn bộ về tiền mặt.`,
          )
        }
        case 'buy_20m_disc': {
          const amt = foundChoice?.cost ?? 20_000_000
          if (amt > base.cash) return state
          const bookAdded = Math.round(amt / (1 - state.illiquidDiscountPct / 100))
          return finish(
            { ...base, cash: base.cash - amt, illiquidAsset: base.illiquidAsset + bookAdded, feed: addFeed(base, `Mua tài sản chiết khấu −${vnd(amt)}.`) },
            choiceLabel,
            `Tài sản góp vốn đạt ${vnd(base.illiquidAsset + bookAdded)}.`,
          )
        }
        case 'sell_half_illiquid': {
          if (base.illiquidAsset <= 0) return state
          const bookSell = Math.min(base.illiquidAsset, Math.max(10_000_000, Math.round(base.illiquidAsset / 2)))
          const net = Math.round(bookSell * (1 - state.illiquidDiscountPct / 100))
          return finish(
            { ...base, cash: base.cash + net, illiquidAsset: base.illiquidAsset - bookSell, feed: addFeed(base, `Bán gấp ${vnd(bookSell)} lấy +${vnd(net)}.`) },
            choiceLabel,
            `Kẹt vốn còn ${vnd(base.illiquidAsset - bookSell)}.`,
          )
        }
        case 'bank_deposit': {
          const amt = Math.min(base.cash, customAmt ?? foundChoice?.cost ?? 20_000_000)
          if (amt <= 0) return state
          return finish(
            { ...base, cash: base.cash - amt, termDeposit: base.termDeposit + amt, feed: addFeed(base, `Gửi kỳ hạn ${vnd(amt)} (1,8%/quý).`) },
            customAmt !== null ? `Gửi kỳ hạn ${vnd(amt)}` : choiceLabel,
            `Kỳ hạn đạt ${vnd(base.termDeposit + amt)}.`,
          )
        }
        case 'bank_withdraw': {
          const req = Math.min(base.termDeposit, customAmt ?? base.termDeposit)
          if (req <= 0) return state
          const net = Math.round(req * (1 - CRISIS_RATES.termEarlyPenaltyPct))
          return finish(
            { ...base, termDeposit: base.termDeposit - req, cash: base.cash + net, feed: addFeed(base, `Rút kỳ hạn ${vnd(req)}, thực nhận ${vnd(net)} (phí 2%).`) },
            customAmt !== null ? `Rút kỳ hạn ${vnd(req)}` : choiceLabel,
            `Kỳ hạn còn ${vnd(base.termDeposit - req)}.`,
          )
        }
        case 'bank_repay': {
          const amt = Math.min(base.cash, base.debt, customAmt ?? foundChoice?.cost ?? 15_000_000)
          if (amt <= 0) return state
          return finish(
            { ...base, cash: base.cash - amt, debt: base.debt - amt, feed: addFeed(base, `Trả nợ gốc −${vnd(amt)}.`) },
            customAmt !== null ? `Trả nợ ${vnd(amt)}` : choiceLabel,
            `Dư nợ còn ${vnd(base.debt - amt)}.`,
          )
        }
        case 'bank_fix_rate': {
          if (base.debtFixedRate || base.debt <= 0 || base.cash < CRISIS_RATES.restructureFeeVnd) return state
          return finish(
            { ...base, cash: base.cash - CRISIS_RATES.restructureFeeVnd, debtFixedRate: true, feed: addFeed(base, 'Chốt lãi suất nợ cố định 1,9%/quý (phí 3M).') },
            choiceLabel,
            'Đã khóa lãi suất cố định 1,9%/quý.',
          )
        }
        case 'bank_bridge_loan': {
          const room = Math.max(0, computeCrisisBridgeLoanLimit(base) - base.debt)
          const amt = Math.min(room, customAmt ?? foundChoice?.gain ?? 15_000_000)
          if (amt <= 0) return state
          return finish(
            { ...base, cash: base.cash + amt, debt: base.debt + amt, feed: addFeed(base, `Vay cầu nối +${vnd(amt)} tại Ngân hàng.`) },
            customAmt !== null ? `Vay cầu nối +${vnd(amt)}` : choiceLabel,
            `Dư nợ đạt ${vnd(base.debt + amt)}.`,
          )
        }
        case 'bank_clear_obl': {
          const amt = Math.min(base.cash, base.pendingObligations)
          if (amt <= 0) return state
          return finish(
            { ...base, cash: base.cash - amt, pendingObligations: base.pendingObligations - amt, feed: addFeed(base, `Tất toán nghĩa vụ hoãn −${vnd(amt)}.`) },
            choiceLabel,
            'Nghĩa vụ hoãn về 0.',
          )
        }
        case 'obl_pay_now': {
          const cost = foundChoice?.cost ?? 0
          if (cost > base.cash) return state
          return finish(
            { ...base, cash: base.cash - cost, feed: addFeed(base, `Thanh toán nghĩa vụ đến hạn −${vnd(cost)}.`) },
            choiceLabel,
            'Thanh toán đúng hạn.',
          )
        }
        case 'obl_defer': {
          const due = enc.choices.find(c => c.id === 'obl_pay_now')?.cost ?? 10_000_000
          const added = Math.round(due * 1.15)
          return finish(
            {
              ...base,
              pendingObligations: base.pendingObligations + added,
              missedObligations: base.missedObligations + 1,
              feed: addFeed(base, `Khất nghĩa vụ (+15% phí): chuyển ${vnd(added)} về Chốt Quý.`),
            },
            choiceLabel,
            `+1 lần trễ hạn · Nghĩa vụ hoãn ${vnd(base.pendingObligations + added)}.`,
          )
        }
        case 'stress_claim_bonus': {
          const bonus = foundChoice?.gain ?? CRISIS_RATES.stressTestBonusVnd
          return finish(
            { ...base, cash: base.cash + bonus, feed: addFeed(base, `Đạt Stress-Test thanh khoản +${vnd(bonus)}.`) },
            choiceLabel,
            `Nhận hỗ trợ dự phòng +${vnd(bonus)}.`,
          )
        }
        case 'stress_sell_treasury': {
          if (base.treasuryBond >= 15_000_000) {
            return finish(
              { ...base, cash: base.cash + 15_000_000, treasuryBond: base.treasuryBond - 15_000_000, feed: addFeed(base, 'Thanh khoản nhanh 15M Kho bạc.') },
              choiceLabel,
              `Tiền mặt tăng lên ${vnd(base.cash + 15_000_000)}.`,
            )
          }
          const sellAmt = Math.min(base.illiquidAsset, 15_000_000)
          if (sellAmt <= 0) return finish(base, choiceLabel, 'Không có tài sản cần thanh lý.')
          const net = Math.round(sellAmt * (1 - state.illiquidDiscountPct / 100))
          return finish(
            { ...base, cash: base.cash + net, illiquidAsset: base.illiquidAsset - sellAmt, feed: addFeed(base, `Thanh lý nhanh ${vnd(sellAmt)} thu +${vnd(net)}.`) },
            choiceLabel,
            `Tiền mặt tăng lên ${vnd(base.cash + net)}.`,
          )
        }
        case 'macro_hedge_5m': {
          if (base.cash < 5_000_000) return state
          return finish(
            { ...base, cash: base.cash - 5_000_000, treasuryBond: base.treasuryBond + 3_000_000, feed: addFeed(base, 'Chi 5M chốt cung ứng & tăng Kho bạc +3M.') },
            choiceLabel,
            'Giữ ổn định lãi suất thả nổi hiện tại.',
          )
        }
        case 'macro_absorb': {
          const nextRate = base.debtFixedRate ? base.floatingRatePct : Number((base.floatingRatePct + 0.3).toFixed(2))
          return finish(
            { ...base, floatingRatePct: nextRate, feed: addFeed(base, base.debtFixedRate ? 'Đã khóa lãi 1,9%, không bị ảnh hưởng tăng lãi.' : `Lãi thả nổi tăng lên ${nextRate}%/quý.`) },
            choiceLabel,
            base.debtFixedRate ? 'Lãi cố định bảo vệ an toàn.' : `Lãi thả nổi: ${nextRate}%/quý.`,
          )
        }
        case 'macro_reprice': {
          const nextUsd = base.usdRateVnd + 300
          const nextGold = base.goldPriceVnd + 250_000
          return finish(
            { ...base, usdRateVnd: nextUsd, goldPriceVnd: nextGold, feed: addFeed(base, `USD đạt ${nextUsd.toLocaleString('vi-VN')}đ · Vàng ${(nextGold / 1_000_000).toFixed(2)}M/chỉ.`) },
            choiceLabel,
            `Giá tài sản trú ẩn tăng theo thị trường.`,
          )
        }
        case 'skip':
        default:
          return finish(base, choiceLabel, 'Đi tiếp trên bàn cờ.')
      }
    }

    case 'continue_round': {
      if (state.phase !== 'round_report') return state
      const nextRound = Math.min(state.totalRounds, state.round + 1)
      const script = CRISIS_ROUND_SCRIPTS[nextRound - 1] ?? CRISIS_ROUND_SCRIPTS[0]
      const rng = makeRng(state.seed, `round-${nextRound}`)
      const usdJitter = Math.round((random(rng)[0] - 0.5) * 400)
      const goldJitter = Math.round((random(rng)[0] - 0.5) * 300_000)
      return {
        ...state,
        round: nextRound,
        phase: 'rolling',
        usdRateVnd: Math.max(25_000, script.usdRateVnd + usdJitter),
        goldPriceVnd: Math.max(8_800_000, script.goldPriceVnd + goldJitter),
        floatingRatePct: script.floatingRatePct,
        illiquidDiscountPct: script.illiquidDiscountPct,
        clues: Array.from(new Set([...state.clues, script.clue])),
        feed: addFeed(state, `Sang ${script.label}: ${script.headline}`),
      }
    }
  }
}
