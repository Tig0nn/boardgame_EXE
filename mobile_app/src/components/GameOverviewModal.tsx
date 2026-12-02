import { useState } from 'react'
import type { SubscriptionTier } from '../../../src/data/chapters.ts'
import type { ChapterView, PersistentWallet } from '../../../src/game/master-session.ts'
import { MonoIcon } from './MonoIcon'
import './campaign-overlays.css'

const money = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`

type OverviewTab = 'journey' | 'rules-pro'

export function GameOverviewModal({
  chapters,
  tier,
  wallet,
  developerTools = false,
  onActivatePro,
  onClose,
}: {
  chapters: ChapterView[]
  tier: SubscriptionTier
  wallet: PersistentWallet
  developerTools?: boolean
  onActivatePro?: () => void
  onClose: () => void
}) {
  const [activeTab, setActiveTab] = useState<OverviewTab>('journey')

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
        aria-labelledby="game-overview-title"
      >
        <header className="campaign-modal-header">
          <div>
            <p className="campaign-modal-eyebrow">
              <MonoIcon name="chapter" size={12} />
              <span>TỔNG QUAN PLAYBOARD · 5 CHƯƠNG</span>
            </p>
            <h2 id="game-overview-title">Thử Sai – Học Thật Qua 5 Chương</h2>
          </div>
          <button type="button" className="campaign-modal-close" aria-label="Đóng tổng quan" onClick={onClose}>
            ×
          </button>
        </header>

        <div className="campaign-overview-tabs" role="tablist" aria-label="Mục tổng quan trò chơi">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'journey'}
            className={activeTab === 'journey' ? 'is-active' : ''}
            onClick={() => setActiveTab('journey')}
          >
            <MonoIcon name="chapter" size={14} />
            <span>Hành trình &amp; Ví</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'rules-pro'}
            className={activeTab === 'rules-pro' ? 'is-active' : ''}
            onClick={() => setActiveTab('rules-pro')}
          >
            <MonoIcon name="star" size={14} />
            <span>Luật &amp; Gói Pro</span>
          </button>
        </div>

        <div className="campaign-modal-body">
          {activeTab === 'journey' ? (
            <>
              <p className="campaign-modal-lead">
                PlayBoard mô phỏng tài chính thực chiến bằng tiếng Việt: từ quản lý vốn cá nhân ở Chương 1 đến khởi nghiệp, đầu tư, vượt khủng hoảng và gọi vốn nhân chuỗi.
              </p>

              <section className="campaign-modal-section">
                <h3>
                  <MonoIcon name="cash" size={15} />
                  <span>Ví hành trình hiện tại</span>
                </h3>
                <div className="inventory-wallet-grid">
                  <div className="inventory-wallet-box">
                    <span>Tiền mặt mang theo</span>
                    <strong>{money(wallet.cash)}</strong>
                  </div>
                  <div className={`inventory-wallet-box ${wallet.debt > 0 ? 'is-debt' : 'is-debt-zero'}`}>
                    <span>Nợ mang theo</span>
                    <strong>{money(wallet.debt)}</strong>
                  </div>
                </div>
              </section>

              <section className="campaign-modal-section">
                <h3>
                  <MonoIcon name="chapter" size={15} />
                  <span>Hành trình 5 Chương trên bản đồ</span>
                </h3>
                <ol className="campaign-overview-chapters">
                  {chapters.map(chapter => {
                    const isDone = chapter.progress === 'completed'
                    const isComing = chapter.status === 'coming-soon'
                    const isPro = chapter.requiredTier === 'pro'
                    const tagClass = isDone
                      ? 'is-done'
                      : chapter.progress === 'in-progress'
                        ? 'is-active'
                        : isPro
                          ? 'is-pro'
                          : isComing
                            ? 'is-locked'
                            : 'is-free'

                    return (
                      <li key={chapter.id}>
                        <div className="campaign-chapter-row-main">
                          <span className={`campaign-chapter-num ${isDone ? 'is-done' : ''}`}>
                            {chapter.number}
                          </span>
                          <div className="campaign-chapter-text">
                            <strong>Chương {chapter.number}: {chapter.title}</strong>
                            <small>{chapter.subtitle}</small>
                          </div>
                        </div>
                        <span className={`campaign-overview-tag ${tagClass}`}>
                          {isComing
                            ? (isPro ? 'PRO · Sắp ra' : 'Sắp ra')
                            : isDone
                              ? 'Đã hoàn thành'
                              : chapter.progress === 'in-progress'
                                ? 'Đang chơi'
                                : isPro
                                  ? 'PRO'
                                  : 'FREE'}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              </section>
            </>
          ) : (
            <>
              <section className="campaign-modal-section">
                <h3>
                  <MonoIcon name="report" size={15} />
                  <span>3 Quy tắc cốt lõi xuyên suốt</span>
                </h3>
                <div className="campaign-rule-cards">
                  <div className="campaign-rule-card">
                    <span className="campaign-rule-icon">
                      <MonoIcon name="cash" size={16} />
                    </span>
                    <div>
                      <strong>Túi đồ &amp; tiền đi xuyên suốt</strong>
                      <p>100% Tiền mặt và Nợ cuối chương trước được chuyển nguyên sang chương sau (không có sàn bảo hộ).</p>
                    </div>
                  </div>
                  <div className="campaign-rule-card">
                    <span className="campaign-rule-icon">
                      <MonoIcon name="chapter" size={16} />
                    </span>
                    <div>
                      <strong>Sổ tay riêng từng chương</strong>
                      <p>Chạm vào đảo chương nào sẽ mở ngay luật chơi, chỉ số trọng tâm và điều kiện thắng của chương đó.</p>
                    </div>
                  </div>
                  <div className="campaign-rule-card">
                    <span className="campaign-rule-icon">
                      <MonoIcon name="sparkle" size={16} />
                    </span>
                    <div>
                      <strong>Kịch bản tự động biến động</strong>
                      <p>Thị trường mỗi ván được tạo mới tự động để rèn tư duy thích ứng thực chiến thay vì học vẹt đáp án.</p>
                    </div>
                  </div>
                </div>
              </section>

              <section className="campaign-modal-section campaign-pro-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <h3>
                    <MonoIcon name="star" size={15} />
                    <span>Gói Free &amp; PlayBoard Pro</span>
                  </h3>
                  <span className={`campaign-overview-tag ${tier === 'pro' ? 'is-done' : 'is-pro'}`}>
                    {tier === 'pro' ? 'ĐANG BẬT PRO' : 'FREE'}
                  </span>
                </div>
                <ul className="campaign-modal-list">
                  <li><strong>Free (0đ):</strong> Chơi Chương 1–3 cùng Sổ tay luật chơi, Túi đồ xuyên suốt và 2 lượt What-If mỗi ngày.</li>
                  <li><strong>Pro (29.000 đ / 30 ngày):</strong> Mở khóa Chương 4–5 (sau khi xong chương liền trước), What-If không giới hạn &amp; báo cáo Stress-Test, Cap Table chi tiết.</li>
                </ul>
                {tier !== 'pro' && onActivatePro && (
                  <button type="button" className="campaign-pro-cta" onClick={onActivatePro}>
                    <MonoIcon name="star" size={15} />
                    <span>
                      {developerTools ? 'Mở nâng cấp Pro (VietQR / DEV)' : 'Thanh toán VietQR · Lên Pro (29.000 đ / 30 ngày)'}
                    </span>
                  </button>
                )}
              </section>
            </>
          )}
        </div>

        <footer className="campaign-modal-footer">
          <button type="button" className="campaign-modal-btn-primary" onClick={onClose}>
            Quay lại Bản đồ chọn Chương
          </button>
        </footer>
      </section>
    </div>
  )
}
