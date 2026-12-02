import test from 'node:test'
import assert from 'node:assert/strict'
import {
  COFFEE_MODELS,
  COFFEE_RATES,
  COFFEE_TILES,
  COFFEE_WIN_GOALS,
  computeCoffeeNetWorth,
  computeEquipmentBookValue,
  computeNetCash,
  computeProjectedMonthPnl,
  computeSmartRestockQuote,
  createCoffeeRun,
  getCoffeeCoachBrief,
  getIngredientUnitPrice,
  isCoffeeRunState,
  reduceCoffeeRun,
} from '../src/game/chapter2-coffee/index.ts'

test('createCoffeeRun generates unique internal seeds, uses schema v2, and preserves 100% Chapter 1 carryover', () => {
  assert.equal(COFFEE_TILES.length, 18)
  const r1 = createCoffeeRun()
  const r2 = createCoffeeRun()
  assert.ok(r1.seed.length >= 16)
  assert.notEqual(r1.seed, r2.seed)
  assert.equal(r1.schemaVersion, 2)
  assert.equal(isCoffeeRunState({ ...r1, schemaVersion: 1 }), false)

  const carry = createCoffeeRun('coffee-carry', { startingCash: 74_500_000, initialDebt: 6_000_000 })
  assert.equal(carry.startingCash, 74_500_000)
  assert.equal(carry.cash, 74_500_000)
  assert.equal(carry.debt, 6_000_000)
  assert.equal(computeNetCash(carry), 68_500_000)
  assert.equal(computeCoffeeNetWorth(carry), 68_500_000)
  assert.equal(carry.phase, 'setup')
})

test('same seed replays dice rolls deterministically across identical actions', () => {
  const playSample = (seed: string) => {
    let s = createCoffeeRun(seed, { startingCash: 90_000_000, initialDebt: 0 })
    s = reduceCoffeeRun(s, { type: 'select_model', modelId: 'alley' })
    s = reduceCoffeeRun(s, { type: 'roll_dice' })
    if (s.phase === 'encounter' && s.pendingEncounter) {
      s = reduceCoffeeRun(s, { type: 'resolve_encounter', choiceId: s.pendingEncounter.choices[0]!.id })
    }
    return s
  }
  assert.deepEqual(playSample('coffee-replay-2026'), playSample('coffee-replay-2026'))
})

test('1 Month equals 1 full lap around 18 tiles passing START (not 1 roll per month)', () => {
  let state = createCoffeeRun('lap-rule-2026', { startingCash: 90_000_000, initialDebt: 0 })
  state = reduceCoffeeRun(state, { type: 'select_model', modelId: 'cart' })
  assert.equal(state.month, 1)

  let rollsInMonth1 = 0
  while (state.phase !== 'month_report' && rollsInMonth1 < 20) {
    assert.equal(state.month, 1)
    state = reduceCoffeeRun(state, { type: 'roll_dice' })
    rollsInMonth1 += 1
    assert.ok(state.lastDice !== null && state.lastDice >= 1 && state.lastDice <= 6)
    if (state.phase === 'encounter' && state.pendingEncounter) {
      state = reduceCoffeeRun(state, { type: 'resolve_encounter', choiceId: 'skip' })
    }
  }
  assert.ok(rollsInMonth1 >= 3, `Expected at least 3 rolls (18 tiles / max 6), got ${rollsInMonth1}`)
  assert.equal(state.phase, 'month_report')
  assert.equal(state.reports.length, 1)

  state = reduceCoffeeRun(state, { type: 'continue_month' })
  assert.equal(state.month, 2)
  assert.equal(state.phase, 'rolling')
})

