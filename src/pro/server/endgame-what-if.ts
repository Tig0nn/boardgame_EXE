import { createHash } from 'node:crypto'
import { eventsForGame } from '../../data/events.ts'
import { canChoose, decide } from '../../game/engine.ts'
import { restoreSavedGame } from '../../game/saved-game.ts'
import { serializeLog } from '../../game/log.ts'
import { parseHistory, equalData } from '../../../mobile_app/src/game/endgame-whatif-identity.ts'
import { WorkBudget, requireEndgame } from '../../../mobile_app/src/game/endgame-whatif-contract.ts'
import { applyRecorded, replayHistory } from '../../../mobile_app/src/game/endgame-whatif-replay.ts'
import { completedFour, comparableEndings, endingMetrics, signedMetrics } from '../../../mobile_app/src/game/endgame-whatif-comparison.ts'
import { stepRecordedPair, finishRecordedPair, RECORDED_PAIR_POLICY } from '../../../mobile_app/src/game/endgame-whatif-paired.ts'

/** Selectively ported verified replay from exe-whatif-catalog-performance.
 * Exact recorded continuation: never invent later decisions or change RNG. */
export async function prepareEndgameWhatIf(input: Record<string, unknown>) {
 requireEndgame(typeof input.log === 'string' && input.log.length <= 3_800_000, 'source-size')
 const raw=JSON.parse(input.log)
 const text=raw.storageVersion===1?serializeLog(restoreSavedGame(input.log)):input.log
 const source = parseHistory(text), work = new WorkBudget()
 const verified = await replayHistory(source, work, typeof input.sequence === 'number' ? input.sequence : undefined)
 requireEndgame(completedFour(verified.final), 'source-not-completed-four')
 if (input.operation === 'catalog') {
  return { catalog: source.entries.filter(e => e.kind === 'decision' || e.kind === 'rebalancing').flatMap(e => {
   const options = e.kind === 'rebalancing' ? (e.before.phase === 'event' ? [{id:'skip',label:'Bỏ qua giao dịch này'}] : []) : eventsForGame(e.before).find(event => event.id === e.eventId)?.options
    .filter(option => option.id !== e.decisionId && canChoose({ ...e.before, seed: source.seed, eventId: e.eventId ?? null,
      pendingLanding: false, log: [], summaries: [], pendingPayment: null, settlement: null }, option.id))
    .map(option => ({ id: option.id, label: option.label })) ?? []
   return options.length ? [{ sequence: e.sequence, lap: e.lap, turn: e.turn, title: e.title, original: e.decision, options }] : []
  }) }
 }
 requireEndgame(typeof input.requestId === 'string' && /^[0-9a-f-]{36}$/i.test(input.requestId), 'request-id-invalid')
 const entry = source.entries.find(e => e.sequence === input.sequence)
 requireEndgame((entry?.kind === 'decision' || entry?.kind === 'rebalancing') && verified.before && typeof input.optionId === 'string'
  && input.optionId !== entry.decisionId && canChoose(verified.before, input.optionId), 'alternative-invalid')
 let actual = applyRecorded(verified.before, entry, work), alternative = decide(structuredClone(verified.before), input.optionId)
 const stats = { externalCheckpoints: 0, advances: 0 }, policy = { ...RECORDED_PAIR_POLICY, allowLogRenumbering: true }
 for (const command of verified.commands) {
  if (command.sequence <= entry.sequence) continue
  const result = stepRecordedPair(actual, alternative, command, source.entries, work, stats, policy)
  requireEndgame(result.ok, result.ok ? '' : result.reason)
  actual = result.actual; alternative = result.alternative
  await work.yield()
 }
 const end = finishRecordedPair(actual, alternative, work, stats, policy)
 requireEndgame(end.ok && equalData(end.actual, verified.final) && comparableEndings(end.actual, end.alternative), 'ending-not-comparable')
 const independent = await replayHistory(parseHistory(serializeLog(end.alternative)), work)
 requireEndgame(equalData(independent.final, end.alternative), 'alternative-replay-mismatch')
 const a = endingMetrics(end.actual), b = endingMetrics(end.alternative), delta = signedMetrics(a, b)
 return { requestId: input.requestId, fingerprint: createHash('sha256').update(JSON.stringify([input.log,input.sequence,input.optionId,'four-lap-v1'])).digest('hex'),
  result: { actual: a, alternative: b, delta, completedLaps: [1,2,3,4],
   proof: { actualReplay: true, alternativeReplay: true, sourceUnchanged: true, externalCheckpoints: stats.externalCheckpoints },
   explanation: `Cùng thị trường, xúc xắc và các quyết định tiếp theo còn hợp lệ: tiền mặt cuối ván chênh ${delta.cash.toLocaleString('vi-VN')}đ, tài sản ròng chênh ${delta.totalWorth.toLocaleString('vi-VN')}đ. Phương án thử ${b.won ? 'đạt' : 'chưa đạt'} mục tiêu ${b.goalTarget.toLocaleString('vi-VN')}đ. Đây là replay đã kiểm chứng, không phải dự báo lợi nhuận.` } }
}
export type EndgameReply = NonNullable<Awaited<ReturnType<typeof prepareEndgameWhatIf>>['result']>
