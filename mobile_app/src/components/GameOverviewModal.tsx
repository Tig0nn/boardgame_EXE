import type { SubscriptionTier } from '../../../src/data/chapters.ts'
import type { ChapterView } from '../../../src/game/master-session.ts'
import type { PersistentWallet } from '../../../src/game/master-session.ts'
import './campaign-overlays.css'

const money = (value: number) => `${(Math.round(value) || 0).toLocaleString('vi-VN')} VND`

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
  return (
    <div
      className="campaign-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section className="campaign-modal-card" role="dialog" aria-modal="true" aria-labelledby="game-overview-title">
        <header className="campaign-modal-header">
          <div>
            <p className="campaign-modal-eyebrow">TỔNG QUAN PLAYBOARD · MỎ HỖN</p>
            <h2 id="game-overview-title">Thử Sai – Học Thật Qua 5 Chương</h2>
          </div>
          <button type="button" className="campaign-modal-close" aria-label="Đóng tổng quan" onClick={onClose}>×</button>
        </header>

        <div className="campaign-modal-body">
          <p className="campaign-modal-lead">
            PlayBoard là trò chơi mô phỏng tài chính bằng tiếng Việt: đưa bạn đi từ quản lý vốn cá nhân ở Chương 1 tới khởi nghiệp, vận hành thị trường, vượt khủng hoảng và gọi vốn mở rộng doanh nghiệp.
          </p>

          <section className="campaign-modal-section">
            <h3>3 Quy tắc cốt lõi xuyên suốt</h3>
            <ul className="campaign-modal-list">
              <li><strong>Túi đồ &amp; tiền đi xuyên suốt:</strong> Toàn bộ số dư Tiền mặt và Nợ còn lại cuối chương trước được mang nguyên 100% sang chương sau (không có mức sàn bảo hộ).</li>
              <li><strong>Sổ tay riêng từng chương:</strong> Chạm vào đảo chương nào sẽ xem ngay luật chơi, chỉ số trọng tâm và điều kiện thắng của chính chương đó.</li>
              <li><strong>Kịch bản tự động biến động:</strong> Thị trường trong mỗi lượt chơi được hệ thống tạo mới tự động để rèn tư duy thích ứng thay vì học thuộc đáp án.</li>
            </ul>
          </section>

          <section className="campaign-modal-section">
            <h3>Ví hành trình hiện tại</h3>
            <div className="inventory-wallet-grid">
              <div className="inventory-wallet-box">
                <span>Tiền mặt mang theo</span>
                <strong>{money(wallet.cash)}</strong>
              </div>
              <div className={`inventory-wallet-box ${wallet.debt > 0 ? 'is-debt' : ''}`}>
                <span>Nợ mang theo</span>
                <strong>{money(wallet.debt)}</strong>
              </div>
            </div>
          </section>

          <section className="campaign-modal-section">
            <h3>Hành trình 5 Chương trên bản đồ</h3>
            <ol className="campaign-overview-chapters">
              {chapters.map(chapter => (
                <li key={chapter.id}>
                  <div>
                    <strong>Chương {chapter.number}: {chapter.title}</strong>
                    <small>{chapter.subtitle}</small>
                  </div>
                  <span className={`campaign-overview-tag ${chapter.requiredTier === 'pro' ? 'is-pro' : ''}`}>
                    {chapter.status === 'coming-soon'
                      ? (chapter.requiredTier === 'pro' ? 'PRO · Đang cập nhật' : 'Đang cập nhật')
                      : chapter.progress === 'completed'
                        ? 'Đã hoàn thành'
                        : chapter.requiredTier === 'pro'
                          ? 'PRO'
                          : 'FREE'}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="campaign-modal-section">
            <h3>Gói Free &amp; PlayBoard Pro · 29.000 đ / 30 ngày ({tier === 'pro' ? 'Đang bật PRO' : 'FREE'})</h3>
            <ul className="campaign-modal-list">
              <li><strong>Free (0đ):</strong> Chơi Chương 1–3 cùng Sổ tay luật chơi và Túi đồ xuyên suốt.</li>
              <li><strong>Pro (29.000 đ / 30 ngày):</strong> Chuyển khoản VietQR mở khóa Chương 4–5 (sau khi xong chương liền trước), báo cáo Stress-Test &amp; Cap Table chi tiết từng quý, khôi phục đa thiết bị bằng Mã đơn.</li>
            </ul>
            {tier !== 'pro' && onActivatePro && (
              <button type="button" className="campaign-modal-btn-secondary" onClick={onActivatePro}>
                {developerTools ? 'Mở nâng cấp Pro (VietQR / DEV)' : 'Thanh toán VietQR · Lên Pro (29.000 đ / 30 ngày)'}
              </button>
            )}
          </section>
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