test('physical BOM brewing: fresh milk stockout only stops milk drinks while Phin keeps selling, and Pro Coach never leaks seed', () => {
  let state = createCoffeeRun('secret-coffee-seed-999', { startingCash: 90_000_000, initialDebt: 0 })
  state = reduceCoffeeRun(state, { type: 'select_model', modelId: 'alley' })
  // Hết sạch Sữa tươi và chỉ còn 3 lốc ly (300 bộ) ở cuối vòng
  state = {
    ...state,
    position: 17,
    inventory: {
      ...state.inventory,
      freshMilkLiters: 0,
      cupsAndLidsPacks: 3,
      phinPowderKg: 20,
      condensedMilkCans: 60,
    },
    stockCups: 300,
  }
  const projected = computeProjectedMonthPnl(state)
  assert.ok(projected.missedCups > 0)
  assert.equal(projected.drinkBreakdown.trend.sold, 0)
  assert.ok(projected.drinkBreakdown.phin.sold > 0, 'Phin (sữa đặc) vẫn phải bán được khi hết sữa tươi')

  const brief = getCoffeeCoachBrief(state)
  assert.ok(!JSON.stringify(brief).includes('secret-coffee-seed-999'))
  assert.ok(brief.bullets.some(b => b.includes('hụt') || b.includes('Nhập đủ')))

  const ratingBefore = state.rating
  state = reduceCoffeeRun(state, { type: 'roll_dice' }) // from pos 17 + 1..6 -> guaranteed >= 18 (passes START)
  assert.equal(state.phase, 'month_report')
  assert.equal(state.lastMonthReport?.drinkBreakdown.trend.sold, 0)
  assert.ok((state.lastMonthReport?.cupsSold ?? 0) <= 300)
  assert.equal(state.rating, Number((ratingBefore - 0.25).toFixed(2)))
})

test('fresh milk spoilage drops from 35% to 12% with industrialFridge, and roasteryContract cuts bean cost by 18%', () => {
  const base = reduceCoffeeRun(
    createCoffeeRun('spoil-test', { startingCash: 120_000_000 }),
    { type: 'select_model', modelId: 'cart' },
  )

  // Tắt Trend & chỉ để tồn 100L sữa tươi để kiểm chứng đúng tỷ lệ hao hụt cuối tháng
  const noFridge = reduceCoffeeRun(
    {
      ...base,
      position: 17,
      menu: { ...base.menu, trendEnabled: false },
      inventory: { ...base.inventory, freshMilkLiters: 100 },
    },
    { type: 'roll_dice' },
  )
  assert.equal(noFridge.phase, 'month_report')
  assert.equal(noFridge.lastMonthReport?.milkSpoiledLiters, 35)
  assert.equal(noFridge.inventory.freshMilkLiters, 65)

  const withFridgeSetup = reduceCoffeeRun(
    { ...base, position: 17, menu: { ...base.menu, trendEnabled: false } },
    { type: 'buy_investment', id: 'industrialFridge' },
  )
  const withFridgeSettled = reduceCoffeeRun(
    { ...withFridgeSetup, inventory: { ...withFridgeSetup.inventory, freshMilkLiters: 100 } },
    { type: 'roll_dice' },
  )
  assert.equal(withFridgeSettled.phase, 'month_report')
  assert.equal(withFridgeSettled.lastMonthReport?.milkSpoiledLiters, 12)
  assert.equal(withFridgeSettled.inventory.freshMilkLiters, 88)

  // Roastery Contract -18% và Roastery Equity -5% cộng dồn
  assert.equal(getIngredientUnitPrice(base, 'phinPowderKg'), 200_000)
  const afterContract = reduceCoffeeRun(base, { type: 'buy_investment', id: 'roasteryContract' })
  assert.equal(getIngredientUnitPrice(afterContract, 'phinPowderKg'), 164_000)
  assert.equal(getIngredientUnitPrice(afterContract, 'espressoBeansKg'), 262_400)
  const afterEquity = reduceCoffeeRun(afterContract, { type: 'invest_roastery_equity' })
  assert.equal(getIngredientUnitPrice(afterEquity, 'phinPowderKg'), 154_000)
  assert.equal(computeCoffeeNetWorth(afterEquity), computeCoffeeNetWorth(base))
})

