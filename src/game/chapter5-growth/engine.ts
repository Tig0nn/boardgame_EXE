import { hashSeed, random } from '../random.ts'
import { generateGameSeed } from '../seed.ts'
import { analyzeGrowthState } from './coach.ts'
import { GROWTH_ECONOMICS, GROWTH_FOCUSES, GROWTH_ROUND_SCRIPTS, GROWTH_TILES, GROWTH_WIN_GOALS } from './data.ts'
import type {
  GrowthAction,
  GrowthEncounter,
  GrowthEncounterChoice,
  GrowthLedgerEntry,
  GrowthRoundReport,
  GrowthRunState,
  GrowthTile,
} from './types.ts'

const STARTING_DEFAULT_CASH = 260_000_000

const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`
const shortM = (value: number) => {
  const m = value / 1_000_000
  return `${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '')}M`
}
const fmtBillion = (value: number) => `${(value / 1_000_000_000).toFixed(2).replace('.', ',')} Tỷ`

export function getCentralKitchenCost(state: Pick<GrowthRunState, 'focusId' | 'centralKitchen'>): number {
  if (state.centralKitchen) return 0
  return state.focusId === 'angel_scale' ? 40_000_000 : GROWTH_ECONOMICS.centralKitchenCapex
}

export function computeGrowthEconomics(
  state: Pick<
    GrowthRunState,
    'ownedStores' | 'franchiseStores' | 'centralKitchen' | 'brandScore' | 'demandFactor' | 'supplyCostInflPct'
  >,
) {
  const cogsPct = (state.centralKitchen ? GROWTH_ECONOMICS.centralKitchenCogsPct : GROWTH_ECONOMICS.baseCogsPct)
    + Math.max(0, state.supplyCostInflPct) / 100
  const cogsRatioPct = Math.round(cogsPct * 100)
  const brandMultiplier = 0.9 + (state.brandScore - 3.5) * 0.14
  const chainRevenue = Math.round(
    state.ownedStores * GROWTH_ECONOMICS.baseOwnedStoreQuarterlyRevenue * state.demandFactor * brandMultiplier,
  )
  const chainCogs = Math.round(chainRevenue * cogsPct)
  const fixedOpex = state.ownedStores * GROWTH_ECONOMICS.ownedStoreQuarterlyFixedOpex
    + (state.centralKitchen ? GROWTH_ECONOMICS.centralKitchenQuarterlyOpex : 0)
  const perFranchiseSupplyBonus = state.centralKitchen ? 4_500_000 : 0
  const franchiseIncome = state.franchiseStores
    * (GROWTH_ECONOMICS.franchiseQuarterlyRoyaltyVnd + GROWTH_ECONOMICS.franchiseQuarterlySupplyProfitVnd + perFranchiseSupplyBonus)
  const quarterlyEbitda = chainRevenue - chainCogs - fixedOpex + franchiseIncome

  return {
    cogsRatioPct,
    chainRevenue,
    chainCogs,
    fixedOpex,
    franchiseIncome,
    quarterlyEbitda,
  }
}

export function computeGrowthValuation(
  state: Pick<
    GrowthRunState,
    'cash' | 'debt' | 'ownedStores' | 'franchiseStores' | 'centralKitchen' | 'brandScore' | 'demandFactor' | 'supplyCostInflPct'
  >,
): number {
  const econ = computeGrowthEconomics(state)
  const annualizedEbitda = Math.max(0, econ.quarterlyEbitda) * 4
  const totalStores = state.ownedStores + state.franchiseStores
  const scaleBonus = Math.min(1.4, Math.max(0, totalStores - 1) * 0.35)
  const kitchenBonus = state.centralKitchen ? 0.55 : 0
  const brandBonus = Math.max(0, (state.brandScore - 3.8) * 0.4)
  const chainMultiple = 3.5 + scaleBonus + kitchenBonus + brandBonus
  const storeAssetValue = state.ownedStores * GROWTH_ECONOMICS.ownedStoreBookValueVnd
  return Math.max(0, Math.round(annualizedEbitda * chainMultiple + storeAssetValue + state.cash - state.debt))
}

export function computeGrowthNetWorth(
  state: Pick<GrowthRunState, 'cash' | 'debt' | 'ownedStores' | 'centralKitchen' | 'capitalRaisedVnd'>,
): number {
  const tangibleAssets = state.cash
    + state.ownedStores * GROWTH_ECONOMICS.ownedStoreBookValueVnd
    + (state.centralKitchen ? GROWTH_ECONOMICS.centralKitchenCapex : 0)
  return tangibleAssets - state.debt
}

export function computeAngelPreMoneyVnd(
  state: Pick<
    GrowthRunState,
    'round' | 'cash' | 'debt' | 'ownedStores' | 'franchiseStores' | 'centralKitchen' | 'brandScore' | 'demandFactor' | 'supplyCostInflPct'
  >,
): number {
  const script = GROWTH_ROUND_SCRIPTS[state.round - 1] ?? GROWTH_ROUND_SCRIPTS[0]
  return Math.max(script.angelPreMoneyFloorVnd, computeGrowthValuation(state))
}

export function computeAngelMaxRaiseVnd(state: Pick<GrowthRunState, 'round'>): number {
  const script = GROWTH_ROUND_SCRIPTS[state.round - 1] ?? GROWTH_ROUND_SCRIPTS[0]
  return script.maxAngelRoundVnd
}

export function computeAngelDilutionPct(preMoneyVnd: number, raiseVnd: number): number {
  if (raiseVnd <= 0 || preMoneyVnd + raiseVnd <= 0) return 0
  return Number(((raiseVnd / (preMoneyVnd + raiseVnd)) * 100).toFixed(1))
}

function addFeed(state: GrowthRunState, msg: string): string[] {
  return [msg, ...state.feed].slice(0, 8)
}

function appendLedger(
  before: GrowthRunState,
  after: GrowthRunState,
  meta: {
    tileName: string
    kind: GrowthLedgerEntry['kind']
    title: string
    decision: string
    note: string
  },
): GrowthRunState {
  const prevLedger = after.ledger ?? before.ledger ?? []
  const seq = (prevLedger[0]?.seq ?? 0) + 1
  const entry: GrowthLedgerEntry = {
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
    valuationAfter: computeGrowthValuation(after),
    note: meta.note,
  }
  return {
    ...after,
    ledger: [entry, ...prevLedger].slice(0, 40),
  }
}

function makeRng(seed: string, salt: string) {
  return hashSeed(`${seed}|ch5-growth|${salt}`)
}

export function createGrowthRun(
  seed = '',
  carryover?: { startingCash?: number; initialDebt?: number },
): GrowthRunState {
  const internalSeed = seed.trim() || generateGameSeed()
  const cash = Number.isFinite(carryover?.startingCash)
    ? Math.max(0, Math.round(carryover!.startingCash!))
    : STARTING_DEFAULT_CASH
  const debt = Number.isFinite(carryover?.initialDebt)
    ? Math.max(0, Math.round(carryover!.initialDebt!))
    : 20_000_000
  const script1 = GROWTH_ROUND_SCRIPTS[0]

  return {
    schemaVersion: 2,
    chapterId: 'chapter-5',
    seed: internalSeed,
    rollCount: 0,
    focusId: null,
    focusName: '',
    round: 1,
    totalRounds: GROWTH_WIN_GOALS.totalRounds,
    position: 0,
    lastDice: null,
    phase: 'setup',
    outcome: null,
    rankTitle: '',
    score: 0,
    cash,
    debt,
    ownedStores: 1,
    franchiseStores: 0,
    centralKitchen: false,
    brandScore: 4.0,
    founderOwnershipPct: 100,
    capitalRaisedVnd: 0,
    angelRoundsDone: 0,
    pendingObligations: 0,
    demandFactor: script1.demandFactor,
    supplyCostInflPct: script1.supplyCostInflPct,
    reports: [],
    lastRoundReport: null,
    pendingEncounter: null,
    ledger: [],
    feed: [`Khởi đầu Chương 5 với 1 Cửa hàng gốc, ${vnd(cash)} tiền mặt & ${vnd(debt)} dư nợ.`],
    clues: [script1.clue],
  }
}

export function isGrowthRunState(value: unknown): value is GrowthRunState {
  if (!value || typeof value !== 'object') return false
  const s = value as Partial<GrowthRunState>
  return (
    s.schemaVersion === 2
    && s.chapterId === 'chapter-5'
    && typeof s.seed === 'string'
    && typeof s.round === 'number'
    && typeof s.position === 'number'
    && typeof s.cash === 'number'
    && typeof s.ownedStores === 'number'
    && typeof s.founderOwnershipPct === 'number'
    && Array.isArray(s.reports)
    && Array.isArray(s.ledger)
  )
}

function buildTileEncounter(state: GrowthRunState, tile: GrowthTile): GrowthEncounter {
  const rng = makeRng(state.seed, `tile-${state.round}-${state.rollCount}-${tile.id}`)
  const encId = `${tile.kind}-${state.round}-${state.rollCount}-${tile.id}`
  const totalStores = state.ownedStores + state.franchiseStores
  const kitchenCost = getCentralKitchenCost(state)

  switch (tile.kind) {
    case 'store_expand': {
      const capex = GROWTH_ECONOMICS.storeExpandCapex
      const atMax = state.ownedStores >= GROWTH_WIN_GOALS.maxOwnedStores
      const choices: GrowthEncounterChoice[] = atMax
        ? [
            {
              id: 'store_optimize',
              label: 'Tối ưu vận hành quán hiện có (+0,1★ thương hiệu)',
              detail: 'Đã đạt trần 5 quán tự mở; tối ưu chất lượng tăng biên lợi nhuận.',
              impactChips: ['+0,1★ Brand'],
            },
          ]
        : [
            {
              id: 'store_open_new',
              label: `Mở thêm Cửa hàng #${state.ownedStores + 1} (−${shortM(capex)})`,
              detail: 'Tăng doanh thu +320M/quý gốc và nâng bội số định giá toàn chuỗi.',
              cost: capex,
              impactChips: ['+1 Cửa hàng', 'Tăng EBITDA'],
            },
          ]
      choices.push({ id: 'skip', label: 'Chưa mở quán, giữ dòng tiền', detail: 'Tiếp tục củng cố quán hiện có.', impactChips: ['Giữ tiền mặt'] })
      return {
        id: encId,
        tileId: tile.id,
        kind: 'store_expand',
        title: tile.name,
        description: atMax
          ? 'Chuỗi đã đủ 5 cửa hàng tự vận hành. Tập trung tăng hiệu suất bán hàng & thương hiệu.'
          : `Mặt bằng mới có sẵn lưu lượng GenZ cao: chi phí đầu tư ${shortM(capex)} để mở Cửa hàng tự mở #${state.ownedStores + 1}.`,
        facts: [
          { label: 'Quán tự mở', value: `${state.ownedStores}/${GROWTH_WIN_GOALS.maxOwnedStores}` },
          { label: 'Tổng chuỗi', value: `${totalStores}/${GROWTH_WIN_GOALS.minTotalStores}+` },
          { label: 'Tiền mặt', value: shortM(state.cash), tone: state.cash >= capex ? 'positive' : 'negative' },
        ],
        choices,
      }
    }

    case 'central_kitchen': {
      const choices: GrowthEncounterChoice[] = state.centralKitchen
        ? [
            {
              id: 'kitchen_audit_save',
              label: 'Tối ưu hao hụt Bếp Trung Tâm (+15M dòng tiền)',
              detail: 'Giảm 2% thất thoát nguyên liệu toàn hệ thống trong quý.',
              gain: 15_000_000,
              impactChips: ['+15M tiết kiệm'],
            },
          ]
        : [
            {
              id: 'kitchen_build',
              label: `Đầu tư Bếp Trung Tâm (−${shortM(kitchenCost)})`,
              detail: 'Hạ giá vốn toàn chuỗi từ 30% xuống 20% và tăng +4,5M/quý biên cung ứng mỗi quán nhượng quyền.',
              cost: kitchenCost,
              impactChips: ['COGS 30% → 20%', 'Tăng biên Franchise'],
            },
          ]
      choices.push({ id: 'skip', label: 'Hoãn đầu tư Bếp Trung Tâm', detail: 'Tạm giữ tiền mặt.', impactChips: ['Giữ tiền mặt'] })
      return {
        id: encId,
        tileId: tile.id,
        kind: 'central_kitchen',
        title: tile.name,
        description: state.centralKitchen
          ? 'Bếp Trung Tâm đang giúp toàn chuỗi khóa COGS ở mức 20% (tiết kiệm hơn 10% so với thị trường).'
          : `Lắp đặt Bếp Trung Tâm & xưởng rang xay chuẩn hóa (${shortM(kitchenCost)}) giúp hạ giá vốn từ 30% xuống 20% trên tất cả cửa hàng.`,
        facts: [
          { label: 'Trạng thái Bếp TT', value: state.centralKitchen ? 'Đã vận hành (20% COGS)' : 'Chưa có (30% COGS)', tone: state.centralKitchen ? 'positive' : 'negative' },
          { label: 'Chi phí đầu tư', value: state.centralKitchen ? 'Đã đầu tư' : shortM(kitchenCost) },
          { label: 'Tiền mặt', value: shortM(state.cash) },
        ],
        choices,
      }
    }

    case 'franchise_deal': {
      const atMax = state.franchiseStores >= GROWTH_WIN_GOALS.maxFranchiseStores
      const eligible = state.brandScore >= 3.8
      const choices: GrowthEncounterChoice[] = !atMax && eligible
        ? [
            {
              id: 'franchise_sign',
              label: `Ký Nhượng Quyền Điểm #${state.franchiseStores + 1} (+${shortM(GROWTH_ECONOMICS.franchiseSetupFeeVnd)} phí)`,
              detail: 'Thu ngay +120M phí nhượng quyền & +25,5M/quý Royalty + cung ứng hạt (0 cần bỏ vốn CAPEX).',
              gain: GROWTH_ECONOMICS.franchiseSetupFeeVnd,
              impactChips: ['+120M tiền mặt', '+1 điểm chuỗi'],
            },
          ]
        : []
      choices.push({ id: 'skip', label: 'Chọn lọc đối tác kỹ hơn', detail: 'Không ký thêm trong lượt này.', impactChips: ['Giữ chuẩn thương hiệu'] })
      return {
        id: encId,
        tileId: tile.id,
        kind: 'franchise_deal',
        title: tile.name,
        description: atMax
          ? 'Đã đạt tối đa 5 đối tác nhượng quyền khu vực trong lộ trình.'
          : eligible
            ? 'Đối tác khu vực đề nghị ký hợp đồng nhượng quyền 3 năm: nộp ngay 120M phí ban đầu + 4% Royalty/tháng + nhập hạt 100% từ chuỗi.'
            : 'Điểm thương hiệu cần ≥ 3,8★ mới đủ uy tín ký hợp đồng nhượng quyền.',
        facts: [
          { label: 'Điểm Nhượng quyền', value: `${state.franchiseStores}/${GROWTH_WIN_GOALS.maxFranchiseStores}` },
          { label: 'Uy tín Brand', value: `${state.brandScore.toFixed(1)}★`, tone: eligible ? 'positive' : 'negative' },
          { label: 'Thu thêm/quý', value: '+25,5M/điểm' },
        ],
        choices,
      }
    }

    case 'angel_pitch': {
      const preMoney = computeAngelPreMoneyVnd(state)
      const maxRaise = computeAngelMaxRaiseVnd(state)
      return {
        id: encId,
        tileId: tile.id,
        kind: 'angel_pitch',
        title: tile.name,
        description: `Quỹ đầu tư Thiên thần sẵn sàng rót tối đa ${shortM(maxRaise)} ở định giá Pre-money ${fmtBillion(preMoney)}. Bạn tự nhập số vốn muốn gọi (Triệu VND) để cân đối mở rộng vs giữ ≥ 65% cổ phần Founder.`,
        facts: [
          { label: 'Định giá Pre-money', value: fmtBillion(preMoney), tone: 'positive' },
          { label: 'Cổ phần Founder', value: `${state.founderOwnershipPct.toFixed(1)}%`, tone: state.founderOwnershipPct >= 65 ? 'positive' : 'negative' },
          { label: 'Hạn mức vòng', value: shortM(maxRaise) },
        ],
        choices: [
          { id: 'angel_raise_250m', label: 'Gọi 250M mở rộng nhẹ', detail: 'Giữ tối đa cổ phần Founder.', gain: 250_000_000, impactChips: ['Vốn +250M'] },
          { id: 'skip', label: 'Không gọi vốn cổ phần (giữ 100% kiểm soát vòng này)', detail: 'Ưu tiên tăng trưởng từ EBITDA & tín dụng.', impactChips: ['0% pha loãng'] },
        ],
      }
    }

    case 'bank': {
      const room = Math.max(0, GROWTH_ECONOMICS.maxCreditLineVnd - state.debt)
      const choices: GrowthEncounterChoice[] = []
      if (room >= 50_000_000) {
        choices.push({
          id: 'bank_loan',
          label: 'Vay mở rộng chuỗi +80M (2,4%/quý)',
          detail: 'Không mất cổ phần Founder, nhưng cần dòng tiền EBITDA trả lãi định kỳ.',
          gain: Math.min(80_000_000, room),
          impactChips: ['0% pha loãng', 'Lãi 2,4%/quý'],
        })
      }
      if (state.debt > 0) {
        const rp = Math.min(state.debt, 40_000_000)
        choices.push({
          id: 'bank_repay',
          label: `Trả bớt nợ gốc −${shortM(rp)}`,
          detail: 'Giảm gánh nặng lãi vay và nâng định giá vốn chủ sở hữu.',
          cost: rp,
          impactChips: [`Nợ −${shortM(rp)}`],
        })
      }
      choices.push({ id: 'skip', label: 'Đi tiếp không vay/trả nợ', detail: 'Giữ nguyên cấu trúc nợ hiện tại.', impactChips: ['Giữ nguyên'] })
      return {
        id: encId,
        tileId: tile.id,
        kind: 'bank',
        title: tile.name,
        description: `Ngân hàng Doanh nghiệp cấp hạn mức tín dụng chuỗi tối đa ${shortM(GROWTH_ECONOMICS.maxCreditLineVnd)}. Bạn tự nhập số tiền (Triệu VND) cần vay mở rộng hoặc trả nợ.`,
        facts: [
          { label: 'Hạn mức còn', value: shortM(room), tone: 'positive' },
          { label: 'Dư nợ hiện tại', value: shortM(state.debt) },
          { label: 'Lãi suất/quý', value: '2,4%' },
        ],
        choices,
      }
    }

    case 'brand_boost': {
      return {
        id: encId,
        tileId: tile.id,
        kind: 'brand_boost',
        title: tile.name,
        description: 'Chiến dịch truyền thông & trải nghiệm GenZ giúp tăng điểm thương hiệu (+0,25★) và bội số định giá chuỗi.',
        facts: [
          { label: 'Brand hiện tại', value: `${state.brandScore.toFixed(1)}★` },
          { label: 'Tiền mặt', value: shortM(state.cash) },
        ],
        choices: [
          {
            id: 'brand_campaign_25m',
            label: 'Chạy chiến dịch GenZ Pop-up (−25M)',
            detail: 'Nâng thương hiệu +0,25★ (tối đa 5,0★) & kích cầu +4% quý này.',
            cost: 25_000_000,
            impactChips: ['+0,25★ Brand', '+4% Cầu'],
          },
          { id: 'skip', label: 'Giữ tăng trưởng tự nhiên', detail: 'Không tốn chi phí marketing.', impactChips: ['0đ chi phí'] },
        ],
      }
    }

    case 'qa_audit': {
      const risk = state.franchiseStores >= 2 && state.brandScore < 4.1
      return {
        id: encId,
        tileId: tile.id,
        kind: 'qa_audit',
        title: tile.name,
        description: risk
          ? 'Tốc độ mở nhượng quyền nhanh làm một số điểm thiếu đồng đều pha chế. Cần chi 20M đào tạo QA toàn chuỗi để giữ uy tín 4,1★+.'
          : 'Hệ thống kiểm định ghi nhận tiêu chuẩn đồng đều tốt; bạn có thể chi 15M nâng chuẩn chứng nhận lên cấp chuỗi cao cấp.',
        facts: [
          { label: 'Tổng điểm bán', value: `${totalStores} quán` },
          { label: 'Brand hiện tại', value: `${state.brandScore.toFixed(1)}★` },
        ],
        choices: [
          {
            id: 'qa_invest',
            label: risk ? 'Chi 20M chuẩn hóa đào tạo QA (−20M)' : 'Nâng cấp chứng nhận chuỗi (−15M)',
            detail: 'Nâng thương hiệu +0,15★ và tránh rớt điểm kiểm định.',
            cost: risk ? 20_000_000 : 15_000_000,
            impactChips: ['+0,15★ Brand', 'Ổn định chuỗi'],
          },
          {
            id: 'qa_skip',
            label: risk ? 'Bỏ qua nhắc nhở QA (−0,2★)' : 'Giữ chuẩn hiện tại',
            detail: risk ? 'Thương hiệu giảm −0,2★ ảnh hưởng định giá.' : 'Không tốn thêm chi phí.',
            impactChips: [risk ? '−0,2★ Brand' : 'Giữ nguyên'],
          },
        ],
      }
    }

    case 'supply_event':
    default: {
      const spike = random(rng)[0] > 0.45
      if (spike) {
        return {
          id: encId,
          tileId: tile.id,
          kind: 'supply_event',
          title: 'Biến Động Giá Hạt & Sữa Nhập Khẩu',
          description: state.centralKitchen
            ? 'Giá hạt nguyên liệu tăng +4% trên thị trường nhưng Bếp Trung Tâm đã khóa nguồn cung ổn định, hầu như không ảnh hưởng biên lãi!'
            : 'Giá nguyên liệu thị trường tăng thêm +3% giá vốn; bạn muốn chi 18M mua cọc giữ giá hay chấp nhận tăng giá vốn?',
          facts: [
            { label: 'Bếp Trung Tâm', value: state.centralKitchen ? 'Đã bảo hộ' : 'Chưa có', tone: state.centralKitchen ? 'positive' : 'negative' },
            { label: 'Biên COGS', value: `${computeGrowthEconomics(state).cogsRatioPct}%` },
          ],
          choices: state.centralKitchen
            ? [{ id: 'supply_kitchen_bonus', label: 'Tận dụng lợi thế Bếp TT (+10M tiết kiệm)', detail: 'Bán hạt ổn định cho đối tác.', gain: 10_000_000, impactChips: ['+10M biên hạt'] }]
            : [
                { id: 'supply_lock_18m', label: 'Đặt cọc khóa giá nguyên liệu (−18M)', detail: 'Chặn +3% tăng giá vốn trong quý.', cost: 18_000_000, impactChips: ['Khóa COGS'] },
                { id: 'supply_absorb', label: 'Chấp nhận giá vốn tăng +3% quý này', detail: 'Không tốn tiền mặt ngay nhưng giảm EBITDA.', impactChips: ['COGS +3%'] },
              ],
        }
      }
      return {
        id: encId,
        tileId: tile.id,
        kind: 'supply_event',
        title: 'Đơn Đặt Hàng Doanh Nghiệp Lớn',
        description: 'Một công ty công nghệ đặt gói cà phê văn phòng định kỳ theo quý.',
        facts: [
          { label: 'Quy mô chuỗi', value: `${totalStores} quán` },
          { label: 'Thưởng hợp đồng', value: '+25M', tone: 'positive' },
        ],
        choices: [
          {
            id: 'supply_b2b_win',
            label: 'Nhận hợp đồng cung ứng B2B (+25M)',
            detail: 'Cộng ngay +25M vào dòng tiền hoạt động chuỗi.',
            gain: 25_000_000,
            impactChips: ['+25M tiền mặt'],
          },
          { id: 'skip', label: 'Đi tiếp trên bàn cờ', detail: 'Quay lại tung xúc xắc.', impactChips: ['Tiếp tục'] },
        ],
      }
    }
  }
}

