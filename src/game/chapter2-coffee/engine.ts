import { hashSeed, random } from '../random.ts'
import { generateGameSeed } from '../seed.ts'
import { analyzeCoffeeState } from './coach.ts'
import {
  COFFEE_INVESTMENTS,
  COFFEE_MODELS,
  COFFEE_RATES,
  COFFEE_SEASONS,
  COFFEE_TILES,
  COFFEE_WIN_GOALS,
  DRINK_GROUPS,
  INGREDIENT_CATALOG,
  INGREDIENT_KEYS,
} from './data.ts'
import type {
  CoffeeAction,
  CoffeeEncounter,
  CoffeeEncounterChoice,
  CoffeeInventory,
  CoffeeInvestmentSpec,
  CoffeeLedgerEntry,
  CoffeeRunState,
  DrinkGroupId,
  DrinkGroupReportLine,
  EncounterFact,
  IngredientKey,
  InvestmentId,
  MonthlyPnlReport,
  PriceTier,
} from './types.ts'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const roundQty = (value: number) => Math.max(0, Math.round(value * 1000) / 1000)
const vnd = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`
const shortM = (value: number) => {
  const m = value / 1_000_000
  return `${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '')}M`
}

const EMPTY_INVENTORY: CoffeeInventory = {
  phinPowderKg: 0,
  espressoBeansKg: 0,
  freshMilkLiters: 0,
  condensedMilkCans: 0,
  matchaSyrupPacks: 0,
  cupsAndLidsPacks: 0,
}

const EMPTY_INVESTMENTS: Record<InvestmentId, boolean> = {
  espresso1Group: false,
  espresso2Group: false,
  proGrinder: false,
  pastryDisplay: false,
  deliveryApp: false,
  retailBeans: false,
  morningKiosk: false,
  roasteryContract: false,
  industrialFridge: false,
}

export function hasEspressoMachine(state: Pick<CoffeeRunState, 'investments'>): boolean {
  return Boolean(state.investments.espresso1Group || state.investments.espresso2Group)
}

export function getCoffeeDiscountFactor(state: Pick<CoffeeRunState, 'investments' | 'roasteryEquity'>): number {
  let discount = 0
  if (state.investments.roasteryContract) discount += COFFEE_RATES.roasteryDiscountPct
  if (state.roasteryEquity > 0) discount += COFFEE_RATES.roasteryBeanExtraDiscount
  return Math.max(0.75, 1 - discount)
}

export function getIngredientUnitPrice(
  state: Pick<CoffeeRunState, 'investments' | 'roasteryEquity'>,
  key: IngredientKey,
): number {
  const base = INGREDIENT_CATALOG[key].unitPrice
  if (key === 'phinPowderKg' || key === 'espressoBeansKg') {
    return Math.round(base * getCoffeeDiscountFactor(state))
  }
  return base
}

export function computeInventoryValue(
  state: Pick<CoffeeRunState, 'inventory'>,
): number {
  let total = 0
  for (const key of INGREDIENT_KEYS) {
    total += Math.round((state.inventory[key] ?? 0) * INGREDIENT_CATALOG[key].unitPrice)
  }
  return total
}

export function computeEquipmentBookValue(
  state: Pick<CoffeeRunState, 'equipmentLedger' | 'reports'>,
): number {
  const closedMonths = state.reports.length
  let total = 0
  for (const rec of state.equipmentLedger) {
    const monthsHeld = Math.max(0, closedMonths - rec.acquiredReportsCount)
    const factor = Math.max(
      COFFEE_RATES.equipmentMinResidual,
      1 - COFFEE_RATES.equipmentDepreciationMonthly * monthsHeld,
    )
    total += Math.round(rec.cost * factor)
  }
  return total
}

export function computeRoasteryDepositValue(state: Pick<CoffeeRunState, 'investments'>): number {
  return state.investments.roasteryContract ? 15_000_000 : 0
}

export function computeCoffeeLiquidationCash(
  state: Pick<
    CoffeeRunState,
    'cash' | 'savings' | 'bondFund' | 'roasteryEquity' | 'investments' | 'inventory' | 'equipmentLedger' | 'reports'
  >,
): number {
  return (
    state.cash
    + state.savings
    + state.bondFund
    + state.roasteryEquity
    + computeRoasteryDepositValue(state)
    + computeInventoryValue(state)
    + computeEquipmentBookValue(state)
  )
}

export function computeCoffeeNetWorth(
  state: Pick<
    CoffeeRunState,
    | 'cash'
    | 'savings'
    | 'bondFund'
    | 'roasteryEquity'
    | 'investments'
    | 'inventory'
    | 'equipmentLedger'
    | 'reports'
    | 'debt'
    | 'pendingObligations'
  >,
): number {
  return computeCoffeeLiquidationCash(state) - state.debt - (state.pendingObligations ?? 0)
}

export function computeNetCash(state: Pick<CoffeeRunState, 'cash' | 'savings' | 'debt'>): number {
  return state.cash + state.savings - state.debt
}

function effectiveBomQty(
  state: Pick<CoffeeRunState, 'investments'>,
  group: DrinkGroupId,
  key: IngredientKey,
): number {
  const raw = DRINK_GROUPS[group].bom[key] ?? 0
  if (!raw) return 0
  if (state.investments.proGrinder && (key === 'phinPowderKg' || key === 'espressoBeansKg')) {
    return roundQty(raw * 0.92)
  }
  return raw
}

function maxCupsForPrivateBom(
  state: Pick<CoffeeRunState, 'investments'>,
  inv: CoffeeInventory,
  group: DrinkGroupId,
): number {
  const bom = DRINK_GROUPS[group].bom
  let maxCups = Number.POSITIVE_INFINITY
  for (const key of INGREDIENT_KEYS) {
    if (!bom[key]) continue
    const perCup = effectiveBomQty(state, group, key)
    if (perCup <= 0) continue
    maxCups = Math.min(maxCups, Math.floor((inv[key] ?? 0) / perCup + 1e-9))
  }
  return Number.isFinite(maxCups) ? Math.max(0, maxCups) : 0
}

export function computeEstimatedCups(state: CoffeeRunState): number {
  const inv = state.inventory
  const hardCupCap = Math.floor((inv.cupsAndLidsPacks ?? 0) / 0.01 + 1e-9)
  if (hardCupCap <= 0) return 0
  const phinMax = maxCupsForPrivateBom(state, inv, 'phin')
  const espMax = hasEspressoMachine(state) ? maxCupsForPrivateBom(state, inv, 'espresso') : 0
  const trendMax = state.menu.trendEnabled ? maxCupsForPrivateBom(state, inv, 'trend') : 0
  // Sữa tươi dùng chung giữa Espresso & Trend — không vượt quá lượng sữa tươi thực tế hiện có
  const totalMilkCap = Math.floor((inv.freshMilkLiters ?? 0) / 0.13 + 1e-9)
  const milkDependentSold = Math.min(espMax + trendMax, totalMilkCap)
  return Math.min(hardCupCap, phinMax + milkDependentSold)
}

interface OperationalSim {
  seasonLabel: string
  demandCups: number
  cupsSold: number
  missedCups: number
  drinkBreakdown: Record<DrinkGroupId, DrinkGroupReportLine>
  drinkRevenue: number
  drinkCogs: number
  sideRevenue: number
  sideCogs: number
  revenue: number
  variableCost: number
  fixedCost: number
  appCommission: number
  milkSpoiledLiters: number
  milkSpoilageLoss: number
  loanInterest: number
  savingsInterest: number
  bondFundIncome: number
  roasteryDividend: number
  investmentIncome: number
  projectedProfit: number
  operatingCashDelta: number
  nextInventory: CoffeeInventory
  bottleneckIngredient: IngredientKey | null
  blendedAvgTicket: number
  blendedCogsPerCup: number
  isBreakEven: boolean
}

function computeDemandByGroup(state: CoffeeRunState): {
  seasonLabel: string
  seasonMultiplier: number
  groupDemand: Record<DrinkGroupId, number>
  totalDemand: number
} {
  const season = COFFEE_SEASONS[clamp(state.month - 1, 0, COFFEE_SEASONS.length - 1)]
  const ratingFactor = clamp(0.70 + (state.rating - 3.0) * 0.25, 0.50, 1.35)
  const mktMult = clamp(1 + state.marketingBoostPct / 100, 0.70, 1.85)
  const espressoOn = hasEspressoMachine(state)
  const trendOn = state.menu.trendEnabled

  const espressoAppeal = state.investments.espresso2Group ? 1.22 : state.investments.espresso1Group ? 1.15 : 1.0
  const trendAppeal = trendOn ? (state.month >= 4 ? 1.16 : 1.08) : 1.0
  const pastryAppeal = state.investments.pastryDisplay ? 1.06 : 1.0
  const deliveryMult = state.deliveryAppActive ? 1.24 : 1.0

  const footfall =
    state.baseDemandCups
    * season.demandMultiplier
    * ratingFactor
    * mktMult
    * espressoAppeal
    * trendAppeal
    * pastryAppeal
    * deliveryMult

  let shares: Record<DrinkGroupId, number>
  if (espressoOn && trendOn) {
    shares = { phin: 0.40, espresso: 0.35, trend: 0.25 }
  } else if (espressoOn) {
    shares = { phin: 0.52, espresso: 0.48, trend: 0 }
  } else if (trendOn) {
    shares = { phin: 0.68, espresso: 0, trend: 0.32 }
  } else {
    shares = { phin: 1.0, espresso: 0, trend: 0 }
  }

  const groupDemand: Record<DrinkGroupId, number> = {
    phin:
      Math.round(footfall * shares.phin * DRINK_GROUPS.phin.demandFactor[state.menu.pricing.phin])
      + (state.investments.morningKiosk ? 380 : 0),
    espresso: espressoOn
      ? Math.round(footfall * shares.espresso * DRINK_GROUPS.espresso.demandFactor[state.menu.pricing.espresso])
      : 0,
    trend: trendOn
      ? Math.round(footfall * shares.trend * DRINK_GROUPS.trend.demandFactor[state.menu.pricing.trend])
      : 0,
  }

  const rawTotal = groupDemand.phin + groupDemand.espresso + groupDemand.trend
  const cap = Math.max(0, state.maxCapacityCups)
  if (rawTotal > cap && rawTotal > 0) {
    const scale = cap / rawTotal
    groupDemand.phin = Math.floor(groupDemand.phin * scale)
    groupDemand.espresso = Math.floor(groupDemand.espresso * scale)
    groupDemand.trend = Math.floor(groupDemand.trend * scale)
    const remainder = cap - (groupDemand.phin + groupDemand.espresso + groupDemand.trend)
    if (remainder > 0) groupDemand.phin += remainder
  }

  return {
    seasonLabel: season.label,
    seasonMultiplier: season.demandMultiplier,
    groupDemand,
    totalDemand: groupDemand.phin + groupDemand.espresso + groupDemand.trend,
  }
}

function simulateMonthOperations(state: CoffeeRunState): OperationalSim {
  const { seasonLabel, seasonMultiplier, groupDemand, totalDemand } = computeDemandByGroup(state)
  const inv = state.inventory

  // Bước 1: Tính trần từng nhóm theo nguyên liệu riêng của nhóm (chưa xét sữa tươi / ly dùng chung)
  const phinCoffeeMax = Math.floor((inv.phinPowderKg ?? 0) / Math.max(1e-6, effectiveBomQty(state, 'phin', 'phinPowderKg')) + 1e-9)
  const phinCondMax = Math.floor((inv.condensedMilkCans ?? 0) / (DRINK_GROUPS.phin.bom.condensedMilkCans ?? 0.08) + 1e-9)
  let soldPhin = Math.min(groupDemand.phin, phinCoffeeMax, phinCondMax)

  const espBeansMax = Math.floor((inv.espressoBeansKg ?? 0) / Math.max(1e-6, effectiveBomQty(state, 'espresso', 'espressoBeansKg')) + 1e-9)
  let soldEspresso = Math.min(groupDemand.espresso, espBeansMax)

  const matchaMax = Math.floor((inv.matchaSyrupPacks ?? 0) / (DRINK_GROUPS.trend.bom.matchaSyrupPacks ?? 0.025) + 1e-9)
  let soldTrend = Math.min(groupDemand.trend, matchaMax)

  // Bước 2: Chia sẻ Sữa tươi giữa Espresso (0.12L/ly) & Trend (0.15L/ly) theo tỷ lệ nhu cầu
  const milkPerEsp = DRINK_GROUPS.espresso.bom.freshMilkLiters ?? 0.12
  const milkPerTrend = DRINK_GROUPS.trend.bom.freshMilkLiters ?? 0.15
  const milkNeeded = soldEspresso * milkPerEsp + soldTrend * milkPerTrend
  let milkLimited = false
  if (milkNeeded > (inv.freshMilkLiters ?? 0) + 1e-9 && milkNeeded > 0) {
    milkLimited = true
    const scale = (inv.freshMilkLiters ?? 0) / milkNeeded
    soldEspresso = Math.floor(soldEspresso * scale)
    soldTrend = Math.floor(soldTrend * scale)
    const milkLeft = (inv.freshMilkLiters ?? 0) - (soldEspresso * milkPerEsp + soldTrend * milkPerTrend)
    if (milkLeft >= milkPerEsp && soldEspresso < groupDemand.espresso && soldEspresso < espBeansMax) {
      soldEspresso += 1
    } else if (milkLeft >= milkPerTrend && soldTrend < groupDemand.trend && soldTrend < matchaMax) {
      soldTrend += 1
    }
  }

  // Bước 3: Chia sẻ Ly-Nắp-Ống hút (0.01 lốc = 1 bộ / ly) trên cả 3 nhóm
  const maxCupsFromPack = Math.floor((inv.cupsAndLidsPacks ?? 0) / 0.01 + 1e-9)
  const prelimTotal = soldPhin + soldEspresso + soldTrend
  let cupsLimited = false
  if (prelimTotal > maxCupsFromPack && prelimTotal > 0) {
    cupsLimited = true
    const scale = maxCupsFromPack / prelimTotal
    soldPhin = Math.floor(soldPhin * scale)
    soldEspresso = Math.floor(soldEspresso * scale)
    soldTrend = Math.floor(soldTrend * scale)
    let rem = maxCupsFromPack - (soldPhin + soldEspresso + soldTrend)
    while (rem > 0) {
      if (soldPhin < groupDemand.phin && soldPhin < phinCoffeeMax && soldPhin < phinCondMax) {
        soldPhin += 1
      } else if (soldEspresso < groupDemand.espresso && soldEspresso < espBeansMax) {
        soldEspresso += 1
      } else if (soldTrend < groupDemand.trend && soldTrend < matchaMax) {
        soldTrend += 1
      } else {
        break
      }
      rem -= 1
    }
  }

  const soldByGroup: Record<DrinkGroupId, number> = {
    phin: soldPhin,
    espresso: soldEspresso,
    trend: soldTrend,
  }

  // Khấu trừ nguyên liệu thật trên bản sao workInv cho đúng số ly đã bán
  const workInv: CoffeeInventory = { ...inv }
  const drinkBreakdown = {} as Record<DrinkGroupId, DrinkGroupReportLine>
  let drinkRevenue = 0
  let drinkCogs = 0

  for (const g of ['phin', 'espresso', 'trend'] as DrinkGroupId[]) {
    const sold = soldByGroup[g]
    const demand = groupDemand[g]
    const missed = Math.max(0, demand - sold)
    const price = DRINK_GROUPS[g].prices[state.menu.pricing[g]]
    const rev = sold * price
    let groupCogs = 0

    for (const key of INGREDIENT_KEYS) {
      const perCup = effectiveBomQty(state, g, key)
      if (!perCup || sold <= 0) continue
      const used = roundQty(perCup * sold)
      const actualUsed = Math.min(workInv[key] ?? 0, used)
      workInv[key] = roundQty((workInv[key] ?? 0) - actualUsed)
      groupCogs += Math.round(actualUsed * INGREDIENT_CATALOG[key].unitPrice)
    }

    drinkBreakdown[g] = { demand, sold, missed, revenue: rev, cogs: groupCogs }
    drinkRevenue += rev
    drinkCogs += groupCogs
  }

  // Xác định nguyên liệu nghẽn cổ chai chính (nếu bỏ lỡ khách)
  let bottleneckIngredient: IngredientKey | null = null
  if (cupsLimited) {
    bottleneckIngredient = 'cupsAndLidsPacks'
  } else if (milkLimited) {
    bottleneckIngredient = 'freshMilkLiters'
  } else if (groupDemand.phin > soldPhin) {
    bottleneckIngredient = phinCoffeeMax <= phinCondMax ? 'phinPowderKg' : 'condensedMilkCans'
  } else if (groupDemand.espresso > soldEspresso) {
    bottleneckIngredient = 'espressoBeansKg'
  } else if (groupDemand.trend > soldTrend) {
    bottleneckIngredient = 'matchaSyrupPacks'
  }

  // Hao hụt Sữa tươi tồn cuối tháng (35% cơ bản, 12% nếu có Tủ mát công nghiệp)
  const spoilageRate = state.investments.industrialFridge ? COFFEE_RATES.milkSpoilageFridge : COFFEE_RATES.milkSpoilageBase
  const milkSpoiledLiters = roundQty(workInv.freshMilkLiters * spoilageRate)
  workInv.freshMilkLiters = roundQty(workInv.freshMilkLiters - milkSpoiledLiters)
  const milkSpoilageLoss = Math.round(milkSpoiledLiters * INGREDIENT_CATALOG.freshMilkLiters.unitPrice)

  const cupsSold = soldPhin + soldEspresso + soldTrend
  const missedCups = Math.max(0, totalDemand - cupsSold)

  // Doanh thu phụ: Tủ bánh ngọt & Túi hạt rang mang về
  const pastryCount = state.investments.pastryDisplay ? Math.round(cupsSold * 0.22) : 0
  const pastryRev = pastryCount * 35_000
  const pastryCogs = pastryCount * 18_000
  const retailBags = state.investments.retailBeans ? Math.round((25 + state.rating * 5) * seasonMultiplier) : 0
  const retailRev = retailBags * 120_000
  const retailCogs = retailBags * 66_000
  const sideRevenue = pastryRev + retailRev
  const sideCogs = pastryCogs + retailCogs

  // Hoa hồng 22% trên phần đơn qua App giao đồ ăn
  const appCommission = state.deliveryAppActive
    ? Math.round(drinkRevenue * (0.24 / 1.24) * COFFEE_RATES.appCommissionPct)
    : 0

  const fixedCost = state.fixedCost
  const savingsInterest = Math.round(state.savings * COFFEE_RATES.savingsMonthly)
  const bondFundIncome = Math.round(state.bondFund * COFFEE_RATES.bondFundMonthly)
  const divRate = clamp(0.012 + (seasonMultiplier - 0.80) * 0.013, 0.012, 0.018)
  const roasteryDividend = state.roasteryEquity > 0 ? Math.round(state.roasteryEquity * divRate) : 0
  const investmentIncome = savingsInterest + bondFundIncome + roasteryDividend
  const loanInterest = Math.round(state.debt * COFFEE_RATES.loanMonthly)

  const revenue = drinkRevenue + sideRevenue
  const variableCost = drinkCogs + sideCogs
  const projectedProfit = revenue + investmentIncome - fixedCost - variableCost - appCommission - milkSpoilageLoss - loanInterest
  const operatingCashDelta = revenue + investmentIncome - fixedCost - sideCogs - appCommission - loanInterest

  const blendedAvgTicket = cupsSold > 0
    ? Math.round(drinkRevenue / cupsSold)
    : DRINK_GROUPS.phin.prices[state.menu.pricing.phin]
  const blendedCogsPerCup = cupsSold > 0 ? Math.round(drinkCogs / cupsSold) : 9_000

  return {
    seasonLabel,
    demandCups: totalDemand,
    cupsSold,
    missedCups,
    drinkBreakdown,
    drinkRevenue,
    drinkCogs,
    sideRevenue,
    sideCogs,
    revenue,
    variableCost,
    fixedCost,
    appCommission,
    milkSpoiledLiters,
    milkSpoilageLoss,
    loanInterest,
    savingsInterest,
    bondFundIncome,
    roasteryDividend,
    investmentIncome,
    projectedProfit,
    operatingCashDelta,
    nextInventory: workInv,
    bottleneckIngredient,
    blendedAvgTicket,
    blendedCogsPerCup,
    isBreakEven: projectedProfit >= 0,
  }
}

export function computeProjectedMonthPnl(state: CoffeeRunState) {
  const sim = simulateMonthOperations(state)
  return {
    seasonLabel: sim.seasonLabel,
    demandCups: sim.demandCups,
    cupsSold: sim.cupsSold,
    missedCups: sim.missedCups,
    drinkBreakdown: sim.drinkBreakdown,
    sideRevenue: sim.sideRevenue,
    sideCogs: sim.sideCogs,
    revenue: sim.revenue,
    fixedCost: sim.fixedCost,
    variableCost: sim.variableCost,
    appCommission: sim.appCommission,
    milkSpoiledLiters: sim.milkSpoiledLiters,
    milkSpoilageLoss: sim.milkSpoilageLoss,
    loanInterest: sim.loanInterest,
    savingsInterest: sim.savingsInterest,
    bondFundIncome: sim.bondFundIncome,
    roasteryDividend: sim.roasteryDividend,
    investmentIncome: sim.investmentIncome,
    projectedProfit: sim.projectedProfit,
    bottleneckIngredient: sim.bottleneckIngredient,
    netWorth: computeCoffeeNetWorth(state),
    isBreakEven: sim.isBreakEven,
  }
}

export function computeSmartRestockQuote(state: CoffeeRunState): {
  needed: Record<IngredientKey, number>
  totalCost: number
  totalUnits: number
} {
  const { groupDemand } = computeDemandByGroup(state)
  const req: Record<IngredientKey, number> = { ...EMPTY_INVENTORY }

  for (const g of ['phin', 'espresso', 'trend'] as DrinkGroupId[]) {
    const dem = groupDemand[g]
    if (dem <= 0) continue
    for (const key of INGREDIENT_KEYS) {
      const perCup = effectiveBomQty(state, g, key)
      if (!perCup) continue
      // Nguyên liệu khô chừa nhẹ +5%; sữa tươi chỉ nhập vừa đủ 100% nhu cầu tránh hư hỏng
      const buffer = key === 'freshMilkLiters' ? 1.0 : 1.05
      req[key] += dem * perCup * buffer
    }
  }

  const needed: Record<IngredientKey, number> = { ...EMPTY_INVENTORY }
  let totalCost = 0
  let totalUnits = 0

  for (const key of INGREDIENT_KEYS) {
    const shortfall = Math.max(0, Math.ceil(req[key] - (state.inventory[key] ?? 0)))
    needed[key] = shortfall
    if (shortfall > 0) {
      totalCost += shortfall * getIngredientUnitPrice(state, key)
      totalUnits += shortfall
    }
  }

  return { needed, totalCost, totalUnits }
}

function syncDerivedMetrics(state: CoffeeRunState): CoffeeRunState {
  const sim = simulateMonthOperations(state)
  return {
    ...state,
    stockCups: computeEstimatedCups(state),
    avgTicket: sim.blendedAvgTicket,
    cogsPerCup: sim.blendedCogsPerCup,
  }
}

function addFeed(state: Pick<CoffeeRunState, 'feed'>, msg: string): string[] {
  return [msg, ...state.feed].slice(0, 16)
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
    netCashAfter: computeCoffeeNetWorth(after),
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
      label: 'Tiền mặt · TS Ròng',
      value: `${shortM(state.cash)} · ${shortM(pnl.netWorth)}`,
      tone: state.cash < 5_000_000 ? 'negative' : 'positive',
    },
    {
      label: `Pha tối đa / Khách T${state.month}`,
      value: `~${state.stockCups.toLocaleString('vi-VN')} / ${pnl.demandCups.toLocaleString('vi-VN')} ly`,
      tone: pnl.missedCups > 0 ? 'negative' : 'positive',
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
          label: 'Bột Phin / Sữa tươi / Ly',
          value: `${state.inventory.phinPowderKg}kg · ${state.inventory.freshMilkLiters}L · ${state.inventory.cupsAndLidsPacks} lốc`,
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
    schemaVersion: 2,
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
    bondFund: 0,
    roasteryEquity: 0,
    debt: initialDebt,
    pendingObligations: 0,
    modelId: null,
    modelName: '',
    baseDemandCups: 0,
    avgTicket: 0,
    fixedCost: 0,
    cogsPerCup: 0,
    maxCapacityCups: 0,
    rating: 3.7,
    stockCups: 0,
    inventory: { ...EMPTY_INVENTORY },
    menu: {
      pricing: { phin: 'standard', espresso: 'standard', trend: 'standard' },
      trendEnabled: true,
    },
    investments: { ...EMPTY_INVESTMENTS },
    deliveryAppActive: false,
    equipmentLedger: [],
    marketingBoostPct: 0,
    upgradeLevel: 0,
    staffLevel: 0,
    pendingEncounter: null,
    lastMonthReport: null,
    reports: [],
    feed: ['Chọn mô hình quán cà phê thực tế để khai trương Tháng 1/6.'],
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

  switch (tile.kind) {
    case 'supply': {
      const bottleText = pnl.bottleneckIngredient
        ? `Thiếu ${INGREDIENT_CATALOG[pnl.bottleneckIngredient].name} (lỡ ${pnl.missedCups} ly)`
        : 'Nguyên liệu đủ đáp ứng khách T' + state.month
      const quote = computeSmartRestockQuote(state)
      const smartChoices: CoffeeEncounterChoice[] = quote.totalUnits > 0
        ? [
            {
              id: 'supply_smart',
              label: `Nhập vừa đủ bán Tháng ${state.month} (−${shortM(quote.totalCost)})`,
              detail: 'Tự động tính đúng phần nguyên liệu vật lý còn thiếu theo công thức pha chế.',
              cost: quote.totalCost,
              impactChips: [`+${quote.totalUnits} đv NL`, 'Đủ bán tháng'],
            },
          ]
        : []
      const extraFacts: EncounterFact[] = [
        { label: 'Tình trạng kho', value: bottleText, tone: pnl.missedCups > 0 ? 'negative' : 'positive' },
      ]
      if (rollRand < 0.45) {
        return {
          id,
          tileId,
          kind: tile.kind,
          title: 'Nhà Rang Xay & Kho Sỉ Xả Hàng (−18%)',
          description: `Lô nguyên liệu mới chiết khấu sâu: Bột Phin, Sữa đặc, Matcha và Ly-Nắp đủ pha ngay khi có khách.`,
          facts: buildCoffeeFacts(state, extraFacts),
          choices: enrichChoices(state, [
            ...smartChoices,
            {
              id: 'sup_promo_bulk',
              label: 'Chốt Gói Pha Phin + Matcha Sỉ (−4.8M)',
              detail: '+15 kg Bột phin · +36 hộp Sữa đặc · +4 gói Matcha · +6 lốc Ly-Nắp.',
              cost: 4_800_000,
              impactChips: ['+15kg Phin', '+36 hộp Sữa', '+6 lốc Ly'],
            },
            {
              id: 'sup_promo_mid',
              label: 'Chốt Gói Pha Máy & Sữa Tươi (−3.4M)',
              detail: '+6 kg Hạt Espresso · +36 L Sữa tươi · +3 gói Matcha · +4 lốc Ly.',
              cost: 3_400_000,
              impactChips: ['+6kg Hạt', '+36L Sữa', '+4 lốc Ly'],
            },
            { id: 'skip', label: 'Kho hiện tại đủ pha, đi tiếp', detail: 'Giữ nguyên tiền mặt.', impactChips: ['0đ chi phí'] },
          ]),
        }
      }
      return {
        id,
        tileId,
        kind: tile.kind,
        title: tile.name,
        description: `Chọn gói nguyên liệu vật lý phù hợp với các nhóm đồ uống quán đang bán.`,
        facts: buildCoffeeFacts(state, extraFacts),
        choices: enrichChoices(state, [
          ...smartChoices,
          {
            id: 'pack_bulk',
            label: 'Nhập Gói Toàn Quán Tháng (−5.6M)',
            detail: '+12 kg Bột phin · +5 kg Hạt · +24L Sữa tươi · +24 hộp Sữa đặc · +8 lốc Ly.',
            cost: 5_600_000,
            impactChips: ['+12kg Phin', '+5kg Hạt', '+8 lốc Ly'],
          },
          {
            id: 'pack_small',
            label: 'Bổ sung Phin & Ly-Nắp thiết yếu (−2.8M)',
            detail: '+10 kg Bột phin · +24 hộp Sữa đặc · +5 lốc Ly-Nắp.',
            cost: 2_800_000,
            impactChips: ['+10kg Phin', '+5 lốc Ly'],
          },
          { id: 'skip', label: 'Kho đủ dùng, đi tiếp', detail: 'Không phát sinh chi phí nhập hàng.', impactChips: ['0đ chi phí'] },
        ]),
      }
    }

    case 'upgrade': {
      const strategicOrder: readonly InvestmentId[] = ['espresso1Group', 'industrialFridge', 'pastryDisplay', 'roasteryContract']
      const nextInvId = strategicOrder.find(invId => !state.investments[invId])
      const strategicSpec = nextInvId ? COFFEE_INVESTMENTS.find(item => item.id === nextInvId) : undefined
      const upgradeChoices: CoffeeEncounterChoice[] = strategicSpec
        ? [
            {
              id: `upgrade_invest_${strategicSpec.id}`,
              label: `Đầu tư ${strategicSpec.name} (−${shortM(strategicSpec.cost)})`,
              detail: strategicSpec.summary,
              cost: strategicSpec.cost,
              impactChips: strategicSpec.effectChips.slice(0, 3),
            },
          ]
        : []
      return {
        id,
        tileId,
        kind: tile.kind,
        title: tile.name,
        description: `Đầu tư thiết bị, chuẩn hóa quầy pha chế hoặc thuê trả góp theo tháng để nâng công suất & biên lãi.`,
        facts: buildCoffeeFacts(state, [
          { label: 'Công suất / giờ cao điểm', value: `${state.maxCapacityCups.toLocaleString('vi-VN')} ly/th`, tone: 'neutral' },
          { label: 'Pha Máy Espresso', value: hasEspressoMachine(state) ? 'Đã mở khóa' : 'Chưa có máy', tone: hasEspressoMachine(state) ? 'positive' : 'negative' },
        ]),
        choices: enrichChoices(state, [
          ...upgradeChoices,
          { id: 'upgrade_pro', label: `Nâng cấp ${tile.shortName} Chuẩn Barista (−9M)`, detail: '+280 ly công suất/th · +0,2★ · tăng tài sản thiết bị khấu hao.', cost: 9_000_000, impactChips: ['+280 công suất', '+0,2★'] },
          { id: 'upgrade_light', label: 'Chỉnh trang quầy & dụng cụ (−3.5M)', detail: '+120 ly công suất · +0,1★ đánh giá quán.', cost: 3_500_000, impactChips: ['+120 công suất', '+0,1★'] },
          { id: 'upgrade_lease', label: 'Thuê trả chậm thiết bị (−3M + 5M cuối tháng)', detail: '+200 ly công suất · +0,15★ · trả 5M khi chốt tháng.', cost: 3_000_000, obligation: 5_000_000, impactChips: ['+200 công suất', '+0,15★'] },
          { id: 'skip', label: 'Giữ vốn lưu động, chưa nâng cấp', detail: 'Không phát sinh chi phí.', impactChips: ['Giữ vốn'] },
        ]),
      }
    }

    case 'marketing': {
      if (rollRand < 0.4) {
        return {
          id,
          tileId,
          kind: tile.kind,
          title: 'KOL Ẩm Thực Khu Vực Đề Nghị Review',
          description: 'Kênh review địa phương nhận quay clip ngắn về món Cà phê Muối & Matcha Latte tại quán.',
          facts: buildCoffeeFacts(state, [
            { label: 'Khách dự kiến tháng này', value: `${pnl.demandCups} ly`, tone: 'neutral' },
          ]),
          choices: enrichChoices(state, [
            { id: 'mkt_kol', label: 'Tài trợ gói Clip Viral (−5M)', detail: '+22% lượng khách tháng này · +0,15★ uy tín.', cost: 5_000_000, impactChips: ['+22% khách', '+0,15★'] },
            { id: 'mkt_kol_defer', label: 'Hợp tác trả 2 đợt (−2M + 2.5M)', detail: 'Trả 2M ngay + 2.5M tại Xuất Phát · +15% khách.', cost: 2_000_000, obligation: 2_500_000, impactChips: ['+15% khách', 'Hoãn 2.5M'] },
            { id: 'skip', label: 'Tập trung khách quen vãng lai', detail: 'Không tốn chi phí quảng cáo.', impactChips: ['0đ ngân sách'] },
          ]),
        }
      }
      return {
        id,
        tileId,
        kind: tile.kind,
        title: tile.name,
        description: 'Đẩy truyền thông kéo thêm khách đặt món ngay trong tháng này.',
        facts: buildCoffeeFacts(state),
        choices: enrichChoices(state, [
          { id: 'mkt_big', label: 'Chiến dịch Combo Sáng + Ads bán kính 2km (−6M)', detail: '+18% lượng khách tháng này.', cost: 6_000_000, impactChips: ['+18% khách'] },
          { id: 'mkt_small', label: 'Phát thẻ tích điểm quanh văn phòng (−3M)', detail: '+9% lượng khách tháng này.', cost: 3_000_000, impactChips: ['+9% khách'] },
          { id: 'skip', label: 'Giữ khách tự nhiên', detail: 'Không chi thêm ngân sách.', impactChips: ['0đ ngân sách'] },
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
          description: 'Ca sáng cuối tuần thiếu thợ pha phin & đánh sữa Latte. Chọn phương án xoay ca giữ công suất.',
          facts: buildCoffeeFacts(state, [
            { label: 'Công suất hiện tại', value: `${state.maxCapacityCups} ly/th`, tone: 'neutral' },
          ]),
          choices: enrichChoices(state, [
            { id: 'staff_temp_hire', label: 'Thuê Barista thay ca lành nghề (−4.5M)', detail: 'Giữ nguyên nhịp quán, +100 ly phục vụ & +0,1★.', cost: 4_500_000, impactChips: ['+100 công suất', '+0,1★'] },
            { id: 'staff_split_hire', label: 'Thuê thời vụ trả lương cuối tháng (−1.5M + 3.5M)', detail: 'Trả 1.5M ngay + 3.5M tại Xuất Phát · giữ ca ổn định.', cost: 1_500_000, obligation: 3_500_000, impactChips: ['Giữ nguyên ca', 'Hoãn 3.5M'] },
            { id: 'skip', label: 'Tự gồng ca không thuê thêm (0đ)', detail: 'Quá tải giờ cao điểm: −120 ly công suất & −0,15★.', impactChips: ['−120 công suất', '−0,15★'] },
          ]),
        }
      }
      return {
        id,
        tileId,
        kind: tile.kind,
        title: tile.name,
        description: 'Đào tạo tay nghề pha phin, chiết xuất espresso & chăm sóc khách để ra ly đều hơn.',
        facts: buildCoffeeFacts(state),
        choices: enrichChoices(state, [
          { id: 'staff_train', label: 'Đào tạo Barista chuyên sâu (−5M)', detail: '+0,3★ đánh giá · +200 ly công suất giờ cao điểm.', cost: 5_000_000, impactChips: ['+0,3★', '+200 công suất'] },
          { id: 'staff_bonus', label: 'Thưởng KPI chất lượng ly (−2M)', detail: '+0,15★ đánh giá quán.', cost: 2_000_000, impactChips: ['+0,15★'] },
          { id: 'skip', label: 'Họp nhắc quy trình đầu ca (0đ)', detail: '+0,05★ giữ tinh thần.', impactChips: ['+0,05★'] },
        ]),
      }
    }

    case 'trend': {
      const canGroupBig =
        state.inventory.phinPowderKg >= 3
        && state.inventory.condensedMilkCans >= 10
        && state.inventory.cupsAndLidsPacks >= 1.2
      const canGroupSmall =
        state.inventory.phinPowderKg >= 1.25
        && state.inventory.condensedMilkCans >= 4
        && state.inventory.cupsAndLidsPacks >= 0.5

      if (rollRand < 0.30) {
        return {
          id,
          tileId,
          kind: tile.kind,
          title: 'Đơn Đặt Họp Văn Phòng Quanh Khu',
          description: 'Khách công ty đặt làm mới 120 ly Phin Sữa Đá giao trong ngày. Khách đặt mới pha và trừ thẳng vào nguyên liệu.',
          facts: buildCoffeeFacts(state, [
            {
              label: 'Đủ NL cho 120 ly Phin?',
              value: canGroupBig ? 'Đủ 3kg Phin · 10 hộp Sữa · 1,2 lốc Ly' : 'Chưa đủ NL đơn lớn',
              tone: canGroupBig ? 'positive' : 'negative',
            },
          ]),
          choices: enrichChoices(state, [
            {
              id: 'accept_group',
              label: 'Nhận đơn pha 120 ly ngay (−3kg Phin · −10 sữa · −1,2 lốc ly · +4.2M)',
              detail: canGroupBig ? 'Pha mới giao ngay: thu +4.2M tiền mặt & +0,1★.' : 'Chưa đủ nguyên liệu Bột phin / Sữa đặc / Ly-Nắp trong kho.',
              gain: 4_200_000,
              impactChips: ['+4.2M mặt', '−3kg Phin', '+0,1★'],
            },
            {
              id: 'small_group',
              label: 'Nhận đơn 50 ly phòng họp (−1,25kg Phin · −4 sữa · −0,5 lốc ly · +1.8M)',
              detail: canGroupSmall ? 'Thu +1.8M tiền mặt · trừ đúng nguyên liệu 50 ly.' : 'Chưa đủ nguyên liệu trong kho.',
              gain: 1_800_000,
              impactChips: ['+1.8M mặt', '−1,25kg Phin'],
            },
            { id: 'skip', label: 'Từ chối để giữ nguyên liệu bán lẻ tại quán', detail: 'Không trừ kho.', impactChips: ['Giữ nguyên kho'] },
          ]),
        }
      }
      if (rollRand < 0.60) {
        return {
          id,
          tileId,
          kind: tile.kind,
          title: 'Bùng Nổ Sóng Matcha Latte & Cà Phê Muối',
          description: 'Khách trẻ tìm Matcha Latte và Cà phê Muối rất mạnh! Bật menu Trend và nhập sẵn Matcha sẽ hốt trọn đơn.',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'trend_launch', label: 'Ra mắt đợt Matcha & Muối + Nhập 5 gói Matcha (−3.2M)', detail: 'Bật Trend · +5 gói Matcha · +20L Sữa tươi · +16% khách tháng.', cost: 3_200_000, impactChips: ['+5 gói Matcha', '+20L Sữa', '+16% khách'] },
            { id: 'trend_trial', label: 'Bán thử nghiệm Matcha hiện có (−1.5M POSM)', detail: 'Bật Trend · +9% khách tháng này.', cost: 1_500_000, impactChips: ['+9% khách'] },
            { id: 'skip', label: 'Giữ menu hiện tại', detail: 'An toàn tiền mặt.', impactChips: ['Giữ nguyên vốn'] },
          ]),
        }
      }
      return {
        id,
        tileId,
        kind: tile.kind,
        title: 'Workshop Trải Nghiệm Pour-Over & Cold Brew',
        description: 'Buổi thử cà phê thủ công cuối tuần thu hút nhóm khách sẵn sàng chi trả cao.',
        facts: buildCoffeeFacts(state),
        choices: enrichChoices(state, [
          { id: 'trend_workshop', label: 'Tổ chức Workshop + tặng thử bánh (−3.8M)', detail: '+16% khách tháng này · +0,25★ đánh giá.', cost: 3_800_000, impactChips: ['+16% khách', '+0,25★'] },
          { id: 'trend_workshop_sponsor', label: 'Hợp tác cùng hội đồng hương địa phương (0đ)', detail: '+6% khách tháng này · +0,1★.', impactChips: ['+6% khách', '+0,1★'] },
          { id: 'skip', label: 'Không tổ chức để bán ổn định', detail: 'Giữ nguyên nhịp quán.', impactChips: ['Giữ nguyên nhịp'] },
        ]),
      }
    }

    case 'tax': {
      return {
        id,
        tileId,
        kind: tile.kind,
        title: 'Thuế Khoán Hộ Kinh Doanh & Phí Vận Hành',
        description: 'Đến kỳ đóng thuế hộ kinh doanh F&B và phí vệ sinh môi trường. Có thể đóng ngay, chia kỳ hoặc gia hạn về Xuất Phát.',
        facts: buildCoffeeFacts(state, [
          { label: 'Đóng đúng hạn', value: '3.2M (+0,05★)', tone: 'positive' },
          { label: 'Gia hạn cuối tháng', value: '3.8M tại Xuất Phát', tone: 'negative' },
        ]),
        choices: enrichChoices(state, [
          { id: 'pay_tax', label: 'Hoàn tất thuế ngay (−3.2M)', detail: 'Sạch nghĩa vụ tháng & +0,05★ uy tín.', cost: 3_200_000, impactChips: ['+0,05★', 'Sạch thuế'] },
          { id: 'tax_split', label: 'Đóng trước 1.4M · Hoãn 2.2M cuối tháng', detail: 'Tổng 3.6M, giữ lại 1.8M tiền mặt xoay vòng nhập sữa/hạt.', cost: 1_400_000, obligation: 2_200_000, impactChips: ['Giữ +1.8M mặt'] },
          { id: 'tax_defer', label: 'Gia hạn nộp toàn bộ cuối tháng (0đ + 3.8M)', detail: 'Chịu phụ phí chậm nộp tại Xuất Phát & −0,05★.', obligation: 3_800_000, impactChips: ['0đ lúc này', '−0,05★'] },
        ]),
      }
    }

    case 'bank': {
      const curObl = state.pendingObligations ?? 0
      const rawBankChoices: CoffeeEncounterChoice[] = [
        { id: 'bank_save', label: 'Gửi Quỹ Tiết Kiệm +15M (0,45%/th)', detail: 'Sinh lãi sát ngân hàng thực tế (~5,4%/năm), rút tức thì.', cost: 15_000_000, impactChips: ['Quỹ +15M'] },
        { id: 'bank_bond', label: 'Mua Chứng Chỉ Quỹ Trái Phiếu +15M (0,7%/th)', detail: 'Sinh lời ~8,4%/năm cho phần vốn nhàn rỗi trung hạn.', cost: 15_000_000, impactChips: ['CCQ +15M', '+0,7%/th'] },
        { id: 'bank_loan', label: 'Vay Vốn Lưu Động SME +20M (1%/th)', detail: 'Lãi suất thực tế 12%/năm (200k/tháng) để xoay vòng hàng.', gain: 20_000_000, impactChips: ['Nợ +20M', 'Lãi 1%/th'] },
      ]
      if (state.savings > 0) {
        rawBankChoices.push({
          id: 'bank_withdraw_savings',
          label: `Rút hết Tiết kiệm (+${shortM(state.savings)})`,
          detail: 'Chuyển toàn bộ tiền tiết kiệm về tiền mặt ngay lập tức.',
          gain: state.savings,
          impactChips: ['Rút tiết kiệm'],
        })
      }
      if (state.debt > 0) {
        const repayAmt = Math.min(state.debt, 15_000_000)
        rawBankChoices.push({
          id: 'bank_repay',
          label: `Trả bớt ${shortM(repayAmt)} nợ vay`,
          detail: 'Giảm gánh nặng lãi vay 1%/tháng.',
          cost: repayAmt,
          impactChips: [`Nợ −${shortM(repayAmt)}`],
        })
      }
      if (curObl > 0) {
        rawBankChoices.push({
          id: 'bank_clear_obl',
          label: `Tất toán sớm nghĩa vụ (${shortM(curObl)})`,
          detail: 'Xóa sạch khoản hoãn trả trước ô Xuất Phát.',
          cost: curObl,
          impactChips: ['Xóa nghĩa vụ'],
        })
      }
      rawBankChoices.push({ id: 'skip', label: 'Không giao dịch, đi tiếp', detail: 'Quay lại bàn cờ.', impactChips: ['Giữ nguyên'] })
      return {
        id,
        tileId,
        kind: tile.kind,
        title: 'Ngân Hàng & Kênh Dự Phòng SME',
        description: `Tiền mặt: ${vnd(state.cash)} · Tiết kiệm: ${vnd(state.savings)} · Chứng chỉ quỹ: ${vnd(state.bondFund)} · Nợ: ${vnd(state.debt)}.`,
        facts: buildCoffeeFacts(state, [
          { label: 'Tiết kiệm + CCQ', value: shortM(state.savings + state.bondFund), tone: 'positive' },
          { label: 'Dư nợ (1%/tháng)', value: shortM(state.debt), tone: state.debt > 0 ? 'negative' : 'neutral' },
        ]),
        choices: enrichChoices(state, rawBankChoices),
      }
    }

    case 'event':
    default: {
      if (rollRand < 0.17) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Kẹt Trục Máy Xay Giữa Ca Sáng',
          description: 'Máy xay hạt quá tải đúng giờ cao điểm văn phòng. Xử lý nhanh kẻo khách bỏ về!',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'fix_fast', label: 'Gọi thợ bảo trì thay bạc đạn ngay (−3.5M)', detail: 'Quán chạy lại ngay, giữ vững điểm ★.', cost: 3_500_000, impactChips: ['Giữ ★'] },
            { id: 'fix_rent', label: 'Mượn máy dự phòng (−1M + 3.2M cuối tháng)', detail: 'Giữ ca sáng, trả 3.2M tại Xuất Phát · −0,05★.', cost: 1_000_000, obligation: 3_200_000, impactChips: ['−0,05★'] },
            { id: 'delay_fix', label: 'Xay bằng cối phụ chậm (0đ)', detail: 'Khách đợi lâu: −0,25★ đánh giá.', impactChips: ['−0,25★'] },
          ]),
        }
      }
      if (rollRand < 0.34) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Khách Khen Ly Cà Phê & Matcha Rất Đậm Vị',
          description: 'Bài đánh giá 5 sao chia sẻ hình ảnh quán thu hút nhiều lượt xem khu vực.',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'thank_voucher', label: 'Tặng voucher giảm 15% kèm bánh nhỏ (−2M)', detail: '+0,3★ uy tín & +12% khách tháng này.', cost: 2_000_000, impactChips: ['+0,3★', '+12% khách'] },
            { id: 'thank_free', label: 'Phản hồi tri ân chân thành (0đ)', detail: '+0,15★ đánh giá quán.', impactChips: ['+0,15★'] },
          ]),
        }
      }
      if (rollRand < 0.51) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Chuỗi Mới Mở Giảm Giá Cách 150m',
          description: 'Đối thủ tung khuyến mãi mua 1 tặng 1 tuần khai trương kéo khách vãng lai.',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'defend_combo', label: 'Chạy thẻ thành viên giữ khách quen (−3M)', detail: 'Giữ nguyên lượng khách & +0,1★.', cost: 3_000_000, impactChips: ['+0,1★', 'Giữ khách'] },
            { id: 'defend_defer', label: 'Tích điểm đổi ly cuối tháng (0đ + 3.5M)', detail: 'Chi phí thưởng 3.5M tại Xuất Phát · +8% khách.', obligation: 3_500_000, impactChips: ['+8% khách'] },
            { id: 'hold_firm', label: 'Giữ giá, tập trung chất lượng pha (0đ)', detail: 'Mất nhẹ −8% khách vãng lai.', impactChips: ['−8% khách'] },
          ]),
        }
      }
      if (rollRand < 0.68) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Mất Điện Bảo Trì Tuyến Phố 5 Tiếng',
          description: 'Khu vực cắt điện buổi chiều: máy pha espresso tạm ngưng nhưng Phin truyền thống & Cold Brew vẫn bán tốt!',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'ev_generator', label: 'Thuê máy phát điện mini giữ máy pha (−3M)', detail: 'Phục vụ đủ mọi nhóm món & +0,1★.', cost: 3_000_000, impactChips: ['+0,1★', 'Giữ đủ món'] },
            { id: 'ev_coldbrew', label: 'Chuyển hướng bán Phin & Cold Brew ủ sẵn (0đ)', detail: 'Vẫn giữ 95% khách, chỉ giảm nhẹ −5% khách tháng.', impactChips: ['−5% khách'] },
            { id: 'ev_close_early', label: 'Đóng cửa nửa ngày (0đ)', detail: 'Khách quen hụt hẫng: −0,2★ & −12% khách.', impactChips: ['−0,2★', '−12% khách'] },
          ]),
        }
      }
      if (rollRand < 0.85) {
        return {
          id,
          tileId,
          kind: 'event',
          title: 'Giá Hạt Robusta & Arabica Tăng Vọt',
          description: 'Thị trường nông sản tăng 15%. Có thể gom sớm lô Bột Phin & Hạt Espresso trước kỳ tăng giá.',
          facts: buildCoffeeFacts(state),
          choices: enrichChoices(state, [
            { id: 'ev_lock_beans', label: 'Gom trước 10kg Phin + 5kg Espresso + 4 lốc ly (−4.2M)', detail: 'Chốt giá cũ cho lô nguyên liệu cà phê tháng tới.', cost: 4_200_000, impactChips: ['+10kg Phin', '+5kg Hạt', '+4 lốc ly'] },
            { id: 'ev_defer_beans', label: 'Ký nhận 8kg Phin + 4kg Hạt · Trả cuối tháng (0đ + 4.4M)', detail: 'Giữ tiền mặt ngay, thanh toán 4.4M tại Xuất Phát.', obligation: 4_400_000, impactChips: ['+8kg Phin', '+4kg Hạt'] },
            { id: 'ev_trim_menu', label: 'Không gom thêm, ưu tiên bán nhóm có sẵn (0đ)', detail: 'Bảo toàn vốn lưu động, khách giảm nhẹ −5%.', impactChips: ['−5% khách'] },
          ]),
        }
      }
      return {
        id,
        tileId,
        kind: 'event',
        title: 'Kiểm Tra An Toàn Vệ Sinh & Bảo Quản Sữa',
        description: 'Đoàn kiểm tra xem xét tủ mát bảo quản sữa tươi, tem nhãn nguyên liệu và vệ sinh quầy.',
        facts: buildCoffeeFacts(state),
        choices: enrichChoices(state, [
          { id: 'ev_audit_prep', label: 'Chuẩn hóa hồ sơ VSATTP & thay gioăng tủ (−2.8M)', detail: 'Đạt chuẩn xanh: +0,2★ đánh giá quán.', cost: 2_800_000, impactChips: ['+0,2★'] },
          { id: 'ev_audit_fine', label: 'Chấp nhận nhắc nhở & khắc phục cuối tháng (0đ + 3.4M)', detail: 'Trừ 3.4M tại Xuất Phát & −0,15★.', obligation: 3_400_000, impactChips: ['−0,15★'] },
        ]),
      }
    }
  }
}

function settleCompletedMonth(state: CoffeeRunState, nextPos: number, dice: number, nextRng: number): CoffeeRunState {
  const sim = simulateMonthOperations(state)
  const obligationsPaid = state.pendingObligations ?? 0
  const netProfit = sim.projectedProfit

  let nextCash = state.cash + sim.operatingCashDelta - obligationsPaid
  let nextSavings = state.savings
  let nextBondFund = state.bondFund
  let nextDebt = state.debt

  if (nextCash < 0 && nextSavings > 0) {
    const draw = Math.min(nextSavings, -nextCash)
    nextSavings -= draw
    nextCash += draw
  }
  if (nextCash < 0 && nextBondFund > 0) {
    const draw = Math.min(nextBondFund, -nextCash)
    nextBondFund -= draw
    nextCash += draw
  }
  if (nextCash < 0) {
    const shortfall = -nextCash
    nextCash = 0
    nextDebt += shortfall
  }

  const nextRating = clamp(
    sim.missedCups > 0 ? Number((state.rating - 0.25).toFixed(2)) : Number((state.rating + 0.05).toFixed(2)),
    1.0,
    5.0,
  )

  const preWorthState: CoffeeRunState = {
    ...state,
    rng: nextRng,
    position: nextPos,
    lastDice: dice,
    turnsInMonth: state.turnsInMonth + 1,
    cash: nextCash,
    savings: nextSavings,
    bondFund: nextBondFund,
    debt: nextDebt,
    pendingObligations: 0,
    rating: nextRating,
    inventory: sim.nextInventory,
    marketingBoostPct: 0,
    pendingEncounter: null,
  }
  // Bổ sung report trước khi tính khấu hao tháng vừa đóng
  const provisionalReport: MonthlyPnlReport = {
    month: state.month,
    seasonLabel: sim.seasonLabel,
    demandCups: sim.demandCups,
    cupsSold: sim.cupsSold,
    missedCups: sim.missedCups,
    drinkBreakdown: sim.drinkBreakdown,
    sideRevenue: sim.sideRevenue,
    sideCogs: sim.sideCogs,
    revenue: sim.revenue,
    fixedCost: sim.fixedCost,
    variableCost: sim.variableCost,
    appCommission: sim.appCommission,
    milkSpoiledLiters: sim.milkSpoiledLiters,
    milkSpoilageLoss: sim.milkSpoilageLoss,
    loanInterest: sim.loanInterest,
    savingsInterest: sim.savingsInterest,
    investmentIncome: sim.investmentIncome,
    obligationsPaid,
    netProfit,
    cashAfter: nextCash,
    netWorthAfter: 0,
    ratingAfter: nextRating,
    stockAfter: computeEstimatedCups(preWorthState),
    advisorNote: '',
  }

  const withReportState: CoffeeRunState = syncDerivedMetrics({
    ...preWorthState,
    reports: [...state.reports, provisionalReport],
  })
  const netWorthAfter = computeCoffeeNetWorth(withReportState)
  const isBankrupt = netWorthAfter < -30_000_000 || (nextDebt > 120_000_000 && nextCash === 0)

  const advisorNote = sim.missedCups > 0
    ? `Hụt ${sim.bottleneckIngredient ? INGREDIENT_CATALOG[sim.bottleneckIngredient].name : 'nguyên liệu'} làm lỡ ${sim.missedCups.toLocaleString('vi-VN')} ly (−0,25★). Nhớ bấm Nhập Đủ trước khi chốt tháng!`
    : sim.milkSpoiledLiters >= 6
      ? `Tháng ${state.month} thu lãi nhưng hao ${sim.milkSpoiledLiters.toFixed(1)}L sữa tươi dư cuối tháng (−${shortM(sim.milkSpoilageLoss)}). Hãy canh lượng nhập sữa tươi gọn hơn.`
      : netProfit >= 0
        ? `Vượt Điểm Hòa Vốn Tháng ${state.month}! Lãi ròng +${netProfit.toLocaleString('vi-VN')} VND · Tài sản ròng ${shortM(netWorthAfter)}.`
        : `Tháng ${state.month} tạm lỗ ${Math.abs(netProfit).toLocaleString('vi-VN')} VND. Cân đối lại định phí, giá bán hoặc đầu tư thêm kênh doanh thu.`

  const finalReport: MonthlyPnlReport = {
    ...provisionalReport,
    netWorthAfter,
    advisorNote,
  }

  const nextState: CoffeeRunState = {
    ...withReportState,
    lastMonthReport: finalReport,
    reports: [...state.reports, finalReport],
    phase: 'month_report',
    outcome: isBankrupt ? 'bankrupt' : state.outcome,
    feed: addFeed(
      state,
      `Qua Xuất Phát · Chốt T${state.month}: ${netProfit >= 0 ? 'Lãi' : 'Lỗ'} ${shortM(Math.abs(netProfit))} · TS Ròng ${shortM(netWorthAfter)}${obligationsPaid > 0 ? ` · Trả hoãn −${shortM(obligationsPaid)}` : ''}.`,
    ),
  }

  return appendLedger(state, nextState, {
    tileName: 'Xuất Phát',
    kind: 'month_close',
    title: `Chốt Sổ Tháng ${state.month}`,
    decision: `Bán ${sim.cupsSold}/${sim.demandCups} ly · Lãi ${netProfit >= 0 ? '+' : ''}${shortM(netProfit)}`,
    note: `Tồn ước tính ~${finalReport.stockAfter} ly · Sữa hỏng ${sim.milkSpoiledLiters.toFixed(1)}L · TS Ròng ${shortM(netWorthAfter)}.`,
  })
}

function applySmartRestockToState(state: CoffeeRunState): {
  nextState: CoffeeRunState
  totalUnits: number
  totalCost: number
  boughtLabels: string[]
} | null {
  const quote = computeSmartRestockQuote(state)
  if (quote.totalUnits <= 0 || quote.totalCost <= 0 || state.cash < quote.totalCost) return null

  const nextInv: CoffeeInventory = { ...state.inventory }
  const boughtLabels: string[] = []
  for (const key of INGREDIENT_KEYS) {
    const add = quote.needed[key]
    if (add > 0) {
      nextInv[key] = roundQty((nextInv[key] ?? 0) + add)
      boughtLabels.push(`+${add}${INGREDIENT_CATALOG[key].unit} ${INGREDIENT_CATALOG[key].name.split(' ').slice(-2).join(' ')}`)
    }
  }
  const nextState = syncDerivedMetrics({
    ...state,
    cash: state.cash - quote.totalCost,
    inventory: nextInv,
    feed: addFeed(state, `Nhập đủ nguyên liệu T${state.month} (−${vnd(quote.totalCost)}).`),
  })
  return { nextState, totalUnits: quote.totalUnits, totalCost: quote.totalCost, boughtLabels }
}

function applyCoffeeInvestmentPurchase(state: CoffeeRunState, invId: InvestmentId): {
  nextState: CoffeeRunState
  spec: CoffeeInvestmentSpec
  effectiveCost: number
} | null {
  const spec = COFFEE_INVESTMENTS.find(item => item.id === invId)
  if (!spec || state.investments[invId]) return null

  // Nâng cấp từ Espresso 1G lên 2G chỉ trả phần chênh 18M và giữ phần cố định tăng ròng
  const upgradeDiscount = invId === 'espresso2Group' && state.investments.espresso1Group ? 18_000_000 : 0
  const effectiveCost = spec.cost - upgradeDiscount
  if (state.cash < effectiveCost) return null

  const fixedDelta = invId === 'espresso2Group' && state.investments.espresso1Group
    ? (spec.monthlyFixedDelta ?? 0) - 1_000_000
    : (spec.monthlyFixedDelta ?? 0)
  const capDelta = invId === 'espresso2Group' && state.investments.espresso1Group
    ? (spec.capacityBoost ?? 0) - 400
    : (spec.capacityBoost ?? 0)

  const nextInvestments = { ...state.investments, [invId]: true }
  const nextEquipLedger = spec.depreciable
    ? [
        ...state.equipmentLedger,
        { id: invId, cost: effectiveCost, acquiredReportsCount: state.reports.length },
      ]
    : state.equipmentLedger

  const ratingBoost = invId === 'espresso2Group' ? 0.3 : invId === 'espresso1Group' || invId === 'proGrinder' ? 0.15 : invId === 'industrialFridge' ? 0.05 : 0
  const nextRating = clamp(Number((state.rating + ratingBoost).toFixed(2)), 1, 5)
  const nextDeliveryActive = invId === 'deliveryApp' ? true : state.deliveryAppActive

  const nextState = syncDerivedMetrics({
    ...state,
    cash: state.cash - effectiveCost,
    fixedCost: state.fixedCost + fixedDelta,
    maxCapacityCups: state.maxCapacityCups + capDelta,
    rating: nextRating,
    investments: nextInvestments,
    deliveryAppActive: nextDeliveryActive,
    equipmentLedger: nextEquipLedger,
    upgradeLevel: state.upgradeLevel + 1,
    feed: addFeed(state, `Đầu tư "${spec.name}" (−${vnd(effectiveCost)}).`),
  })
  return { nextState, spec, effectiveCost }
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

      const rawTier = action.priceTier
      const priceTier: PriceTier = rawTier === 'budget' || rawTier === 'premium' || rawTier === 'standard'
        ? rawTier
        : 'standard'
      const tierLabel = priceTier === 'budget' ? 'Rẻ' : priceTier === 'premium' ? 'Cao cấp' : 'Chuẩn'

      const rawNext: CoffeeRunState = {
        ...state,
        phase: 'rolling',
        cash: nextCash,
        debt: nextDebt,
        modelId: model.id,
        modelName: model.name,
        baseDemandCups: model.baseDemandCups,
        fixedCost: model.fixedCost,
        maxCapacityCups: model.maxCapacityCups,
        inventory: { ...model.startingInventory },
        menu: {
          ...state.menu,
          pricing: { phin: priceTier, espresso: priceTier, trend: priceTier },
        },
        feed: addFeed(state, `Khai trương "${model.name}" (${shortM(model.setupCost)} · giá khởi điểm ${tierLabel} · kèm nguyên liệu đầu kỳ).`),
      }
      const after = syncDerivedMetrics(rawNext)
      return appendLedger(state, after, {
        tileName: 'Khai Trương',
        kind: 'setup',
        title: `Mở ${model.name}`,
        decision: `Setup −${shortM(model.setupCost)} · Giá ${tierLabel}`,
        note: `Kho đầu ~${after.stockCups} ly (${model.startingInventory.phinPowderKg}kg Phin, ${model.startingInventory.cupsAndLidsPacks} lốc Ly) · Định phí ${shortM(model.fixedCost)}/th.`,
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
        feed: addFeed(state, `Tung ${dice} → Ghé ô "${tile.shortName}" (Tháng ${state.month}/${state.totalMonths}).`),
      }
    }

    case 'buy_ingredient': {
      const qty = Math.max(0, Math.round(action.quantity))
      if (state.phase !== 'rolling' || qty <= 0) return state
      const spec = INGREDIENT_CATALOG[action.key]
      if (!spec) return state
      const unitPrice = getIngredientUnitPrice(state, action.key)
      const cost = qty * unitPrice
      if (state.cash < cost) return state

      const nextInv: CoffeeInventory = {
        ...state.inventory,
        [action.key]: roundQty((state.inventory[action.key] ?? 0) + qty),
      }
      const after = syncDerivedMetrics({
        ...state,
        cash: state.cash - cost,
        inventory: nextInv,
        feed: addFeed(state, `Nhập +${qty} ${spec.unit} ${spec.name} (−${vnd(cost)}).`),
      })
      return appendLedger(state, after, {
        tileName: 'Kho Nguyên Liệu',
        kind: 'shop',
        title: `Nhập ${spec.name}`,
        decision: `+${qty} ${spec.unit}`,
        note: `Tồn hiện tại: ${after.inventory[action.key]} ${spec.unit} · Pha tối đa ~${after.stockCups} ly.`,
      })
    }

    case 'restock_smart': {
      if (state.phase !== 'rolling') return state
      const applied = applySmartRestockToState(state)
      if (!applied) return state
      const { nextState: after, totalUnits, boughtLabels } = applied
      return appendLedger(state, after, {
        tileName: 'Kho Nguyên Liệu',
        kind: 'shop',
        title: `Nhập Đủ Tháng ${state.month}`,
        decision: `${totalUnits} đơn vị bổ sung`,
        note: `${boughtLabels.slice(0, 4).join(', ')} · Pha tối đa ~${after.stockCups} ly.`,
      })
    }

    case 'set_price_tier': {
      if (state.phase !== 'rolling') return state
      if (action.group === 'espresso' && !hasEspressoMachine(state)) return state
      if (state.menu.pricing[action.group] === action.tier) return state

      const after = syncDerivedMetrics({
        ...state,
        menu: {
          ...state.menu,
          pricing: {
            ...state.menu.pricing,
            [action.group]: action.tier,
          },
        },
        feed: addFeed(
          state,
          `Đổi giá ${DRINK_GROUPS[action.group].name} → ${(DRINK_GROUPS[action.group].prices[action.tier] / 1000).toFixed(0)}k/ly.`,
        ),
      })
      return after
    }

    case 'toggle_trend_menu': {
      if (state.phase !== 'rolling') return state
      const nextEnabled = !state.menu.trendEnabled
      return syncDerivedMetrics({
        ...state,
        menu: { ...state.menu, trendEnabled: nextEnabled },
        feed: addFeed(state, nextEnabled ? 'Đã BẬT nhóm món Matcha & Trend.' : 'Đã TẠM TẮT nhóm món Matcha & Trend.'),
      })
    }

    case 'buy_investment': {
      if (state.phase !== 'rolling') return state
      const applied = applyCoffeeInvestmentPurchase(state, action.id)
      if (!applied) return state
      const { nextState: after, spec, effectiveCost } = applied

      return appendLedger(state, after, {
        tileName: 'Đầu Tư Quán',
        kind: 'investment',
        title: spec.name,
        decision: `Chi −${shortM(effectiveCost)}`,
        note: `${spec.summary} · TS Ròng ${shortM(computeCoffeeNetWorth(after))}.`,
      })
    }

    case 'toggle_delivery_app': {
      if (state.phase !== 'rolling' || !state.investments.deliveryApp) return state
      const nextActive = !state.deliveryAppActive
      return syncDerivedMetrics({
        ...state,
        deliveryAppActive: nextActive,
        feed: addFeed(state, nextActive ? 'Đã BẬT nhận đơn GrabFood/ShopeeFood (+24% đơn, phí 22%).' : 'Đã TẠM TẮT App giao đồ ăn.'),
      })
    }

    case 'deposit_bond_fund': {
      const amount = Math.min(state.cash, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amount <= 0) return state
      const after = {
        ...state,
        cash: state.cash - amount,
        bondFund: state.bondFund + amount,
        feed: addFeed(state, `Mua Chứng chỉ quỹ trái phiếu +${vnd(amount)} (0,7%/tháng).`),
      }
      return appendLedger(state, after, {
        tileName: 'Tài Chính Quán',
        kind: 'bank',
        title: 'Mua Chứng Chỉ Quỹ',
        decision: `+${shortM(amount)} (0,7%/th)`,
        note: `Số dư CCQ: ${vnd(after.bondFund)}.`,
      })
    }

    case 'withdraw_bond_fund': {
      const amount = Math.min(state.bondFund, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amount <= 0) return state
      const after = {
        ...state,
        bondFund: state.bondFund - amount,
        cash: state.cash + amount,
        feed: addFeed(state, `Bán Chứng chỉ quỹ +${vnd(amount)} về tiền mặt.`),
      }
      return appendLedger(state, after, {
        tileName: 'Tài Chính Quán',
        kind: 'bank',
        title: 'Rút Chứng Chỉ Quỹ',
        decision: `+${shortM(amount)} tiền mặt`,
        note: `Số dư CCQ còn lại: ${vnd(after.bondFund)}.`,
      })
    }

    case 'invest_roastery_equity': {
      const stake = COFFEE_RATES.roasteryEquityStake
      if (state.phase !== 'rolling' || state.roasteryEquity > 0 || state.cash < stake) return state
      const after = syncDerivedMetrics({
        ...state,
        cash: state.cash - stake,
        roasteryEquity: stake,
        feed: addFeed(state, `Góp vốn 20M vào Xưởng Rang Đối Tác (cổ tức 1,2–1,8%/th + giảm 5% giá hạt).`),
      })
      return appendLedger(state, after, {
        tileName: 'Tài Chính Quán',
        kind: 'investment',
        title: 'Góp Vốn Xưởng Rang',
        decision: `Góp ${shortM(stake)}`,
        note: 'Nhận cổ tức hàng tháng (240k–360k) + giảm thêm 5% giá Bột/Hạt.',
      })
    }

    case 'exit_roastery_equity': {
      if (state.phase !== 'rolling' || state.roasteryEquity <= 0) return state
      const back = state.roasteryEquity
      const after = syncDerivedMetrics({
        ...state,
        roasteryEquity: 0,
        cash: state.cash + back,
        feed: addFeed(state, `Thoái vốn Xưởng Rang nhận lại +${vnd(back)}.`),
      })
      return appendLedger(state, after, {
        tileName: 'Tài Chính Quán',
        kind: 'investment',
        title: 'Rút Vốn Xưởng Rang',
        decision: `Thu hồi +${shortM(back)}`,
        note: 'Đã nhận lại 20M tiền gốc góp vốn về tiền mặt.',
      })
    }

    case 'resolve_encounter': {
      if (state.phase !== 'encounter' || !state.pendingEncounter) return state
      const enc = state.pendingEncounter
      const choice = enc.choices.find(c => c.id === action.choiceId)
      if (!choice) return state

      const tileName = COFFEE_TILES[enc.tileId]?.shortName ?? 'Quán'
      const curObl = state.pendingObligations ?? 0
      const customAmt =
        typeof action.amountVnd === 'number' && Number.isFinite(action.amountVnd) && action.amountVnd > 0
          ? Math.round(action.amountVnd)
          : null
      let next: CoffeeRunState = {
        ...state,
        pendingObligations: curObl,
        ledger: state.ledger ?? [],
        inventory: { ...state.inventory },
        pendingEncounter: null,
        phase: 'rolling',
      }
      let decisionLabel = choice.label
      let note = choice.detail

      if (choice.id.startsWith('upgrade_invest_')) {
        const invId = choice.id.slice('upgrade_invest_'.length) as InvestmentId
        const applied = applyCoffeeInvestmentPurchase(next, invId)
        if (!applied) return state
        next = applied.nextState
        note = `${applied.spec.summary} · TS Ròng ${shortM(computeCoffeeNetWorth(next))}.`
      } else {
        switch (choice.id) {
          case 'supply_smart': {
            const applied = applySmartRestockToState(next)
            if (!applied) return state
            next = applied.nextState
            note = `Nhập vừa đủ bán Tháng ${next.month}: ${applied.boughtLabels.slice(0, 4).join(', ')} · Pha tối đa ~${next.stockCups} ly.`
            break
          }
          case 'sup_promo_bulk':
          case 'sup_promo_mid':
          case 'pack_bulk':
          case 'pack_small': {
            const cost = choice.cost ?? 2_800_000
            if (next.cash < cost) return state
            next.cash -= cost
            if (choice.id === 'sup_promo_bulk') {
              next.inventory.phinPowderKg = roundQty(next.inventory.phinPowderKg + 15)
              next.inventory.condensedMilkCans = roundQty(next.inventory.condensedMilkCans + 36)
              next.inventory.matchaSyrupPacks = roundQty(next.inventory.matchaSyrupPacks + 4)
              next.inventory.cupsAndLidsPacks = roundQty(next.inventory.cupsAndLidsPacks + 6)
              note = 'Nhập +15kg Bột Phin, +36 hộp Sữa đặc, +4 gói Matcha, +6 lốc Ly-Nắp.'
            } else if (choice.id === 'sup_promo_mid') {
              next.inventory.espressoBeansKg = roundQty(next.inventory.espressoBeansKg + 6)
              next.inventory.freshMilkLiters = roundQty(next.inventory.freshMilkLiters + 36)
              next.inventory.matchaSyrupPacks = roundQty(next.inventory.matchaSyrupPacks + 3)
              next.inventory.cupsAndLidsPacks = roundQty(next.inventory.cupsAndLidsPacks + 4)
              note = 'Nhập +6kg Hạt Espresso, +36L Sữa tươi, +3 gói Matcha, +4 lốc Ly.'
            } else if (choice.id === 'pack_bulk') {
              next.inventory.phinPowderKg = roundQty(next.inventory.phinPowderKg + 12)
              next.inventory.espressoBeansKg = roundQty(next.inventory.espressoBeansKg + 5)
              next.inventory.freshMilkLiters = roundQty(next.inventory.freshMilkLiters + 24)
              next.inventory.condensedMilkCans = roundQty(next.inventory.condensedMilkCans + 24)
              next.inventory.cupsAndLidsPacks = roundQty(next.inventory.cupsAndLidsPacks + 8)
              note = 'Nhập gói toàn quán: +12kg Phin, +5kg Hạt, +24L Sữa tươi, +24 hộp Sữa đặc, +8 lốc Ly.'
            } else {
              next.inventory.phinPowderKg = roundQty(next.inventory.phinPowderKg + 10)
              next.inventory.condensedMilkCans = roundQty(next.inventory.condensedMilkCans + 24)
              next.inventory.cupsAndLidsPacks = roundQty(next.inventory.cupsAndLidsPacks + 5)
              note = 'Nhập +10kg Phin, +24 hộp Sữa đặc, +5 lốc Ly-Nắp.'
            }
            next.feed = addFeed(next, `${choice.label}: ${note}`)
            break
          }
          case 'upgrade_pro':
          case 'upgrade_light':
          case 'upgrade_lease': {
            const isPro = choice.id === 'upgrade_pro'
            const isLease = choice.id === 'upgrade_lease'
            const cost = choice.cost ?? (isPro ? 9_000_000 : isLease ? 3_000_000 : 3_500_000)
            const obl = choice.obligation ?? 0
            if (next.cash < cost) return state
            next.cash -= cost
            next.pendingObligations += obl
            next.maxCapacityCups += isPro ? 280 : isLease ? 200 : 120
            next.rating = clamp(Number((next.rating + (isPro ? 0.2 : isLease ? 0.15 : 0.1)).toFixed(2)), 1, 5)
            if (!isLease) {
              next.equipmentLedger = [
                ...next.equipmentLedger,
                { id: 'proGrinder', cost, acquiredReportsCount: next.reports.length },
              ]
            }
            next.upgradeLevel += 1
            note = `Công suất ${next.maxCapacityCups} ly · ${next.rating.toFixed(1)}★.`
            next.feed = addFeed(next, `Nâng cấp quầy pha chế: công suất lên ${next.maxCapacityCups} ly, ${next.rating.toFixed(1)}★.`)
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
            next.feed = addFeed(next, `Marketing (−${vnd(cost)}): khách tháng này +${boost}%.`)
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
          case 'accept_group':
          case 'small_group': {
            const isBig = choice.id === 'accept_group'
            const reqPhin = isBig ? 3 : 1.25
            const reqCond = isBig ? 10 : 4
            const reqCups = isBig ? 1.2 : 0.5
            const gain = choice.gain ?? (isBig ? 4_200_000 : 1_800_000)
            if (
              next.inventory.phinPowderKg < reqPhin
              || next.inventory.condensedMilkCans < reqCond
              || next.inventory.cupsAndLidsPacks < reqCups
            ) {
              return state
            }
            next.inventory.phinPowderKg = roundQty(next.inventory.phinPowderKg - reqPhin)
            next.inventory.condensedMilkCans = roundQty(next.inventory.condensedMilkCans - reqCond)
            next.inventory.cupsAndLidsPacks = roundQty(next.inventory.cupsAndLidsPacks - reqCups)
            next.cash += gain
            if (isBig) next.rating = clamp(Number((next.rating + 0.1).toFixed(2)), 1, 5)
            note = `Pha đơn văn phòng (−${reqPhin}kg Phin, −${reqCond} hộp sữa, −${reqCups} lốc ly) → thu +${vnd(gain)}.`
            next.feed = addFeed(next, note)
            break
          }
          case 'trend_launch':
          case 'trend_trial':
          case 'trend_workshop':
          case 'trend_workshop_sponsor': {
            const cost = choice.cost ?? 0
            if (cost > 0 && next.cash < cost) return state
            next.cash -= cost
            if (choice.id === 'trend_launch') {
              next.menu = { ...next.menu, trendEnabled: true }
              next.inventory.matchaSyrupPacks = roundQty(next.inventory.matchaSyrupPacks + 5)
              next.inventory.freshMilkLiters = roundQty(next.inventory.freshMilkLiters + 20)
              next.marketingBoostPct += 16
            } else if (choice.id === 'trend_trial') {
              next.menu = { ...next.menu, trendEnabled: true }
              next.marketingBoostPct += 9
            } else if (choice.id === 'trend_workshop') {
              next.marketingBoostPct += 16
              next.rating = clamp(Number((next.rating + 0.25).toFixed(2)), 1, 5)
            } else {
              next.marketingBoostPct += 6
              next.rating = clamp(Number((next.rating + 0.1).toFixed(2)), 1, 5)
            }
            note = `Boost +${next.marketingBoostPct}% · ${next.rating.toFixed(1)}★.`
            next.feed = addFeed(next, `Cập nhật xu hướng: ${choice.label}.`)
            break
          }
          case 'pay_tax': {
            const cost = choice.cost ?? 3_200_000
            if (next.cash >= cost) {
              next.cash -= cost
              next.rating = clamp(Number((next.rating + 0.05).toFixed(2)), 1, 5)
            } else {
              const shortfall = cost - next.cash
              next.cash = 0
              next.debt += shortfall
            }
            note = 'Hoàn tất thuế đúng hạn.'
            next.feed = addFeed(next, `Đã hoàn tất thuế & phí kinh doanh (−${vnd(cost)}).`)
            break
          }
          case 'tax_split':
          case 'tax_defer': {
            const cost = choice.cost ?? 0
            const obl = choice.obligation ?? 3_800_000
            if (cost > 0 && next.cash < cost) return state
            next.cash -= cost
            next.pendingObligations += obl
            if (choice.id === 'tax_defer') next.rating = clamp(Number((next.rating - 0.05).toFixed(2)), 1, 5)
            note = `Nghĩa vụ hoãn trả tại Xuất Phát: ${vnd(next.pendingObligations)}.`
            next.feed = addFeed(next, `Hoãn ${shortM(obl)} thuế về ô Xuất Phát.`)
            break
          }
          case 'bank_save': {
            const amt = Math.min(next.cash, customAmt ?? (choice.cost ?? 15_000_000))
            if (amt <= 0) return state
            next.cash -= amt
            next.savings += amt
            if (customAmt !== null) decisionLabel = `Gửi Quỹ Tiết Kiệm +${shortM(amt)}`
            note = `Quỹ tiết kiệm đạt ${vnd(next.savings)}.`
            next.feed = addFeed(next, `Gửi ${vnd(amt)} vào Quỹ tiết kiệm (0,45%/th).`)
            break
          }
          case 'bank_withdraw_savings': {
            const amt = Math.min(next.savings, customAmt ?? next.savings)
            if (amt <= 0) return state
            next.savings -= amt
            next.cash += amt
            if (customAmt !== null) decisionLabel = `Rút Tiết Kiệm +${shortM(amt)}`
            note = `Rút ${vnd(amt)} từ Quỹ tiết kiệm về tiền mặt (còn ${vnd(next.savings)}).`
            next.feed = addFeed(next, note)
            break
          }
          case 'bank_bond': {
            const amt = Math.min(next.cash, customAmt ?? (choice.cost ?? 15_000_000))
            if (amt <= 0) return state
            next.cash -= amt
            next.bondFund += amt
            if (customAmt !== null) decisionLabel = `Mua Chứng Chỉ Quỹ +${shortM(amt)}`
            note = `Chứng chỉ quỹ đạt ${vnd(next.bondFund)}.`
            next.feed = addFeed(next, `Mua ${vnd(amt)} Chứng chỉ quỹ trái phiếu (0,7%/th).`)
            break
          }
          case 'bank_loan': {
            const headroom = Math.max(0, 120_000_000 - next.debt)
            const amt = Math.min(customAmt ?? (choice.gain ?? 20_000_000), headroom)
            if (amt <= 0 || next.debt + amt > 120_000_000) return state
            next.cash += amt
            next.debt += amt
            if (customAmt !== null) decisionLabel = `Vay Vốn SME +${shortM(amt)}`
            note = `Dư nợ mới: ${vnd(next.debt)} (1%/tháng).`
            next.feed = addFeed(next, `Vay vốn lưu động +${vnd(amt)} (1%/tháng).`)
            break
          }
          case 'bank_repay': {
            const amt = Math.min(next.cash, next.debt, customAmt ?? (choice.cost ?? 15_000_000))
            if (amt <= 0) return state
            next.cash -= amt
            next.debt -= amt
            if (customAmt !== null) decisionLabel = `Trả bớt ${shortM(amt)} nợ vay`
            note = `Dư nợ còn: ${vnd(next.debt)}.`
            next.feed = addFeed(next, `Trả bớt ${vnd(amt)} nợ vay.`)
            break
          }
          case 'bank_clear_obl': {
            const amt = Math.min(next.cash, next.pendingObligations)
            if (amt <= 0) return state
            next.cash -= amt
            next.pendingObligations -= amt
            note = `Nghĩa vụ còn lại: ${vnd(next.pendingObligations)}.`
            next.feed = addFeed(next, `Tất toán sớm ${vnd(amt)} nghĩa vụ cuối tháng.`)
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
            if (cost > 0 && next.cash < cost) return state
            next.cash -= cost
            next.pendingObligations += obl
            if (choice.id === 'ev_lock_beans') {
              next.inventory.phinPowderKg = roundQty(next.inventory.phinPowderKg + 10)
              next.inventory.espressoBeansKg = roundQty(next.inventory.espressoBeansKg + 5)
              next.inventory.cupsAndLidsPacks = roundQty(next.inventory.cupsAndLidsPacks + 4)
              note = 'Gom dự phòng +10kg Phin, +5kg Hạt Espresso, +4 lốc Ly.'
            } else {
              next.inventory.phinPowderKg = roundQty(next.inventory.phinPowderKg + 8)
              next.inventory.espressoBeansKg = roundQty(next.inventory.espressoBeansKg + 4)
              note = 'Ký nhận +8kg Phin, +4kg Hạt (trả 4.4M tại Xuất Phát).'
            }
            next.feed = addFeed(next, note)
            break
          }
          case 'ev_coldbrew':
            next.marketingBoostPct -= 5
            next.feed = addFeed(next, 'Bán Phin & Cold Brew qua buổi cắt điện (−5% khách).')
            break
          case 'ev_close_early':
            next.rating = clamp(Number((next.rating - 0.2).toFixed(2)), 1, 5)
            next.marketingBoostPct -= 12
            next.feed = addFeed(next, 'Đóng cửa nửa ngày vì mất điện: −0,2★ & −12% khách.')
            break
          case 'ev_trim_menu':
            next.marketingBoostPct -= 5
            next.feed = addFeed(next, 'Giữ vốn không gom hạt thêm (−5% khách).')
            break
          case 'delay_fix':
            next.rating = clamp(Number((next.rating - 0.25).toFixed(2)), 1, 5)
            next.feed = addFeed(next, 'Xay chậm giờ cao điểm: đánh giá giảm −0,25★.')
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
            next.feed = addFeed(next, 'Nhận phản hồi tích cực: +0,15★.')
            break
          case 'hold_firm':
            next.marketingBoostPct -= 8
            next.feed = addFeed(next, 'Đối thủ khuyến mãi mạnh: khách vãng lai giảm −8%.')
            break
          case 'skip':
          default:
            if (enc.kind === 'staff') {
              if (enc.title.includes('Nghỉ Đột Xuất')) {
                next.maxCapacityCups = Math.max(500, next.maxCapacityCups - 120)
                next.rating = clamp(Number((next.rating - 0.15).toFixed(2)), 1, 5)
                note = `Quá tải ca: công suất ${next.maxCapacityCups} ly · ${next.rating.toFixed(1)}★.`
                next.feed = addFeed(next, note)
                break
              }
              next.rating = clamp(Number((next.rating + 0.05).toFixed(2)), 1, 5)
            }
            next.feed = addFeed(next, `Tiếp tục hành trình tại "${tileName}".`)
            break
        }
      }

      const synced = syncDerivedMetrics(next)
      return appendLedger(state, synced, {
        tileName,
        kind: 'encounter',
        title: enc.title,
        decision: decisionLabel,
        note,
      })
    }

    case 'buy_supply_pack': {
      // Legacy compatibility action: quy đổi tỷ lệ theo định lượng vật lý thật
      if (state.phase !== 'rolling' || action.cups <= 0 || action.cost <= 0 || state.cash < action.cost) return state
      const scale = action.cups / 500
      const nextInv: CoffeeInventory = {
        ...state.inventory,
        phinPowderKg: roundQty(state.inventory.phinPowderKg + Math.round(10 * scale)),
        espressoBeansKg: roundQty(state.inventory.espressoBeansKg + (hasEspressoMachine(state) ? Math.round(4 * scale) : 0)),
        freshMilkLiters: roundQty(state.inventory.freshMilkLiters + Math.round(18 * scale)),
        condensedMilkCans: roundQty(state.inventory.condensedMilkCans + Math.round(24 * scale)),
        matchaSyrupPacks: roundQty(state.inventory.matchaSyrupPacks + Math.round(3 * scale)),
        cupsAndLidsPacks: roundQty(state.inventory.cupsAndLidsPacks + Math.max(1, Math.round(5 * scale))),
      }
      const after = syncDerivedMetrics({
        ...state,
        cash: state.cash - action.cost,
        inventory: nextInv,
        feed: addFeed(state, `Nhập nhanh lô nguyên liệu (~${action.cups} ly · −${vnd(action.cost)}).`),
      })
      return appendLedger(state, after, {
        tileName: 'Kho & Menu',
        kind: 'shop',
        title: 'Nhập Combo Nguyên Liệu',
        decision: `~${action.cups} ly quy đổi`,
        note: `Ước tính pha tối đa ~${after.stockCups.toLocaleString('vi-VN')} ly.`,
      })
    }

    case 'deposit_savings': {
      const amount = Math.min(state.cash, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amount <= 0) return state
      const after = {
        ...state,
        cash: state.cash - amount,
        savings: state.savings + amount,
        feed: addFeed(state, `Gửi ${vnd(amount)} vào Quỹ tiết kiệm (0,45%/tháng).`),
      }
      return appendLedger(state, after, {
        tileName: 'Tài Chính Quán',
        kind: 'bank',
        title: 'Gửi Quỹ Tiết Kiệm',
        decision: `+${shortM(amount)} vào quỹ`,
        note: `Quỹ tiết kiệm: ${vnd(after.savings)}.`,
      })
    }

    case 'withdraw_savings': {
      const amount = Math.min(state.savings, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amount <= 0) return state
      const after = {
        ...state,
        savings: state.savings - amount,
        cash: state.cash + amount,
        feed: addFeed(state, `Rút ${vnd(amount)} từ Quỹ tiết kiệm về tiền mặt.`),
      }
      return appendLedger(state, after, {
        tileName: 'Tài Chính Quán',
        kind: 'bank',
        title: 'Rút Quỹ Tiết Kiệm',
        decision: `Rút ${shortM(amount)}`,
        note: `Quỹ tiết kiệm còn ${vnd(after.savings)}.`,
      })
    }

    case 'take_loan': {
      const amount = Math.max(0, Math.round(action.amount))
      if (state.phase !== 'rolling' || amount <= 0 || state.debt + amount > 120_000_000) return state
      const after = {
        ...state,
        cash: state.cash + amount,
        debt: state.debt + amount,
        feed: addFeed(state, `Vay vốn lưu động SME +${vnd(amount)} (lãi 1%/tháng).`),
      }
      return appendLedger(state, after, {
        tileName: 'Tài Chính Quán',
        kind: 'bank',
        title: 'Vay Vốn Lưu Động',
        decision: `Vay +${shortM(amount)} (1%/th)`,
        note: `Tổng nợ: ${vnd(after.debt)}.`,
      })
    }

    case 'repay_loan': {
      const amount = Math.min(state.cash, state.debt, Math.max(0, Math.round(action.amount)))
      if (state.phase !== 'rolling' || amount <= 0) return state
      const after = {
        ...state,
        cash: state.cash - amount,
        debt: state.debt - amount,
        feed: addFeed(state, `Trả nợ vay ${vnd(amount)}.`),
      }
      return appendLedger(state, after, {
        tileName: 'Tài Chính Quán',
        kind: 'bank',
        title: 'Trả Nợ Ngân Hàng',
        decision: `Trả ${shortM(amount)}`,
        note: `Dư nợ còn lại: ${vnd(after.debt)}.`,
      })
    }

    case 'continue_month': {
      if (state.phase !== 'month_report') return state
      if (state.outcome === 'bankrupt' || state.month >= state.totalMonths) {
        const netWorth = computeCoffeeNetWorth(state)
        const liquid = state.cash + state.savings
        const month6Profit = state.lastMonthReport?.netProfit ?? 0
        const won =
          state.outcome !== 'bankrupt'
          && month6Profit > 0
          && netWorth >= COFFEE_WIN_GOALS.minNetWorth
          && liquid >= COFFEE_WIN_GOALS.minLiquidCash

        const stars: 0 | 1 | 2 | 3 = !won
          ? 0
          : state.rating >= 4.3 && state.debt === 0 && netWorth >= 145_000_000
            ? 3
            : state.rating >= 4.0 || netWorth >= 135_000_000
              ? 2
              : 1

        const rankTitle = state.outcome === 'bankrupt'
          ? 'Mất Thanh Khoản F&B'
          : !won
            ? 'Chưa Đạt Chuẩn Vốn & Thanh Khoản 120M'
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
  return candidate.schemaVersion === 2
    && candidate.chapterId === 'chapter-2'
    && typeof candidate.seed === 'string'
    && typeof candidate.modelId !== 'undefined'
    && typeof candidate.inventory === 'object'
    && candidate.inventory !== null
    && typeof candidate.menu === 'object'
    && candidate.menu !== null
    && typeof candidate.investments === 'object'
    && candidate.investments !== null
    && Number.isInteger(candidate.month)
    && candidate.month! >= 1
    && candidate.month! <= 6
    && Number.isInteger(candidate.position)
    && candidate.position! >= 0
    && candidate.position! < COFFEE_TILES.length
    && Number.isSafeInteger(candidate.cash)
}