test('Espresso unlock, 3-tier pricing elasticity, delivery app 22% commission, equipment 10%/mo depreciation & smart restock', () => {
  let s = reduceCoffeeRun(
    createCoffeeRun('equip-test', { startingCash: 120_000_000 }),
    { type: 'select_model', modelId: 'alley' },
  )
  // Chưa có máy pha thì đổi giá Espresso bị chặn
  const blockedTier = reduceCoffeeRun(s, { type: 'set_price_tier', group: 'espresso', tier: 'premium' })
  assert.equal(blockedTier, s)

  const worthBeforeBuy = computeCoffeeNetWorth(s)
  s = reduceCoffeeRun(s, { type: 'buy_investment', id: 'espresso1Group' })
  assert.equal(computeEquipmentBookValue(s), 22_000_000)
  assert.equal(computeCoffeeNetWorth(s), worthBeforeBuy, 'Mua thiết bị không làm hụt Tài sản ròng ngay lập tức')

  const expStandard = computeProjectedMonthPnl(s)
  assert.ok(expStandard.drinkBreakdown.espresso.demand > 0)

  const expBudgetPhin = computeProjectedMonthPnl(reduceCoffeeRun(s, { type: 'set_price_tier', group: 'phin', tier: 'budget' }))
  const expPremPhin = computeProjectedMonthPnl(reduceCoffeeRun(s, { type: 'set_price_tier', group: 'phin', tier: 'premium' }))
  assert.ok(expBudgetPhin.drinkBreakdown.phin.demand > expStandard.drinkBreakdown.phin.demand)
  assert.ok(expPremPhin.drinkBreakdown.phin.demand < expStandard.drinkBreakdown.phin.demand)

  // Smart Restock đáp ứng trọn nhu cầu tháng
  const quote = computeSmartRestockQuote(s)
  assert.ok(quote.totalCost > 0)
  s = reduceCoffeeRun(s, { type: 'restock_smart' })
  assert.equal(computeProjectedMonthPnl(s).missedCups, 0)

  // Delivery App 22% commission + Toggle ON/OFF
  s = reduceCoffeeRun(s, { type: 'buy_investment', id: 'deliveryApp' })
  assert.equal(s.deliveryAppActive, true)
  const withApp = computeProjectedMonthPnl(s)
  assert.ok(withApp.appCommission > 0)
  s = reduceCoffeeRun(s, { type: 'toggle_delivery_app' })
  assert.equal(s.deliveryAppActive, false)
  assert.equal(computeProjectedMonthPnl(s).appCommission, 0)

  // Chứng chỉ quỹ 0.7% + Góp vốn xưởng rang + Khấu hao 10% sau 1 tháng
  s = reduceCoffeeRun(s, { type: 'deposit_bond_fund', amount: 15_000_000 })
  s = reduceCoffeeRun(s, { type: 'invest_roastery_equity' })
  const pnlWithFinance = computeProjectedMonthPnl(s)
  assert.equal(Math.round(15_000_000 * COFFEE_RATES.bondFundMonthly), 105_000)
  assert.ok(pnlWithFinance.investmentIncome > 300_000)

  const settled = reduceCoffeeRun({ ...s, position: 17 }, { type: 'roll_dice' })
  assert.equal(settled.phase, 'month_report')
  assert.equal(computeEquipmentBookValue(settled), 19_800_000, 'Khấu hao 10% sau tháng đầu: 22M -> 19.8M')
})

