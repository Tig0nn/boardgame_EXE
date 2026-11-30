import { useState } from 'react'
import type { ChapterView } from '../game/master-session.ts'
import type { SubscriptionTier } from '../data/chapters.ts'
import './chapter-select.css'

interface ChapterSelectProps {
  chapters: ChapterView[]
  tier: SubscriptionTier
  hasChapterOneSave: boolean
  onSelectChapter: (chapterId: string) => void
  onActivatePro: () => void
}

export function ChapterSelect({ chapters, tier, hasChapterOneSave, onSelectChapter, onActivatePro }: ChapterSelectProps) {
  const [paywallOpen, setPaywallOpen] = useState(false)
  const [comingSoonOpen, setComingSoonOpen] = useState(false)

  const handleChapterClick = (chapter: ChapterView) => {
    if (chapter.status === 'coming-soon') {
      if (chapter.locked) setPaywallOpen(true)
      else setComingSoonOpen(true)
      return
    }
    if (!chapter.locked) onSelectChapter(chapter.id)
  }

  return (
    <main className="chapter-select-page">
      <section className="chapter-select-intro">
        <span className="eyebrow"><span className="status-dot" /> HÀNH TRÌNH PLAYBOARD</span>
        <h1>Chọn chương<br /><em>của bạn.</em></h1>
        <p>Mỗi chương mở ra một chặng mới trên hành trình tài chính.</p>
      </section>

      <section className="chapter-select-panel" aria-label="Danh sách chương">
        <div className="chapter-select-heading">
          <div><span className="section-kicker">BẮT ĐẦU HÀNH TRÌNH</span><h2>Các chương</h2></div>
          <span className={`tier-badge tier-badge-${tier}`}>{tier === 'pro' ? 'PRO' : 'FREE'}</span>
        </div>

        <div className="chapter-card-list">
          {chapters.map(chapter => (
            <button
              className={`chapter-card ${chapter.status === 'coming-soon' ? 'chapter-card-upcoming' : 'chapter-card-current'}`}
              key={chapter.id}
              type="button"
              onClick={() => handleChapterClick(chapter)}
              aria-label={`${chapter.title}, ${chapter.status === 'coming-soon' ? 'sắp ra mắt' : hasChapterOneSave ? 'tiếp tục' : 'bắt đầu'}`}
            >
              <span className="chapter-number">{String(chapter.number).padStart(2, '0')}</span>
              <span className="chapter-card-copy">
                <span className="chapter-card-title">{chapter.title}</span>
                <span className="chapter-card-subtitle">{chapter.status === 'coming-soon' ? 'Sắp ra mắt · Đang thiết kế lại' : chapter.subtitle}</span>
              </span>
              <span className={`chapter-card-badge ${chapter.requiredTier === 'pro' ? 'chapter-card-badge-pro' : ''}`}>
                {chapter.requiredTier === 'pro' ? chapter.locked ? '🔒 PRO' : 'PRO' : hasChapterOneSave ? 'TIẾP TỤC' : 'FREE'}
              </span>
              <span className="chapter-card-arrow" aria-hidden="true">{chapter.status === 'available' ? '→' : '⌁'}</span>
            </button>
          ))}
        </div>

        <div className="chapter-select-footer">
          <span>{tier === 'pro' ? 'Bạn đang dùng Pro mô phỏng.' : 'Chương 1 luôn miễn phí.'}</span>
          {tier === 'free' && <button className="text-button" type="button" onClick={() => setPaywallOpen(true)}>Tìm hiểu Pro <span aria-hidden="true">→</span></button>}
        </div>
      </section>

      {(paywallOpen || comingSoonOpen) && (
        <div className="chapter-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { setPaywallOpen(false); setComingSoonOpen(false) } }}>
          <section className="chapter-dialog" role="dialog" aria-modal="true" aria-labelledby="chapter-dialog-title">
            <button className="chapter-dialog-close" type="button" aria-label="Đóng" onClick={() => { setPaywallOpen(false); setComingSoonOpen(false) }}>×</button>
            <span className="section-kicker">{paywallOpen ? 'PLAYBOARD PRO' : 'CHƯƠNG ĐANG THIẾT KẾ'}</span>
            <h2 id="chapter-dialog-title">{paywallOpen ? 'Mở rộng hành trình' : 'Sắp ra mắt'}</h2>
            {paywallOpen ? (
              <>
                <p>Chương nâng cao và các quyền lợi Pro đang được hoàn thiện. Giá và danh sách quyền lợi cụ thể sẽ được công bố sau.</p>
                <button className="button primary full-button" type="button" onClick={() => { onActivatePro(); setPaywallOpen(false) }}>Kích hoạt Pro mô phỏng</button>
                <small>Chế độ demo cục bộ · Không có thanh toán thật</small>
              </>
            ) : (
              <>
                <p>Chương này đang được thiết kế lại. Nội dung sẽ mở khi có GDD mới được duyệt.</p>
                <button className="button secondary full-button" type="button" onClick={() => setComingSoonOpen(false)}>Đã hiểu</button>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  )
}
