import { useState } from 'react'
import { getChapterRulebook } from '../../../src/data/chapter-rulebooks.ts'
import type { ChapterId } from '../../../src/data/chapters.ts'
import type { PersistentWallet } from '../../../src/game/master-session.ts'
import { MonoIcon } from './MonoIcon'
import type { MonoIconName } from './mono-icon-types'
import './campaign-overlays.css'

function rulebookPageIcon(pageId: string): MonoIconName {
  switch (pageId) {
    case 'ch2-carryover': return 'coffee'
    case 'ch2-inventory-bom':
    case 'ch2-board-stock': return 'box'
    case 'ch2-invest-finance':
    case 'ch2-seasons': return 'growth'
    case 'ch2-finish': return 'star'
    case 'ch3-board': return 'chapter'
    case 'ch3-assets': return 'growth'
    case 'ch3-orders': return 'operations'
    case 'ch3-win': return 'star'
    case 'ch1-goal': return 'star'
    case 'ch1-board': return 'chapter'
    case 'ch1-turn': return 'operations'
    case 'ch1-risk': return 'market-shock'
    default: return 'report'
  }
}

export function ChapterRulebookModal({
  chapterId,
  firstTime = false,
  onStartPlay,
  onClose,
}: {
  chapterId: ChapterId
  wallet?: PersistentWallet
  firstTime?: boolean
  onStartPlay: () => void
  onClose: () => void
}) {
  const rulebook = getChapterRulebook(chapterId)
  const [pageIndex, setPageIndex] = useState(0)
  const safeIndex = Math.min(pageIndex, rulebook.pages.length - 1)
  const page = rulebook.pages[safeIndex]
  const isLastPage = safeIndex >= rulebook.pages.length - 1

  return (
    <div
      className="campaign-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="campaign-modal-card campaign-modal-card--cream"
        role="dialog"
        aria-modal="true"
        aria-labelledby="chapter-rulebook-title"
      >
        <header className="campaign-modal-header">
          <div>
            <p className="campaign-modal-eyebrow">
              <MonoIcon name="report" size={12} />
              <span>SỔ TAY KIẾN THỨC · CHƯƠNG {rulebook.chapterNumber}</span>
            </p>
            <h2 id="chapter-rulebook-title">{rulebook.title}</h2>
          </div>
          <button type="button" className="campaign-modal-close" aria-label="Đóng sổ tay" onClick={onClose}>×</button>
        </header>

        <div className="campaign-rulebook-tabs" role="tablist" aria-label="Các mục kiến thức">
          {rulebook.pages.map((candidate, index) => (
            <button
              key={candidate.id}
              type="button"
              role="tab"
              title={candidate.title}
              aria-selected={index === safeIndex}
              className={index === safeIndex ? 'is-active' : ''}
              onClick={() => setPageIndex(index)}
            >
              <MonoIcon name={rulebookPageIcon(candidate.id)} size={14} />
              <span>{candidate.badge}</span>
            </button>
          ))}
        </div>

        <div className="campaign-modal-body">
          <article className="rulebook-page-card">
            <span className="rulebook-page-badge">
              <MonoIcon name={rulebookPageIcon(page.id)} size={12} />
              <span>{page.badge} · Mục {safeIndex + 1}/{rulebook.pages.length}</span>
            </span>
            <h3>{page.title}</h3>
            <p className="rulebook-page-summary">{page.summary}</p>
            <ul className="rulebook-page-bullets">
              {page.bullets.map(bullet => <li key={bullet}>{bullet}</li>)}
            </ul>
            <p className="rulebook-page-tip">
              <MonoIcon name="sparkle" size={14} />
              <span><strong>Mẹo nhanh:</strong> {page.tip}</span>
            </p>
          </article>
        </div>

        <footer className="campaign-modal-footer">
          <div className="rulebook-nav-row">
            <button
              type="button"
              className="campaign-modal-btn-secondary"
              disabled={safeIndex === 0}
              onClick={() => setPageIndex(index => Math.max(0, index - 1))}
            >
              Mục trước
            </button>
            <button
              type="button"
              className="campaign-modal-btn-secondary"
              disabled={isLastPage}
              onClick={() => setPageIndex(index => Math.min(rulebook.pages.length - 1, index + 1))}
            >
              Mục tiếp
            </button>
          </div>
          <button type="button" className="campaign-modal-btn-primary" onClick={onStartPlay}>
            {firstTime ? `Bắt đầu Chương ${rulebook.chapterNumber} →` : 'Đã hiểu, quay lại chơi →'}
          </button>
        </footer>
      </section>
    </div>
  )
}