test('100-seed 6-month Coffee Shop simulation rewards active ingredient/investment play vs passive neglect', () => {
  const simulate = (seed: string, modelId: 'cart' | 'alley' | 'street', active: boolean) => {
    let s = createCoffeeRun(seed, { startingCash: 90_000_000, initialDebt: 0 })
    s = reduceCoffeeRun(s, { type: 'select_model', modelId })

    while (s.phase !== 'finished') {
      if (s.phase === 'rolling') {
        if (active) {
          // Ưu tiên hàng đầu: đảm bảo đủ nguyên liệu pha phục vụ khách (vay vốn lưu động nếu thiếu tiền nhập hàng)
          const quote = computeSmartRestockQuote(s)
          if (quote.totalUnits > 0) {
            if (s.cash < quote.totalCost + 4_000_000 && s.debt + 20_000_000 <= 120_000_000) {
              s = reduceCoffeeRun(s, { type: 'take_loan', amount: 20_000_000 })
            }
            if (s.cash >= quote.totalCost) {
              s = reduceCoffeeRun(s, { type: 'restock_smart' })
            } else if (s.cash >= 3_500_000) {
              s = reduceCoffeeRun(s, { type: 'buy_supply_pack', cups: 500, cost: 3_500_000 })
            }
          }
          // Sau khi đã đủ nguyên liệu mới đầu tư thiết bị/chuỗi cung ứng khi còn đệm tiền mặt an toàn
          if (!s.investments.roasteryContract && s.month <= 3 && s.cash >= 30_000_000) {
            s = reduceCoffeeRun(s, { type: 'buy_investment', id: 'roasteryContract' })
          }
          if (!s.investments.espresso1Group && s.month <= 3 && s.cash >= 36_000_000) {
            s = reduceCoffeeRun(s, { type: 'buy_investment', id: 'espresso1Group' })
          }
          if (!s.investments.pastryDisplay && s.month <= 4 && s.cash >= 28_000_000) {
            s = reduceCoffeeRun(s, { type: 'buy_investment', id: 'pastryDisplay' })
          }
          if (s.month >= 5 && s.debt > 0 && s.cash >= Math.min(s.debt, 15_000_000) + 16_000_000) {
            s = reduceCoffeeRun(s, { type: 'repay_loan', amount: Math.min(s.debt, 15_000_000) })
          }
        }
        s = reduceCoffeeRun(s, { type: 'roll_dice' })
      } else if (s.phase === 'encounter' && s.pendingEncounter) {
        const enc = s.pendingEncounter
        let chosen = enc.choices.at(-1)!.id
        if (active) {
          const canGroupBig =
            s.inventory.phinPowderKg >= 3
            && s.inventory.condensedMilkCans >= 10
            && s.inventory.cupsAndLidsPacks >= 1.2
          const canGroupSmall =
            s.inventory.phinPowderKg >= 1.25
            && s.inventory.condensedMilkCans >= 4
            && s.inventory.cupsAndLidsPacks >= 0.5
          const cashReserve = 12_000_000
          const affordable = enc.choices.find(c => {
            if (c.id === 'skip' || c.id === 'bank_loan') return false
            if (c.id === 'accept_group' && !canGroupBig) return false
            if (c.id === 'small_group' && !canGroupSmall) return false
            if ((c.id === 'bank_save' || c.id === 'bank_bond') && s.cash < 30_000_000) return false
            if (c.id === 'pay_tax') return s.cash >= (c.cost ?? 0)
            return (c.cost ?? 0) === 0 || s.cash >= (c.cost ?? 0) + cashReserve
          })
          if (affordable) chosen = affordable.id
        } else {
          const mandatory = enc.choices.find(c => c.id === 'pay_tax')
          chosen = mandatory ? mandatory.id : enc.choices.at(-1)!.id
        }
        s = reduceCoffeeRun(s, { type: 'resolve_encounter', choiceId: chosen })
      } else if (s.phase === 'month_report') {
        s = reduceCoffeeRun(s, { type: 'continue_month' })
      }
    }
    return s
  }

  let activeWins = 0
  let passiveWins = 0
  for (let i = 0; i < 100; i++) {
    const model = COFFEE_MODELS[i % COFFEE_MODELS.length]!.id
    const activeRun = simulate(`cf-act-${i}`, model, true)
    assert.ok(isCoffeeRunState(activeRun))
    assert.equal(activeRun.reports.length, 6)
    assert.ok(Number.isSafeInteger(activeRun.cash) && activeRun.cash >= 0)
    if (activeRun.outcome === 'won') activeWins += 1

    const passiveRun = simulate(`cf-pas-${i}`, model, false)
    if (passiveRun.outcome === 'won') passiveWins += 1
  }

  assert.equal(COFFEE_WIN_GOALS.minNetWorth, 120_000_000)
  assert.ok(activeWins >= 50, `Expected active play to win >= 50/100 seeds, got ${activeWins}/100`)
  assert.ok(activeWins > passiveWins, `Expected active play (${activeWins}) to outperform passive neglect (${passiveWins})`)
})

