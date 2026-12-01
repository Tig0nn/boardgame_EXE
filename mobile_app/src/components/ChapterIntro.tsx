import { useState } from 'react'
import type { ChapterView } from '../../../src/game/master-session.ts'
import { DEFAULT_CHALLENGE_SEEDS } from '../../../src/game/chapter-runtime.ts'
import type { PlayableChapterId } from '../game/campaign-engines.ts'
import { MonoIcon } from './MonoIcon'

export function ChapterIntro({ chapter, developerTools = false, hasCheckpoint = false, onBack, onStart, onResume }: {
  chapter: ChapterView
  developerTools?: boolean
  hasCheckpoint?: boolean
  onBack: () => void
  onStart: (seed: string) => void
  onResume?: () => void
}) {
  const [seed, setSeed] = useState('')
  const playableId = chapter.id as PlayableChapterId
  const challengeSeed = DEFAULT_CHALLENGE_SEEDS[playableId]
  return <main className="campaign-library chapter-intro" aria-labelledby="chapter-intro-title">
    <header className="campaign-library__header">
      <button className="campaign-icon-button" type="button" aria-label="Quay lại danh sách chương" onClick={onBack}><MonoIcon name="back" /></button>
      <div><p className="campaign-eyebrow">CHƯƠNG {chapter.number} · {chapter.requiredTier === 'pro' ? 'PRO' : 'FREE'}</p><h1 id="chapter-intro-title">{chapter.title}</h1></div>
    </header>
    <section className="chapter-intro__panel">
      <MonoIcon name={chapter.number === 2 ? 'startup' : chapter.number === 3 ? 'operations' : chapter.number === 4 ? 'market-shock' : 'growth'} size={42} />
      <p className="campaign-eyebrow">MỤC TIÊU HỌC TẬP</p>
      <p>{chapter.learningGoal}</p>
      <div className="chapter-intro__rounds"><strong>4 kỳ quyết định</strong><span>Seed challenge: <code>{challengeSeed}</code></span></div>
      <label htmlFor="campaign-seed">Mã kịch bản tùy chọn</label>
      <input id="campaign-seed" value={seed} onChange={event => setSeed(event.target.value)} maxLength={128} placeholder={challengeSeed} />
      {hasCheckpoint && <button className="campaign-secondary-button" type="button" onClick={onResume}>Tiếp tục checkpoint <MonoIcon name="arrow" size={18} /></button>}
      <button className="campaign-primary-button" type="button" onClick={() => onStart(seed || challengeSeed)}>Bắt đầu chương <MonoIcon name="arrow" size={18} /></button>
    </section>
    {developerTools && <p className="chapter-intro__dev-note">Dev/test: dữ liệu kịch bản là mô phỏng, không phải dự báo thị trường.</p>}
  </main>
}