function settleQuarter(before: GrowthRunState): GrowthRunState {
  const script = GROWTH_ROUND_SCRIPTS[before.round - 1] ?? GROWTH_ROUND_SCRIPTS[0]
  const econ = computeGrowthEconomics(before)
  const debtInterestPaid = Math.round(before.debt * GROWTH_ECONOMICS.debtQuarterlyRate)
  const netCashFlow = econ.quarterlyEbitda - debtInterestPaid - before.pendingObligations
  let cash = before.cash + netCashFlow
  let debt = before.debt

  if (cash < 0) {
    // Tự động chuyển phần thiếu hụt ngắn hạn sang nợ thấu chi nếu trong hạn mức
    const shortfall = -cash
    debt += shortfall
    cash = 0
  }

  const nextStateBase: GrowthRunState = {
    ...before,
    cash,
    debt,
    pendingObligations: 0,
    pendingEncounter: null,
  }

  const valuationAfter = computeGrowthValuation(nextStateBase)
  const brief = analyzeGrowthState(nextStateBase, valuationAfter, econ.cogsRatioPct)
  const totalStores = nextStateBase.ownedStores + nextStateBase.franchiseStores

  const report: GrowthRoundReport = {
    round: before.round,
    label: script.label,
    chainRevenue: econ.chainRevenue,
    chainCogs: econ.chainCogs,
    cogsRatioPct: econ.cogsRatioPct,
    fixedOpex: econ.fixedOpex,
    franchiseIncome: econ.franchiseIncome,
    debtInterestPaid,
    quarterlyEbitda: econ.quarterlyEbitda,
    valuationAfter,
    founderOwnershipPct: nextStateBase.founderOwnershipPct,
    advisorSummary: `${brief.headline}: ${brief.bullets[0] ?? ''}`,
  }

  const isLastRound = before.round >= before.totalRounds
  const bankrupt = netCashFlow < 0 && debt > GROWTH_ECONOMICS.maxCreditLineVnd * 1.35

  let phase: GrowthRunState['phase'] = 'round_report'
  let outcome: GrowthRunState['outcome'] = null
  let rankTitle = ''
  let score = before.score

  if (bankrupt || isLastRound) {
    phase = 'finished'
    const won = !bankrupt
      && cash >= 0
      && valuationAfter >= GROWTH_WIN_GOALS.minValuationVnd
      && totalStores >= GROWTH_WIN_GOALS.minTotalStores
      && nextStateBase.founderOwnershipPct >= GROWTH_WIN_GOALS.minFounderOwnershipPct
    outcome = bankrupt ? 'bankrupt' : won ? 'won' : 'survived'
    rankTitle = bankrupt
      ? 'Chuỗi Gãy Dòng Tiền'
      : won
        ? 'Nhà Sáng Lập Chuỗi 5 Tỷ (Hoàn Tất 5 Chương)'
        : 'Vận Hành Chuỗi Ổn Định (Chưa Đạt Đủ 3 Mốc)'
    score = Math.max(
      0,
      Math.round(valuationAfter / 100_000_000) * 10
      + totalStores * 25
      + (nextStateBase.centralKitchen ? 30 : 0)
      + (won ? 150 : 0),
    )
  }

  const settled: GrowthRunState = {
    ...nextStateBase,
    phase,
    outcome,
    rankTitle,
    score,
    reports: [...before.reports, report],
    lastRoundReport: report,
    feed: addFeed(
      before,
      `Chốt ${script.label}: EBITDA +${vnd(econ.quarterlyEbitda)} · Định giá ${fmtBillion(valuationAfter)}.`,
    ),
  }

  return appendLedger(before, settled, {
    tileName: GROWTH_TILES[0].shortName,
    kind: 'round_settlement',
    title: `Kiểm toán ${script.label}`,
    decision: `${totalStores} quán · Founder ${nextStateBase.founderOwnershipPct.toFixed(1)}%`,
    note: `EBITDA +${vnd(econ.quarterlyEbitda)} · Định giá ${fmtBillion(valuationAfter)}.`,
  })
}