test('all Chapter 2 encounter kinds provide pre-decision facts, >=2 choices with impactChips, and balanced ledger', () => {
  const seenKinds = new Set<string>()
  const pickZeroOblChoice = (s: ReturnType<typeof createCoffeeRun>) => {
    const enc = s.pendingEncounter!
    const safe = enc.choices.find(c => !c.obligation && (c.cost ?? 0) <= s.cash && c.id !== 'accept_group' && c.id !== 'small_group')
    return safe?.id ?? enc.choices[enc.choices.length - 1]!.id
  }

  for (let i = 0; i < 24; i++) {
    let s = reduceCoffeeRun(createCoffeeRun(`ch2-cov-${i}`, { startingCash: 90_000_000 }), {
      type: 'select_model',
      modelId: COFFEE_MODELS[i % COFFEE_MODELS.length]!.id,
    })
    let guard = 0
    while (s.phase !== 'month_report' && s.phase !== 'finished' && guard < 40) {
      guard += 1
      if (s.phase === 'rolling') {
        s = reduceCoffeeRun(s, { type: 'roll_dice' })
      } else if (s.phase === 'encounter' && s.pendingEncounter) {
        const enc = s.pendingEncounter
        seenKinds.add(enc.kind)
        assert.ok((enc.facts?.length ?? 0) >= 2, `Missing facts on Ch2 encounter ${enc.kind}: ${enc.title}`)
        assert.ok(enc.choices.length >= 2, `Expected >=2 choices on Ch2 encounter ${enc.kind}: ${enc.title}`)
        for (const ch of enc.choices) {
          assert.ok((ch.impactChips?.length ?? 0) >= 1, `Missing impactChips on choice ${ch.id} in ${enc.title}`)
        }
        s = reduceCoffeeRun(s, { type: 'resolve_encounter', choiceId: pickZeroOblChoice(s) })
      } else {
        break
      }
    }

    assert.ok(s.ledger.length >= 3, 'Expected ledger entries to accumulate across a lap')
    for (let idx = 0; idx < s.ledger.length; idx++) {
      const entry = s.ledger[idx]!
      assert.equal(entry.seq, s.ledger.length - idx, 'Ledger seq should decrement monotonically from newest')
      assert.equal(entry.cashBefore + entry.cashDelta, entry.cashAfter, `Cash invariant mismatch at seq #${entry.seq}`)
    }
  }

  for (const requiredKind of ['supply', 'upgrade', 'marketing', 'staff', 'bank', 'trend', 'tax', 'event']) {
    assert.ok(seenKinds.has(requiredKind), `Expected coverage of Ch2 tile kind '${requiredKind}', saw: ${[...seenKinds].join(', ')}`)
  }
})

