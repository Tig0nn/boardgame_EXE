import type { ChapterView, PersistentWallet } from '../../../src/game/master-session.ts'
import { MonoIcon } from './MonoIcon'
import './campaign-overlays.css'

const money = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`

const CONCEPT_LABELS: Record<string, string> = {
  'chapter-1:completed': 'Hoàn thành Chương 1 · Tài chính cá nhân',
  'chapter-2:completed': 'Hoàn thành Chương 2 · Quán Cà Phê',
  'chapter-3:completed': 'Hoàn thành Chương 3 · Sàn Chứng Khoán',
  'chapter-4:completed': 'Hoàn thành Chương 4 · Khủng hoảng thị trường',
  'chapter-5:completed': 'Hoàn thành Chương 5 · Nhân chuỗi & Gọi vốn 5 Tỷ',
  runway: 'Quản trị dòng tiền (Runway)',
  liquidity: 'Thanh khoản tiền mặt',
  crisis: 'Phòng thủ khủng hoảng & đảo nợ',
  fundraising: 'Cap Table & gọi vốn Thiên thần',
}

function formatConceptLabel(raw: string): string {
  return CONCEPT_LABELS[raw] ?? raw.replace(/[:_-]+/g, ' ')
}

export function CampaignInventorySheet({
  chapters,
  wallet,
  currentCash,
  currentDebt,
  learnedConcepts,
  onClose,
}: {
  chapters: ChapterView[]
  wallet: PersistentWallet
  currentCash?: number
  currentDebt?: number
  learnedConcepts: readonly string[]
  onClose: () => void
}) {
  const activeCash = currentCash ?? wallet.cash
  const activeDebt = currentDebt ?? wallet.debt
  const visibleChapters = chapters.filter(candidate => candidate.status === 'available')
  const sourceChapter = wallet.sourceChapterId
    ? visibleChapters.find(candidate => candidate.id === wallet.sourceChapterId)
    : undefined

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
        aria-labelledby="campaign-inventory-title"
      >
        <header className="campaign-modal-header">
          <div>
            <p className="campaign-modal-eyebrow">
              <MonoIcon name="box" size={12} />
              <span>TÚI ĐỒ HÀNH TRÌNH · 5 CHƯƠNG</span>
            </p>
            <h2 id="campaign-inventory-title">Ví &amp; Dấu Ấn Hành Trình</h2>
          </div>
          <button type="button" className="campaign-modal-close" aria-label="Đóng túi đồ" onClick={onClose}>
            ×
          </button>
        </header>

        <div className="campaign-modal-body">
          <section className="campaign-modal-section">
            <h3>
              <MonoIcon name="cash" size={15} />
              <span>Tài chính hiện tại</span>
            </h3>
            <div className="inventory-wallet-grid">
              <div className="inventory-wallet-box">
                <span>Tiền mặt hiện có</span>
                <strong>{money(activeCash)}</strong>
              </div>
              <div className={`inventory-wallet-box ${activeDebt > 0 ? 'is-debt' : 'is-debt-zero'}`}>
                <span>Khoản nợ hiện tại</span>
                <strong>{money(activeDebt)}</strong>
              </div>
            </div>
            <p className="campaign-modal-lead">
              {sourceChapter
                ? `Nguồn vốn chuyển từ Chương ${sourceChapter.number} (${sourceChapter.title}): ${money(wallet.cash)} tiền mặt · ${money(wallet.debt)} nợ.`
                : 'Toàn bộ Tiền mặt & Nợ còn lại khi kết thúc mỗi chương sẽ được mang nguyên 100% sang chương tiếp theo.'}
            </p>
          </section>

          <section className="campaign-modal-section">
            <h3>
              <MonoIcon name="chapter" size={15} />
              <span>Sổ dư theo từng chương</span>
            </h3>
            <ol className="campaign-overview-chapters">
              {visibleChapters.map(chapter => {
                const savedBalance = wallet.chapterBalances[chapter.id]
                const isDone = chapter.progress === 'completed'
                const tagClass = isDone
                  ? 'is-done'
                  : chapter.progress === 'in-progress'
                    ? 'is-active'
                    : 'is-free'

                return (
                  <li key={chapter.id}>
                    <div className="campaign-chapter-row-main">
                      <span className={`campaign-chapter-num ${isDone ? 'is-done' : ''}`}>
                        {chapter.number}
                      </span>
                      <div className="campaign-chapter-text">
                        <strong>Chương {chapter.number}: {chapter.title}</strong>
                        <small>
                          {savedBalance
                            ? `Chốt chương: ${money(savedBalance.cash)} · Nợ ${money(savedBalance.debt)}`
                            : chapter.progress === 'in-progress'
                              ? 'Đang trong hành trình'
                              : 'Chưa hoàn thành'}
                        </small>
                      </div>
                    </div>
                    <span className={`campaign-overview-tag ${tagClass}`}>
                      {isDone
                        ? 'Xong'
                        : chapter.progress === 'in-progress'
                          ? 'Đang chơi'
                          : 'Sẵn sàng'}
                    </span>
                  </li>
                )
              })}
            </ol>
          </section>

          {learnedConcepts.length > 0 && (
            <section className="campaign-modal-section">
              <h3>
                <MonoIcon name="sparkle" size={15} />
                <span>Cột mốc &amp; Bài học đã mở</span>
              </h3>
              <div className="inventory-concepts">
                {learnedConcepts.map(concept => <span key={concept}>{formatConceptLabel(concept)}</span>)}
              </div>
            </section>
          )}
        </div>

        <footer className="campaign-modal-footer">
          <button type="button" className="campaign-modal-btn-primary" onClick={onClose}>
            Tiếp tục chơi
          </button>
        </footer>
      </section>
    </div>
  )
}
