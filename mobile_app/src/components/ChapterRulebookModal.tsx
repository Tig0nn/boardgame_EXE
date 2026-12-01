import { useState } from 'react'
import { getChapterRulebook } from '../../../src/data/chapter-rulebooks.ts'
import type { ChapterId } from '../../../src/data/chapters.ts'
import type { PersistentWallet } from '../../../src/game/master-session.ts'
import './campaign-overlays.css'

const money = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`

export function ChapterRulebookModal({
  chapterId,
  wallet,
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
              SỔ TAY LUẬT CHƠI · CHƯƠNG {rulebook.chapterNumber}
            </p>
            <h2 id="chapter-rulebook-title">{rulebook.title}</h2>
          </div>
          <button type="button" className="campaign-modal-close" aria-label="Đóng sổ tay" onClick={onClose}>×</button>
        </header>

        <div className="campaign-modal-body">
          <div className="rulebook-tabs" role="tablist" aria-label="Các mục luật chơi">
            {rulebook.pages.map((candidate, index) => (
              <button
                key={candidate.id}
                type="button"
                role="tab"
                aria-selected={index === safeIndex}
                className={index === safeIndex ? 'is-active' : ''}
                onClick={() => setPageIndex(index)}
              >
                {index + 1}
              </button>
            ))}
          </div>

          {wallet && chapterId !== 'chapter-1' && (
            <div className="rulebook-carryover-pill">
              <span>Tiền mặt mang sang: <strong>{money(wallet.cash)}</strong></span>
              <span>Nợ mang theo: <strong>{money(wallet.debt)}</strong></span>
            </div>
          )}

          <article className="rulebook-page-card">
            <span className="rulebook-page-badge">{page.badge} · {safeIndex + 1}/{rulebook.pages.length}</span>
            <h3>{page.title}</h3>
            <p className="rulebook-page-summary">{page.summary}</p>
            <ul className="rulebook-page-bullets">
              {page.bullets.map(bullet => <li key={bullet}>{bullet}</li>)}
            </ul>
            <p className="rulebook-page-tip">Mẹo nhanh: {page.tip}</p>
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