test('Ch2 deferred START obligations accumulate, deduct on month_report, reset to 0, and log ledger', () => {
  let targetState: ReturnType<typeof createCoffeeRun> | null = null
  for (let i = 0; i < 60 && !targetState; i++) {
    let s = reduceCoffeeRun(createCoffeeRun(`ch2-obl-${i}`, { startingCash: 80_000_000 }), {
      type: 'select_model',
      modelId: 'alley',
    })
    let guard = 0
    while (s.phase !== 'month_report' && s.phase !== 'finished' && guard < 30) {
      guard += 1
      if (s.phase === 'rolling') {
        s = reduceCoffeeRun(s, { type: 'roll_dice' })
      } else if (s.phase === 'encounter' && s.pendingEncounter) {
        if (s.pendingEncounter.choices.some(c => c.id === 'tax_split')) {
          targetState = s
          break
        }
        const safe = s.pendingEncounter.choices.find(c => !c.obligation && (c.cost ?? 0) <= s.cash && c.id !== 'accept_group' && c.id !== 'small_group')
          ?? s.pendingEncounter.choices[s.pendingEncounter.choices.length - 1]!
        s = reduceCoffeeRun(s, { type: 'resolve_encounter', choiceId: safe.id })
      } else {
        break
      }
    }
  }

  assert.ok(targetState, 'Expected a deterministic seed to land on tax_split tile')
  const cashBeforeSplit = targetState.cash
  let s = reduceCoffeeRun(targetState, { type: 'resolve_encounter', choiceId: 'tax_split' })
  assert.equal(s.cash, cashBeforeSplit - 1_400_000)
  assert.equal(s.pendingObligations, 2_200_000)
  assert.equal(s.ledger[0]?.obligationAfter, 2_200_000)

  let guard = 0
  while (s.phase !== 'month_report' && s.phase !== 'finished' && guard < 40) {
    guard += 1
    if (s.phase === 'rolling') {
      s = reduceCoffeeRun(s, { type: 'roll_dice' })
    } else if (s.phase === 'encounter' && s.pendingEncounter) {
      const safe = s.pendingEncounter.choices.find(c => !c.obligation && (c.cost ?? 0) <= s.cash && c.id !== 'accept_group' && c.id !== 'small_group')
        ?? s.pendingEncounter.choices[s.pendingEncounter.choices.length - 1]!
      s = reduceCoffeeRun(s, { type: 'resolve_encounter', choiceId: safe.id })
    } else {
      break
    }
  }

  assert.equal(s.phase, 'month_report')
  assert.equal(s.pendingObligations, 0)
  assert.equal(s.lastMonthReport?.obligationsPaid, 2_200_000)
  assert.equal(s.ledger[0]?.kind, 'month_close')
  assert.equal(s.ledger[0]?.obligationAfter, 0)
  for (let idx = 0; idx < s.ledger.length; idx++) {
    const entry = s.ledger[idx]!
    assert.equal(entry.seq, s.ledger.length - idx)
    assert.equal(entry.cashBefore + entry.cashDelta, entry.cashAfter)
  }
})