export function reduceGrowthRun(state: GrowthRunState, action: GrowthAction): GrowthRunState {
  if (state.phase === 'finished') return state

  switch (action.type) {
    case 'select_focus': {
      if (state.phase !== 'setup') return state
      const spec = GROWTH_FOCUSES.find(f => f.id === action.focusId)
      if (!spec) return state

      let next: GrowthRunState = {
        ...state,
        focusId: spec.id,
        focusName: spec.name,
        phase: 'rolling',
      }

      if (spec.id === 'franchise_fast' && next.cash >= 30_000_000) {
        next = {
          ...next,
          cash: next.cash - 30_000_000,
          brandScore: Number(Math.min(5, next.brandScore + 0.2).toFixed(2)),
        }
      } else if (spec.id === 'angel_scale' && next.cash >= 80_000_000) {
        next = {
          ...next,
          cash: next.cash - 80_000_000,
        }
      }

      const withFeed: GrowthRunState = {
        ...next,
        feed: addFeed(next, `Chọn lộ trình tăng trưởng: ${spec.name}.`),
      }
      return appendLedger(state, withFeed, {
        tileName: 'Khởi Động Chuỗi',
        kind: 'setup',
        title: 'Chọn chiến lược mở rộng chuỗi',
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
      const crossedStart = nextRaw >= GROWTH_TILES.length
      const nextPos = nextRaw % GROWTH_TILES.length
      const movedState: GrowthRunState = {
        ...state,
        rollCount,
        lastDice: dice,
        position: nextPos,
      }

      if (crossedStart) return settleQuarter(movedState)
      const tile = GROWTH_TILES[nextPos] ?? GROWTH_TILES[0]
      if (tile.kind === 'start') return settleQuarter(movedState)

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
      const tileName = GROWTH_TILES[enc.tileId]?.shortName ?? 'Chuỗi'
      const base: GrowthRunState = {
        ...state,
        pendingEncounter: null,
        phase: 'rolling',
      }
      const customAmt =
        typeof action.amountVnd === 'number' && Number.isFinite(action.amountVnd) && action.amountVnd > 0
          ? Math.round(action.amountVnd)
          : null

      const finish = (after: GrowthRunState, decision: string, note: string): GrowthRunState =>
        appendLedger(state, after, {
          tileName,
          kind: enc.kind,
          title: enc.title,
          decision,
          note,
        })

      // Custom fundraising in angel_pitch
      if (enc.kind === 'angel_pitch' && action.choiceId === 'angel_custom_raise') {
        const maxRaise = computeAngelMaxRaiseVnd(base)
        const raiseAmt = Math.min(maxRaise, customAmt ?? 0)
        if (raiseAmt <= 0) return state
        const preMoney = computeAngelPreMoneyVnd(base)
        const dilutionPct = computeAngelDilutionPct(preMoney, raiseAmt)
        const nextFounderPct = Math.max(0, Number((base.founderOwnershipPct - dilutionPct).toFixed(1)))
        return finish(
          {
            ...base,
            cash: base.cash + raiseAmt,
            capitalRaisedVnd: base.capitalRaisedVnd + raiseAmt,
            founderOwnershipPct: nextFounderPct,
            angelRoundsDone: base.angelRoundsDone + 1,
            feed: addFeed(base, `Gọi vốn Thiên thần +${vnd(raiseAmt)} (pha loãng −${dilutionPct}%, Founder còn ${nextFounderPct}%).`),
          },
          `Gọi vốn +${shortM(raiseAmt)} (−${dilutionPct}% CP)`,
          `Pre-money ${fmtBillion(preMoney)} · Cổ phần Founder còn ${nextFounderPct}%.`,
        )
      }

      const foundChoice = enc.choices.find(c => c.id === action.choiceId)
      const isCustomBank = enc.kind === 'bank' && (action.choiceId === 'bank_loan' || action.choiceId === 'bank_repay')
      if (!foundChoice && !isCustomBank) return state
      const label = foundChoice?.label ?? action.choiceId

      switch (action.choiceId) {
        case 'store_open_new': {
          const capex = GROWTH_ECONOMICS.storeExpandCapex
          if (base.ownedStores >= GROWTH_WIN_GOALS.maxOwnedStores || base.cash < capex) return state
          return finish(
            {
              ...base,
              cash: base.cash - capex,
              ownedStores: base.ownedStores + 1,
              feed: addFeed(base, `Mở thêm Cửa hàng #${base.ownedStores + 1} (−${vnd(capex)}).`),
            },
            label,
            `Tổng quán tự mở: ${base.ownedStores + 1}.`,
          )
        }
        case 'store_optimize':
          return finish(
            {
              ...base,
              brandScore: Number(Math.min(5, base.brandScore + 0.1).toFixed(2)),
              feed: addFeed(base, 'Tối ưu vận hành hệ thống (+0,1★).'),
            },
            label,
            `Brand đạt ${Math.min(5, base.brandScore + 0.1).toFixed(1)}★.`,
          )
        case 'kitchen_build': {
          const cost = getCentralKitchenCost(base)
          if (base.centralKitchen || base.cash < cost) return state
          return finish(
            {
              ...base,
              cash: base.cash - cost,
              centralKitchen: true,
              feed: addFeed(base, `Đưa vào vận hành Bếp Trung Tâm (−${vnd(cost)}, COGS hạ từ 30% xuống 20%).`),
            },
            label,
            'Giá vốn toàn chuỗi giảm xuống 20%.',
          )
        }
        case 'kitchen_audit_save':
          return finish(
            { ...base, cash: base.cash + 15_000_000, feed: addFeed(base, 'Tiết kiệm vận hành Bếp TT +15M.') },
            label,
            '+15M vào tiền mặt chuỗi.',
          )
        case 'franchise_sign': {
          if (base.franchiseStores >= GROWTH_WIN_GOALS.maxFranchiseStores || base.brandScore < 3.8) return state
          const fee = GROWTH_ECONOMICS.franchiseSetupFeeVnd
          return finish(
            {
              ...base,
              cash: base.cash + fee,
              franchiseStores: base.franchiseStores + 1,
              feed: addFeed(base, `Ký Nhượng quyền #${base.franchiseStores + 1} (+${vnd(fee)} phí ban đầu).`),
            },
            label,
            `Đạt ${base.franchiseStores + 1} điểm nhượng quyền.`,
          )
        }
        case 'angel_raise_250m': {
          const raiseAmt = Math.min(computeAngelMaxRaiseVnd(base), 250_000_000)
          const preMoney = computeAngelPreMoneyVnd(base)
          const dilutionPct = computeAngelDilutionPct(preMoney, raiseAmt)
          const nextFounderPct = Math.max(0, Number((base.founderOwnershipPct - dilutionPct).toFixed(1)))
          return finish(
            {
              ...base,
              cash: base.cash + raiseAmt,
              capitalRaisedVnd: base.capitalRaisedVnd + raiseAmt,
              founderOwnershipPct: nextFounderPct,
              angelRoundsDone: base.angelRoundsDone + 1,
              feed: addFeed(base, `Gọi vốn +${vnd(raiseAmt)} (Founder còn ${nextFounderPct}%).`),
            },
            label,
            `Pha loãng ${dilutionPct}% · Founder còn ${nextFounderPct}%.`,
          )
        }
        case 'bank_loan': {
          const room = Math.max(0, GROWTH_ECONOMICS.maxCreditLineVnd - base.debt)
          const amt = Math.min(room, customAmt ?? foundChoice?.gain ?? 80_000_000)
          if (amt <= 0) return state
          return finish(
            { ...base, cash: base.cash + amt, debt: base.debt + amt, feed: addFeed(base, `Vay mở rộng chuỗi +${vnd(amt)} (2,4%/quý).`) },
            customAmt !== null ? `Vay tín dụng +${vnd(amt)}` : label,
            `Dư nợ đạt ${vnd(base.debt + amt)}.`,
          )
        }
        case 'bank_repay': {
          const amt = Math.min(base.cash, base.debt, customAmt ?? foundChoice?.cost ?? 40_000_000)
          if (amt <= 0) return state
          return finish(
            { ...base, cash: base.cash - amt, debt: base.debt - amt, feed: addFeed(base, `Trả nợ ngân hàng −${vnd(amt)}.`) },
            customAmt !== null ? `Trả nợ ${vnd(amt)}` : label,
            `Dư nợ còn ${vnd(base.debt - amt)}.`,
          )
        }
        case 'brand_campaign_25m': {
          if (base.cash < 25_000_000) return state
          const nextBrand = Number(Math.min(5, base.brandScore + 0.25).toFixed(2))
          return finish(
            {
              ...base,
              cash: base.cash - 25_000_000,
              brandScore: nextBrand,
              demandFactor: Number((base.demandFactor + 0.04).toFixed(2)),
              feed: addFeed(base, `Chiến dịch GenZ Pop-up (−25M): Brand đạt ${nextBrand}★ & +4% cầu.`),
            },
            label,
            `Thương hiệu ${nextBrand}★ · Hệ số cầu ${(base.demandFactor + 0.04).toFixed(2)}.`,
          )
        }
        case 'qa_invest': {
          const cost = foundChoice?.cost ?? 15_000_000
          if (base.cash < cost) return state
          const nextBrand = Number(Math.min(5, base.brandScore + 0.15).toFixed(2))
          return finish(
            { ...base, cash: base.cash - cost, brandScore: nextBrand, feed: addFeed(base, `Chuẩn hóa QA (−${vnd(cost)}): Brand ${nextBrand}★.`) },
            label,
            `Thương hiệu ${nextBrand}★.`,
          )
        }
        case 'qa_skip': {
          const drop = enc.description.includes('−0,2★') ? 0.2 : 0
          const nextBrand = Number(Math.max(3, base.brandScore - drop).toFixed(2))
          return finish(
            { ...base, brandScore: nextBrand, feed: addFeed(base, drop > 0 ? `Bỏ qua QA khiến Brand giảm còn ${nextBrand}★.` : 'Giữ nguyên chuẩn QA.') },
            label,
            `Thương hiệu hiện tại ${nextBrand}★.`,
          )
        }
        case 'supply_kitchen_bonus':
          return finish(
            { ...base, cash: base.cash + 10_000_000, feed: addFeed(base, 'Bếp TT bảo hộ giá cung ứng +10M.') },
            label,
            'Tiền mặt +10M.',
          )
        case 'supply_lock_18m': {
          if (base.cash < 18_000_000) return state
          return finish(
            { ...base, cash: base.cash - 18_000_000, feed: addFeed(base, 'Đặt cọc khóa giá nguyên liệu (−18M).') },
            label,
            'Giữ ổn định biên COGS.',
          )
        }
        case 'supply_absorb':
          return finish(
            { ...base, supplyCostInflPct: base.supplyCostInflPct + 3, feed: addFeed(base, 'Chấp nhận giá vốn tăng +3% trong quý.') },
            label,
            `Lạm phát nguyên liệu: ${base.supplyCostInflPct + 3}%.`,
          )
        case 'supply_b2b_win':
          return finish(
            { ...base, cash: base.cash + 25_000_000, feed: addFeed(base, 'Ký hợp đồng cà phê văn phòng B2B +25M.') },
            label,
            'Doanh thu bổ sung +25M.',
          )
        case 'skip':
        default:
          return finish(base, label, 'Đi tiếp trên bàn cờ.')
      }
    }

    case 'continue_round': {
      if (state.phase !== 'round_report') return state
      const nextRound = Math.min(state.totalRounds, state.round + 1)
      const script = GROWTH_ROUND_SCRIPTS[nextRound - 1] ?? GROWTH_ROUND_SCRIPTS[0]
      const rng = makeRng(state.seed, `round-${nextRound}`)
      const demandJitter = Number(((random(rng)[0] - 0.5) * 0.04).toFixed(2))
      return {
        ...state,
        round: nextRound,
        phase: 'rolling',
        demandFactor: Math.max(0.95, Number((script.demandFactor + demandJitter).toFixed(2))),
        supplyCostInflPct: script.supplyCostInflPct,
        clues: Array.from(new Set([...state.clues, script.clue])),
        feed: addFeed(state, `Sang ${script.label}: ${script.headline}`),
      }
    }
  }
}
