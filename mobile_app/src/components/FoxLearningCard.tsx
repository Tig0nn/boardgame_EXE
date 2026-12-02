import { useId, useMemo, useState } from 'react'
import type { GameState } from '../../../src/game/types'
import {
  composeLearningAnswer,
  fallbackLearning,
  INSUFFICIENT,
  learningCards,
  offlineLearning,
  QUESTION_LIMIT,
  readLearningQuestion,
  type LearningCard,
} from '../../../src/ai/mascot/learning'
import { projectLearningContext } from '../../../src/ai/mascot/learning-context'
import { explainMascot, explanationContext } from '../game/mascot-explanation'
import type { MascotInsight } from '../game/mascot-coach'

/** Read-only Cáo EXE: verified game facts and on-device learning, no external AI call. */
export function FoxLearningCard({ game, insight = null }: { game: GameState; insight?: MascotInsight | null }) {
  const questionId = useId()
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<LearningCard[] | null>(null)
  const [invalid, setInvalid] = useState(false)
  const context = useMemo(() => projectLearningContext(game), [game])
  const cards = useMemo(() => learningCards(context), [context])
  const explanation = insight ? explanationContext(insight) : null
  const reasoning = explanation && insight ? explainMascot(explanation, insight.evidence) : null

  function ask() {
    const valid = readLearningQuestion(question)
    setInvalid(!valid)
    if (!valid) {
      setAnswer(null)
      return
    }
    setAnswer(composeLearningAnswer(offlineLearning(valid, cards) ?? fallbackLearning(valid, cards, context)))
  }

  return (
    <section aria-label="Cáo EXE — học tài chính" style={{ display: 'grid', gap: '12px', color: '#1F2937', fontSize: '14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px', background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: '14px' }}>
        <span aria-hidden="true" style={{ fontSize: '32px', lineHeight: 1 }}>🦊</span>
        <div>
          <strong style={{ display: 'block', fontSize: '16px', color: '#9A3412' }}>Cáo EXE</strong>
          <span>Giải thích quyết định và kiến thức tài chính từ dữ liệu ván chơi.</span>
        </div>
      </div>

      {insight && (
        <div style={{ padding: '10px 12px', background: insight.severity === 'warning' ? '#FEF3C7' : '#F0FDF4', borderRadius: '12px' }}>
          <strong>{insight.severity === 'warning' ? 'Lưu ý từ Cáo' : 'Điểm đáng chú ý'}</strong>
          <p style={{ margin: '6px 0 0' }}>{insight.message}</p>
          {reasoning && (
            <details style={{ marginTop: '8px' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Vì sao?</summary>
              <p>{reasoning.narrative}</p>
              {reasoning.facts.map((fact, index) => (
                <p key={fact.label + index} style={{ margin: '4px 0' }}>{fact.label}: {fact.value}</p>
              ))}
            </details>
          )}
        </div>
      )}

      <form onSubmit={event => { event.preventDefault(); ask() }} style={{ display: 'grid', gap: '8px' }}>
        <label htmlFor={questionId} style={{ fontWeight: 700 }}>Hỏi Cáo về ván chơi</label>
        <input
          id={questionId}
          value={question}
          onChange={event => { setQuestion(event.target.value); setInvalid(false); setAnswer(null) }}
          maxLength={QUESTION_LIMIT}
          placeholder="Ví dụ: Thanh khoản là gì?"
          style={{ width: '100%', boxSizing: 'border-box', padding: '12px', border: '1px solid #CBD5E1', borderRadius: '10px', background: '#FFFFFF', color: '#111827', fontSize: '14px' }}
        />
        <button type="submit" disabled={!question.trim()} style={{ minHeight: '44px', border: 0, borderRadius: '10px', background: '#C2410C', color: 'white', fontWeight: 800, cursor: 'pointer' }}>
          Hỏi Cáo
        </button>
      </form>
      {invalid && <p role="alert" style={{ margin: 0, color: '#B91C1C' }}>Nhập câu hỏi từ 3 đến {QUESTION_LIMIT} ký tự.</p>}
      {answer && (
        <div aria-live="polite" style={{ display: 'grid', gap: '8px' }}>
          {answer.length === 0 ? <p role="status">{INSUFFICIENT}</p> : answer.map(item => (
            <div key={item.id} style={{ padding: '10px 12px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px' }}>
              <small style={{ display: 'block', color: '#64748B', fontWeight: 700, marginBottom: '4px' }}>{item.source}</small>
              <span>{item.text}</span>
            </div>
          ))}
        </div>
      )}
      <small style={{ color: '#64748B' }}>Cáo không thay bạn ra quyết định và không thay đổi dữ liệu ván.</small>
    </section>
  )
}