test('Ch2 Board-First: setup priceTier, smart restock on supply tile, strategic upgrade on upgrade tile, and savings withdraw on bank tile', () => {
  // 1. Setup priceTier
  const budgetRun = reduceCoffeeRun(createCoffeeRun('tier-budget', { startingCash: 90_000_000 }), {
    type: 'select_model',
    modelId: 'alley',
    priceTier: 'budget',
  })
  assert.deepEqual(budgetRun.menu.pricing, { phin: 'budget', espresso: 'budget', trend: 'budget' })

  const defaultRun = reduceCoffeeRun(createCoffeeRun('tier-def', { startingCash: 90_000_000 }), {
    type: 'select_model',
    modelId: 'alley',
  })
  assert.deepEqual(defaultRun.menu.pricing, { phin: 'standard', espresso: 'standard', trend: 'standard' })

  // 2. Helper to deterministically find a tile encounter kind
  const findEncounterKind = (
    kind: 'supply' | 'upgrade' | 'bank',
    seedPrefix: string,
    mutateBeforeRoll?: (s: ReturnType<typeof createCoffeeRun>) => ReturnType<typeof createCoffeeRun>,
  ) => {
    for (let i = 0; i < 60; i++) {
      let s = reduceCoffeeRun(createCoffeeRun(`${seedPrefix}-${i}`, { startingCash: 100_000_000 }), {
        type: 'select_model',
        modelId: 'alley',
        priceTier: 'standard',
      })
      if (mutateBeforeRoll) s = mutateBeforeRoll(s)
      for (let step = 0; step < 10 && s.phase !== 'month_report'; step++) {
        if (s.phase === 'rolling') {
          s = reduceCoffeeRun(s, { type: 'roll_dice' })
        } else if (s.phase === 'encounter' && s.pendingEncounter) {
          if (s.pendingEncounter.kind === kind) return s
          s = reduceCoffeeRun(s, { type: 'resolve_encounter', choiceId: 'skip' })
        }
      }
    }
    return null
  }

  // Supply tile: offers supply_smart & resolves missing inventory accurately
  const supplyState = findEncounterKind('supply', 'ch2-bf-sup')
  assert.ok(supplyState && supplyState.pendingEncounter)
  const quote = computeSmartRestockQuote(supplyState)
  assert.ok(quote.totalUnits > 0)
  assert.equal(supplyState.pendingEncounter.choices[0]?.id, 'supply_smart')
  const afterSupply = reduceCoffeeRun(supplyState, { type: 'resolve_encounter', choiceId: 'supply_smart' })
  assert.equal(afterSupply.cash, supplyState.cash - quote.totalCost)
  assert.equal(computeProjectedMonthPnl(afterSupply).missedCups, 0)

  // Upgrade tile: offers upgrade_invest_espresso1Group first, then industrialFridge on next upgrade
  const upgState = findEncounterKind('upgrade', 'ch2-bf-upg')
  assert.ok(upgState && upgState.pendingEncounter)
  assert.equal(upgState.pendingEncounter.choices[0]?.id, 'upgrade_invest_espresso1Group')
  const afterUpg = reduceCoffeeRun(upgState, { type: 'resolve_encounter', choiceId: 'upgrade_invest_espresso1Group' })
  assert.equal(afterUpg.investments.espresso1Group, true)
  assert.equal(afterUpg.cash, upgState.cash - 22_000_000)

  const upg2State = findEncounterKind('upgrade', 'ch2-bf-upg2', s => reduceCoffeeRun(s, { type: 'buy_investment', id: 'espresso1Group' }))
  assert.ok(upg2State && upg2State.pendingEncounter)
  assert.equal(upg2State.pendingEncounter.choices[0]?.id, 'upgrade_invest_industrialFridge')

  // Bank tile: when savings > 0, offers bank_withdraw_savings and moves all savings to cash
  const bankState = findEncounterKind('bank', 'ch2-bf-bank', s => reduceCoffeeRun(s, { type: 'deposit_savings', amount: 15_000_000 }))
  assert.ok(bankState && bankState.pendingEncounter)
  assert.ok(bankState.pendingEncounter.choices.some(c => c.id === 'bank_withdraw_savings'))
  const afterWithdraw = reduceCoffeeRun(bankState, { type: 'resolve_encounter', choiceId: 'bank_withdraw_savings' })
  assert.equal(afterWithdraw.savings, 0)
  assert.equal(afterWithdraw.cash, bankState.cash + bankState.savings)
})

test('Chapter 2 bank encounter supports custom amountVnd across save, withdraw, bond, loan cap, and repay', () => {
  type State = ReturnType<typeof createCoffeeRun>

  const findBank = (
    prefix: string,
    opts?: { initialDebt?: number; before?: (s: State) => State },
  ): State => {
    for (let i = 0; i < 80; i += 1) {
      let s = createCoffeeRun(`${prefix}-${i}`, { startingCash: 90_000_000, initialDebt: opts?.initialDebt ?? 0 })
      s = reduceCoffeeRun(s, { type: 'select_model', modelId: 'alley' })
      if (opts?.before) s = opts.before(s)
      for (let step = 0; step < 28; step += 1) {
        if (s.phase === 'rolling') {
          s = reduceCoffeeRun(s, { type: 'roll_dice' })
        } else if (s.phase === 'encounter' && s.pendingEncounter) {
          if (s.pendingEncounter.kind === 'bank') return s
          const safe = s.pendingEncounter.choices.find(c => c.id === 'skip')?.id
            ?? s.pendingEncounter.choices[s.pendingEncounter.choices.length - 1]!.id
          s = reduceCoffeeRun(s, { type: 'resolve_encounter', choiceId: safe })
        } else if (s.phase === 'month_report') {
          s = reduceCoffeeRun(s, { type: 'continue_month' })
        } else {
          break
        }
      }
    }
    throw new Error(`Could not find bank encounter for ${prefix}`)
  }

  // 1. Custom bank_save (12.5M)
  const sSave = findBank('ch2-cust-save')
  const afterSave = reduceCoffeeRun(sSave, { type: 'resolve_encounter', choiceId: 'bank_save', amountVnd: 12_500_000 })
  assert.equal(afterSave.cash, sSave.cash - 12_500_000)
  assert.equal(afterSave.savings, sSave.savings + 12_500_000)
  assert.equal(afterSave.ledger.length, sSave.ledger.length + 1)
  assert.ok(afterSave.ledger[0]?.decision.includes('Tiết Kiệm'))

  // 2. Partial bank_withdraw_savings (5M out of 15M+)
  const sWd = findBank('ch2-cust-wd', { before: s => reduceCoffeeRun(s, { type: 'deposit_savings', amount: 15_000_000 }) })
  const afterWd = reduceCoffeeRun(sWd, { type: 'resolve_encounter', choiceId: 'bank_withdraw_savings', amountVnd: 5_000_000 })
  assert.equal(afterWd.savings, sWd.savings - 5_000_000)
  assert.equal(afterWd.cash, sWd.cash + 5_000_000)
  assert.equal(afterWd.ledger.length, sWd.ledger.length + 1)
  assert.ok(afterWd.ledger[0]?.decision.includes('Rút Tiết Kiệm'))

  // 3. Custom bank_bond (7M)
  const sBond = findBank('ch2-cust-bond')
  const afterBond = reduceCoffeeRun(sBond, { type: 'resolve_encounter', choiceId: 'bank_bond', amountVnd: 7_000_000 })
  assert.equal(afterBond.bondFund, sBond.bondFund + 7_000_000)
  assert.equal(afterBond.cash, sBond.cash - 7_000_000)
  assert.equal(afterBond.ledger.length, sBond.ledger.length + 1)
  assert.ok(afterBond.ledger[0]?.decision.includes('Chứng Chỉ Quỹ'))

  // 4. Custom bank_loan clamped to 120M SME debt cap (initialDebt 80M + request 90M => grants 40M)
  const sLoan = findBank('ch2-cust-loan', { initialDebt: 80_000_000 })
  const afterLoan = reduceCoffeeRun(sLoan, { type: 'resolve_encounter', choiceId: 'bank_loan', amountVnd: 90_000_000 })
  assert.equal(afterLoan.debt, 120_000_000)
  assert.equal(afterLoan.cash, sLoan.cash + (120_000_000 - sLoan.debt))
  assert.equal(afterLoan.ledger.length, sLoan.ledger.length + 1)
  assert.ok(afterLoan.ledger[0]?.decision.includes('Vay Vốn SME'))

  // 5. Custom bank_repay (6M)
  const sRepay = findBank('ch2-cust-repay', { initialDebt: 25_000_000 })
  const afterRepay = reduceCoffeeRun(sRepay, { type: 'resolve_encounter', choiceId: 'bank_repay', amountVnd: 6_000_000 })
  assert.equal(afterRepay.debt, sRepay.debt - 6_000_000)
  assert.equal(afterRepay.cash, sRepay.cash - 6_000_000)
  assert.equal(afterRepay.ledger.length, sRepay.ledger.length + 1)
  assert.ok(afterRepay.ledger[0]?.decision.includes('nợ vay'))
})
